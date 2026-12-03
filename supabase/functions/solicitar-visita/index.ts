import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function cleanText(value: unknown, max: number) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return jsonResponse({ ok: false, error: "Método no permitido." }, 405);

  try {
    // La publishable key es pública, pero evita que esta función acepte llamadas sin identificar el proyecto.
    const publishableKeys = JSON.parse(Deno.env.get("SUPABASE_PUBLISHABLE_KEYS") ?? "{}");
    const expectedPublicKey = publishableKeys.default;
    const suppliedPublicKey = req.headers.get("apikey");
    if (!expectedPublicKey || suppliedPublicKey !== expectedPublicKey) {
      return jsonResponse({ ok: false, error: "Solicitud no autorizada." }, 401);
    }

    const secretKeys = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}");
    const secretKey = secretKeys.default;
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    if (!supabaseUrl || !secretKey) {
      console.error("Faltan SUPABASE_URL o SUPABASE_SECRET_KEYS.default.");
      return jsonResponse({ ok: false, error: "El servicio no está configurado." }, 500);
    }

    const body = await req.json();
    // Campo trampa para bots automatizados.
    if (cleanText(body.website, 200)) return jsonResponse({ ok: false, error: "Solicitud inválida." }, 400);

    const nombre = cleanText(body.nombre, 100);
    const telefono = cleanText(body.telefono, 25);
    const correo = cleanText(body.correo, 150).toLowerCase();
    const ciudad = cleanText(body.ciudad, 100);
    const direccion = cleanText(body.direccion, 220);
    const barrio = cleanText(body.barrio, 100);
    const notas = cleanText(body.notas, 1200);
    const fechaSolicitada = new Date(body.fecha_solicitada);

    if (!nombre || !telefono || !ciudad || !direccion || !body.fecha_solicitada || Number.isNaN(fechaSolicitada.getTime())) {
      return jsonResponse({ ok: false, error: "Completa los campos obligatorios correctamente." }, 400);
    }
    if (fechaSolicitada.getTime() < Date.now() + 60 * 60 * 1000) {
      return jsonResponse({ ok: false, error: "Selecciona una fecha de al menos una hora en el futuro." }, 400);
    }
    if (correo && !/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(correo)) {
      return jsonResponse({ ok: false, error: "El correo electrónico no tiene un formato válido." }, 400);
    }

    const admin = createClient(supabaseUrl, secretKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    // Reutiliza el registro del cliente si ya existe ese número; de lo contrario crea uno.
    const { data: existingClient, error: lookupError } = await admin
      .from("clientes")
      .select("id_cliente")
      .eq("telefono_whatsapp", telefono)
      .limit(1)
      .maybeSingle();

    if (lookupError) throw lookupError;

    let clientId = existingClient?.id_cliente;
    if (clientId) {
      const { error: updateClientError } = await admin
        .from("clientes")
        .update({
          nombre,
          correo: correo || null,
          direccion,
          barrio: barrio || null,
          ciudad,
        })
        .eq("id_cliente", clientId);
      if (updateClientError) throw updateClientError;
    } else {
      const { data: newClient, error: insertClientError } = await admin
        .from("clientes")
        .insert({
          nombre,
          telefono_whatsapp: telefono,
          correo: correo || null,
          direccion,
          barrio: barrio || null,
          ciudad,
          etapa: "prospecto",
        })
        .select("id_cliente")
        .single();
      if (insertClientError) throw insertClientError;
      clientId = newClient.id_cliente;
    }

    const { data: visit, error: visitError } = await admin
      .from("visitas")
      .insert({
        id_cliente: clientId,
        nombre_solicitante: nombre,
        telefono_solicitante: telefono,
        direccion,
        barrio: barrio || null,
        ciudad,
        fecha_solicitada: fechaSolicitada.toISOString(),
        notas_cliente: notas || null,
        estado: "solicitada",
        estado_pago: "pendiente",
      })
      .select("id_visita, referencia")
      .single();

    if (visitError) throw visitError;

    const { data: whatsappConfig, error: configError } = await admin
      .from("configuracion")
      .select("valor")
      .eq("clave", "whatsapp_negocio")
      .maybeSingle();

    if (configError) console.error("No se pudo leer whatsapp_negocio:", configError.message);
    const rawWhatsapp = whatsappConfig?.valor;
    const whatsapp = typeof rawWhatsapp === "string"
      ? rawWhatsapp.replace(/\\D/g, "")
      : "";

    return jsonResponse({
      ok: true,
      referencia: visit.referencia,
      whatsapp: whatsapp.length >= 10 ? whatsapp : null,
      message: "Solicitud registrada; pendiente de confirmación del negocio.",
    });
  } catch (error) {
    console.error("solicitar-visita:", error);
    return jsonResponse({ ok: false, error: "No se pudo registrar la solicitud. Revisa los datos e inténtalo nuevamente." }, 500);
  }
});
