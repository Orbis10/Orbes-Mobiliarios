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

function normalize(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return jsonResponse({ ok: false, error: "Método no permitido." }, 405);

  try {
    const publishableKeys = JSON.parse(Deno.env.get("SUPABASE_PUBLISHABLE_KEYS") ?? "{}");
    const expectedPublicKey = publishableKeys.default;
    if (!expectedPublicKey || req.headers.get("apikey") !== expectedPublicKey) {
      return jsonResponse({ ok: false, error: "Solicitud no autorizada." }, 401);
    }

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

    // Solo se reconoce como gratuita una coincidencia exacta de barrio en Cali.
    let barrioMatch: { id_barrio: number; id_zona: number; barrio: string } | null = null;
    let tipoZona: string | null = null;

    if (normalize(ciudad) === "cali" && barrio) {
      const { data: barrios, error: barriosError } = await admin
        .from("barrios_visita")
        .select("id_barrio, id_zona, barrio")
        .eq("ciudad", "Cali")
        .eq("activo", true);

      if (barriosError) throw barriosError;
      barrioMatch = (barrios ?? []).find((item) => normalize(item.barrio) === normalize(barrio)) ?? null;

      if (barrioMatch) {
        const { data: zona, error: zonaError } = await admin
          .from("zonas_visita")
          .select("tipo_zona")
          .eq("id_zona", barrioMatch.id_zona)
          .maybeSingle();
        if (zonaError) throw zonaError;
        tipoZona = zona?.tipo_zona ?? null;
      }
    }

    const { data: settings, error: settingsError } = await admin
      .from("configuracion")
      .select("clave, valor")
      .in("clave", ["precio_combustible_galon", "rendimiento_vehiculo_km_galon", "tarifa_hora_trabajo_cop", "costo_desgaste_por_km_cop", "tarifa_minima_visita_cop"]);

    if (settingsError) throw settingsError;
    const config = Object.fromEntries((settings ?? []).map((item) => [item.clave, item.valor]));
    const fuelPrice = Number(config.precio_combustible_galon ?? 16500);
    const kmPerGallon = Number(config.rendimiento_vehiculo_km_galon ?? 60);
    const hourlyRate = Number(config.tarifa_hora_trabajo_cop ?? 15000);
    const wearRate = Number(config.costo_desgaste_por_km_cop ?? 0);

    const isFree = tipoZona === "gratuita";
    const tariffState = isFree ? "gratuita" : "pendiente_calculo";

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
        id_zona: barrioMatch?.id_zona ?? null,
        id_barrio: barrioMatch?.id_barrio ?? null,
        nombre_solicitante: nombre,
        telefono_solicitante: telefono,
        direccion,
        barrio: barrio || null,
        ciudad,
        fecha_solicitada: fechaSolicitada.toISOString(),
        notas_cliente: notas || null,
        estado: "solicitada",
        estado_pago: isFree ? "no_aplica" : "pendiente",
        estado_tarifa: tariffState,
        tarifa_calculada: 0,
        tarifa_cobrada: 0,
        tarifa_reembolsable: !isFree,
        precio_combustible_galon_snapshot: fuelPrice,
        rendimiento_km_galon_snapshot: kmPerGallon,
        tarifa_minima_snapshot: Number(config.tarifa_minima_visita_cop ?? 0),
        tarifa_hora_snapshot: hourlyRate,
        costo_desgaste_por_km_snapshot: wearRate,
        costo_desgaste_snapshot: 0,
      })
      .select("id_visita, referencia")
      .single();

    if (visitError) throw visitError;

    const { data: whatsappConfig, error: whatsappError } = await admin
      .from("configuracion")
      .select("valor")
      .eq("clave", "whatsapp_negocio")
      .maybeSingle();

    if (whatsappError) console.error("No se pudo leer whatsapp_negocio:", whatsappError.message);
    const rawWhatsapp = whatsappConfig?.valor;
    const whatsapp = typeof rawWhatsapp === "string" ? rawWhatsapp.replace(/\D/g, "") : "";

    return jsonResponse({
      ok: true,
      referencia: visit.referencia,
      whatsapp: whatsapp.length >= 10 ? whatsapp : null,
      estado_tarifa: tariffState,
      tarifa: isFree ? 0 : null,
      mensaje_tarifa: isFree
        ? "Tu barrio está dentro de la cobertura gratuita."
        : "La solicitud quedó registrada. El valor de la visita se calculará al verificar la distancia y el tiempo de desplazamiento.",
      message: "Solicitud registrada; pendiente de confirmación del negocio.",
    });
  } catch (error) {
    console.error("solicitar-visita:", error);
    return jsonResponse({ ok: false, error: "No se pudo registrar la solicitud. Revisa los datos e inténtalo nuevamente." }, 500);
  }
});