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
    // La clave publicable solo identifica la aplicación; no concede privilegios administrativos.
    const publishableKeys = JSON.parse(Deno.env.get("SUPABASE_PUBLISHABLE_KEYS") ?? "{}");
    const expectedPublicKey = publishableKeys.default;
    if (!expectedPublicKey || req.headers.get("apikey") !== expectedPublicKey) {
      return jsonResponse({ ok: false, error: "Solicitud no autorizada." }, 401);
    }

    // La clave service_role solo se utiliza dentro de esta función, nunca en el navegador.
    // Supabase mantiene esta variable heredada disponible en proyectos existentes.
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    if (!supabaseUrl || !serviceRoleKey) {
      console.error("Faltan SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY.");
      return jsonResponse({ ok: false, error: "El servicio no está configurado." }, 500);
    }

    const body = await req.json();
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
    if (correo && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo)) {
      return jsonResponse({ ok: false, error: "El correo electrónico no tiene un formato válido." }, 400);
    }

    const admin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    // Cada solicitud pública crea un registro de cliente independiente.
    // No se modifica un cliente existente basándose únicamente en un teléfono no verificado.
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

    const { data: visit, error: visitError } = await admin
      .from("visitas")
      .insert({
        id_cliente: newClient.id_cliente,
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
    const whatsapp = typeof rawWhatsapp === "string" ? rawWhatsapp.replace(/\D/g, "") : "";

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