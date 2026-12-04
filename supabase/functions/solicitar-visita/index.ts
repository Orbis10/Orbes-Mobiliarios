import { createClient } from "npm:@supabase/supabase-js@2";

// Solicitud pública de visita: valida, registra cliente (uno por teléfono) y visita, calcula la
// tarifa con Google Routes (si está configurado) y devuelve el enlace de WhatsApp con el mensaje
// preliminar. No usa la API de WhatsApp: solo un enlace wa.me.

const TIPOS_VALIDOS = ["cocina", "closet", "bano", "puerta", "mueble", "otro"];
const ETIQUETA_TIPO: Record<string, string> = {
  cocina: "Cocina",
  closet: "Closet",
  bano: "Mueble de baño",
  puerta: "Puerta",
  mueble: "Mueble",
  otro: "Otro",
};
const LIMITE_IP_HORA = 8;
const LIMITE_TELEFONO_HORA = 4;
const COLUMNAS_VISITA =
  "id_visita, referencia, estado_tarifa, nombre_solicitante, direccion, barrio, ciudad, fecha_solicitada, tipos_mueble, tarifa_cobrada, distancia_total_km, minutos_desplazamiento, minutos_visita, productos_solicitados";

// deno-lint-ignore no-explicit-any
type Cliente = any;
type Horario = Record<string, string[][]>;

function corsHeaders(req: Request) {
  // Si se define el secreto ALLOWED_ORIGINS (dominios separados por coma) se restringe el origen.
  const allowed = (Deno.env.get("ALLOWED_ORIGINS") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  const origin = req.headers.get("origin") ?? "";
  const allowOrigin = allowed.length === 0 ? "*" : allowed.includes(origin) ? origin : allowed[0];
  return {
    "Access-Control-Allow-Origin": allowOrigin,
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
}

function cleanText(value: unknown, max: number) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function normalize(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();
}

function normalizarTelefono(raw: string): string | null {
  let digits = raw.replace(/\D/g, "");
  if (digits.startsWith("00")) digits = digits.slice(2);
  if (digits.length === 10 && digits.startsWith("3")) digits = "57" + digits;
  if (digits.length < 10 || digits.length > 15) return null;
  return digits;
}

async function sha256(text: string) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

function formatearFecha(iso: string) {
  return new Date(iso).toLocaleString("es-CO", {
    timeZone: "America/Bogota",
    dateStyle: "full",
    timeStyle: "short",
  });
}

function formatearCOP(valor: number) {
  return new Intl.NumberFormat("es-CO", { style: "currency", currency: "COP", maximumFractionDigits: 0 }).format(valor);
}

function llenarPlantilla(texto: string, valores: Record<string, string>) {
  let out = texto;
  for (const [clave, valor] of Object.entries(valores)) out = out.split(`{${clave}}`).join(valor);
  return out;
}

// ---- Horario de atención (hora de Colombia) ----
function horaLegible(hhmm: string) {
  const [h, m] = hhmm.split(":").map(Number);
  if (h === 12 && m === 0) return "12:00 m.";
  const sufijo = h < 12 ? "a. m." : "p. m.";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, "0")} ${sufijo}`;
}

function describirHorario(horario: Horario) {
  const franjas = (clave: string) =>
    (horario[clave] ?? []).map(([a, b]) => `${horaLegible(a)} a ${horaLegible(b)}`).join(" y ");
  const partes: string[] = [];
  if ((horario["lun-vie"] ?? []).length) partes.push(`lunes a viernes de ${franjas("lun-vie")}`);
  if ((horario["sab"] ?? []).length) partes.push(`sábados de ${franjas("sab")}`);
  return partes.join("; ");
}

function dentroDeHorario(horario: Horario, fecha: Date) {
  const partes = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone: "America/Bogota", weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
    }).formatToParts(fecha).map((p) => [p.type, p.value]),
  );
  const hora = `${partes.hour}:${partes.minute}`;
  const dia = partes.weekday as string;
  const franjas = ["Mon", "Tue", "Wed", "Thu", "Fri"].includes(dia)
    ? horario["lun-vie"] ?? []
    : dia === "Sat" ? horario["sab"] ?? [] : [];
  return franjas.some(([inicio, fin]) => hora >= inicio && hora <= fin);
}

async function configNumero(admin: Cliente, clave: string): Promise<number> {
  const { data, error } = await admin.rpc("config_numero", { p_clave: clave });
  if (error) throw error;
  return Number(data);
}

// Consulta distancia y tiempo de ida con Google Routes API (solo servidor; la clave es un secreto).
async function consultarRuta(origen: string, destino: string, apiKey: string) {
  const resp = await fetch("https://routes.googleapis.com/directions/v2:computeRoutes", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Goog-Api-Key": apiKey,
      "X-Goog-FieldMask": "routes.distanceMeters,routes.duration",
    },
    body: JSON.stringify({
      origin: { address: origen },
      destination: { address: destino },
      travelMode: "DRIVE",
      languageCode: "es-CO",
      regionCode: "CO",
      units: "METRIC",
    }),
    signal: AbortSignal.timeout(8000),
  });
  if (!resp.ok) {
    const texto = await resp.text();
    throw new Error(`Routes API ${resp.status}: ${texto.slice(0, 150)}`);
  }
  const data = await resp.json();
  const ruta = data.routes?.[0];
  if (!ruta || typeof ruta.duration !== "string") throw new Error("Sin ruta para esa dirección");
  const segundos = parseInt(ruta.duration.replace("s", ""), 10);
  if (Number.isNaN(segundos)) throw new Error("Duración de ruta inválida");
  return {
    km: Math.round(Number(ruta.distanceMeters ?? 0) / 10) / 100,
    minutos: Math.max(1, Math.ceil(segundos / 60)),
  };
}

// Calcula la tarifa de una visita no gratuita. Nunca lanza: si algo falla, deja la visita en revisión.
async function calcularTarifaAutomatica(admin: Cliente, visita: Cliente) {
  const marcarRevision = async (motivo: string) => {
    await admin.from("visitas")
      .update({ estado_tarifa: "pendiente_revision", ruta_error: motivo.slice(0, 200) })
      .eq("id_visita", visita.id_visita);
  };
  try {
    const apiKey = Deno.env.get("GOOGLE_MAPS_API_KEY");
    if (!apiKey) return await marcarRevision("Google Maps no está configurado");

    const maxDia = await configNumero(admin, "ruta_max_consultas_dia");
    const inicioDia = new Date();
    inicioDia.setUTCHours(0, 0, 0, 0);
    const { count, error: conteoError } = await admin.from("visitas")
      .select("id_visita", { count: "exact", head: true })
      .eq("ruta_fuente", "google_routes")
      .gte("ruta_calculada_en", inicioDia.toISOString());
    if (conteoError) throw conteoError;
    if ((count ?? 0) >= maxDia) return await marcarRevision("Se alcanzó el tope diario de consultas a Google Routes");

    const { data: origenCfg, error: origenError } = await admin
      .from("configuracion").select("valor").eq("clave", "direccion_origen").maybeSingle();
    if (origenError) throw origenError;
    const origen = typeof origenCfg?.valor === "string" ? origenCfg.valor : "";
    if (!origen) return await marcarRevision("Falta la dirección de origen en la configuración");

    const destino = [visita.direccion, visita.barrio, visita.ciudad, "Colombia"].filter(Boolean).join(", ");
    const ruta = await consultarRuta(origen, destino, apiKey);

    const maxKm = await configNumero(admin, "ruta_max_distancia_ida_km");
    const maxMin = await configNumero(admin, "ruta_max_minutos_ida");
    const fuera = ruta.km > maxKm || ruta.minutos > maxMin;

    const { error: guardarError } = await admin.from("visitas").update({
      distancia_ida_km: ruta.km,
      minutos_desplazamiento: ruta.minutos,
      ruta_fuente: "google_routes",
      ruta_calculada_en: new Date().toISOString(),
      ruta_error: fuera ? "Ruta fuera del rango habitual; revisar la dirección" : null,
      ...(fuera ? { estado_tarifa: "pendiente_revision" } : {}),
    }).eq("id_visita", visita.id_visita);
    if (guardarError) throw guardarError;
    if (fuera) return;

    const { error: calcError } = await admin.rpc("recalcular_tarifa_visita", { p_id_visita: visita.id_visita });
    if (calcError) throw calcError;
  } catch (error) {
    console.error("calcularTarifaAutomatica:", error);
    try {
      await marcarRevision(error instanceof Error ? error.message : "Error al calcular la ruta");
    } catch (e) {
      console.error("No se pudo marcar la visita para revisión:", e);
    }
  }
}

async function construirRespuesta(admin: Cliente, visita: Cliente) {
  const { data: filas, error } = await admin
    .from("configuracion")
    .select("clave, valor")
    .in("clave", ["whatsapp_negocio", "nombre_negocio"]);
  if (error) console.error("No se pudo leer la configuración pública:", error.message);
  const cfg = Object.fromEntries((filas ?? []).map((f: { clave: string; valor: unknown }) => [f.clave, f.valor]));

  const estado = visita.estado_tarifa as string;
  let tarifa: number | null = null;
  let tarifaTexto: string;
  let mensajeTarifa: string;
  if (estado === "gratuita") {
    tarifa = 0;
    tarifaTexto = "Gratis (tu barrio está en la cobertura gratuita)";
    mensajeTarifa = "Tu barrio está dentro de la cobertura gratuita.";
  } else if (estado === "calculada") {
    tarifa = Number(visita.tarifa_cobrada);
    tarifaTexto = formatearCOP(tarifa);
    mensajeTarifa = `El valor de la visita es ${formatearCOP(tarifa)}.`;
  } else {
    tarifaTexto = "Por confirmar; te la confirmamos por WhatsApp";
    mensajeTarifa = "Registramos tu solicitud. El valor de la visita lo confirmamos por WhatsApp.";
  }
  const numero = normalizarTelefono(String(cfg.whatsapp_negocio ?? "").replace(/\\D/g, ""));
  const productos = (visita.productos_solicitados ?? [])
    .map((p: { nombre?: string; cantidad?: number }) => `${Math.max(1, Number(p.cantidad ?? 1))} x ${cleanText(p.nombre, 100)}`)
    .join(", ");
  const mensajeCliente = [
    "Hola, registré una solicitud de visita en Orbes Mobiliarios.",
    `Nombre: ${visita.nombre_solicitante}`,
    `Dirección: ${[visita.direccion, visita.barrio, visita.ciudad].filter(Boolean).join(", ")}`,
    productos ? `Productos: ${productos}` : "",
    `Referencia: ${visita.referencia}`,
  ].filter(Boolean).join("\\n");
  return {
    ok: true,
    referencia: visita.referencia,
    whatsapp: numero,
    whatsapp_url: numero ? `https://wa.me/${numero}?text=${encodeURIComponent(mensajeCliente)}` : null,
    estado: "solicitada",
    message: "Solicitud registrada; pendiente de revisión y confirmación del negocio.",
  };
}

Deno.serve(async (req: Request) => {
  const cors = corsHeaders(req);
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ ok: false, error: "Método no permitido." }, 405);

  try {
    const publishableKeys = JSON.parse(Deno.env.get("SUPABASE_PUBLISHABLE_KEYS") ?? "{}");
    const expectedPublicKey = publishableKeys.default;
    if (!expectedPublicKey || req.headers.get("apikey") !== expectedPublicKey) {
      return json({ ok: false, error: "Solicitud no autorizada." }, 401);
    }

    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    if (!supabaseUrl || !serviceRoleKey) {
      console.error("Faltan SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY.");
      return json({ ok: false, error: "El servicio no está configurado." }, 500);
    }

    let body: Record<string, unknown>;
    try {
      body = await req.json();
    } catch {
      return json({ ok: false, error: "Solicitud inválida." }, 400);
    }
    if (cleanText(body.website, 200)) return json({ ok: false, error: "Solicitud inválida." }, 400);

    const nombre = cleanText(body.nombre, 100);
    const telefono = normalizarTelefono(cleanText(body.telefono, 30));
    const correo = cleanText(body.correo, 150).toLowerCase();
    const ciudadEntrada = cleanText(body.ciudad, 100);
    const direccion = cleanText(body.direccion, 220);
    const barrio = cleanText(body.barrio, 100);
    const notas = cleanText(body.notas, 1200);
    const claveIdem = cleanText(body.clave_idempotencia, 80);
    const fechaSolicitada = new Date(String(body.fecha_solicitada ?? ""));
    const productosSolicitados = Array.isArray(body.productos_solicitados)
      ? body.productos_solicitados.slice(0, 30).map((p) => ({
        tipo: typeof p?.tipo === "string" && TIPOS_VALIDOS.includes(p.tipo) ? p.tipo : "otro",
        nombre: cleanText(p?.nombre, 100) || "Producto por definir",
        cantidad: Math.max(1, Math.min(20, Number.isInteger(Number(p?.cantidad)) ? Number(p.cantidad) : 1)),
        slug: cleanText(p?.slug, 120),
      }))
      : [];
    const tipos = [...new Set(productosSolicitados.length
      ? productosSolicitados.map((p) => p.tipo)
      : (Array.isArray(body.tipos_mueble) ? body.tipos_mueble.filter((t): t is string => typeof t === "string" && TIPOS_VALIDOS.includes(t)) : []))];

    if (!nombre || !ciudadEntrada || !direccion || Number.isNaN(fechaSolicitada.getTime())) {
      return json({ ok: false, error: "Completa los campos obligatorios correctamente." }, 400);
    }
    if (!telefono) {
      return json({ ok: false, error: "Escribe un número de WhatsApp válido (por ejemplo 3001234567)." }, 400);
    }
    if (claveIdem && !/^[A-Za-z0-9_-]{8,80}$/.test(claveIdem)) {
      return json({ ok: false, error: "Solicitud inválida." }, 400);
    }
    const ahora = Date.now();
    if (fechaSolicitada.getTime() < ahora + 60 * 60 * 1000) {
      return json({ ok: false, error: "Selecciona una fecha de al menos una hora en el futuro." }, 400);
    }
    if (fechaSolicitada.getTime() > ahora + 365 * 24 * 60 * 60 * 1000) {
      return json({ ok: false, error: "Selecciona una fecha dentro del próximo año." }, 400);
    }
    if (correo && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo)) {
      return json({ ok: false, error: "El correo electrónico no tiene un formato válido." }, 400);
    }

    const ciudad = normalize(ciudadEntrada) === "cali" ? "Cali" : ciudadEntrada;
    const admin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    // Idempotencia: reenviar el mismo formulario devuelve la misma solicitud.
    if (claveIdem) {
      const { data: previa, error: previaError } = await admin
        .from("visitas").select(COLUMNAS_VISITA).eq("clave_idempotencia", claveIdem).maybeSingle();
      if (previaError) throw previaError;
      if (previa) return json(await construirRespuesta(admin, previa));
    }

    // Horario de atención (configurable en la tabla configuracion, clave horario_visitas).
    const { data: horarioCfg, error: horarioError } = await admin
      .from("configuracion").select("valor").eq("clave", "horario_visitas").maybeSingle();
    if (horarioError) throw horarioError;
    const horario = horarioCfg?.valor as Horario | undefined;
    if (horario && !dentroDeHorario(horario, fechaSolicitada)) {
      return json({
        ok: false,
        error: `Elige una hora dentro de nuestro horario de visitas: ${describirHorario(horario)}.`,
      }, 400);
    }

    // Límite de solicitudes por IP y por teléfono (ventana de una hora).
    const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "desconocida";
    const huellaIp = await sha256("ip:" + ip);
    const huellaTel = await sha256("tel:" + telefono);
    const desde = new Date(ahora - 60 * 60 * 1000).toISOString();
    const [porIp, porTel] = await Promise.all([
      admin.from("intentos_solicitud").select("id", { count: "exact", head: true })
        .eq("tipo", "ip").eq("huella", huellaIp).gte("creado_en", desde),
      admin.from("intentos_solicitud").select("id", { count: "exact", head: true })
        .eq("tipo", "telefono").eq("huella", huellaTel).gte("creado_en", desde),
    ]);
    if (porIp.error) throw porIp.error;
    if (porTel.error) throw porTel.error;
    if ((porIp.count ?? 0) >= LIMITE_IP_HORA || (porTel.count ?? 0) >= LIMITE_TELEFONO_HORA) {
      return json({ ok: false, error: "Hiciste varias solicitudes seguidas. Inténtalo de nuevo en un rato o escríbenos por WhatsApp." }, 429);
    }
    const { error: intentoError } = await admin.from("intentos_solicitud").insert([
      { tipo: "ip", huella: huellaIp },
      { tipo: "telefono", huella: huellaTel },
    ]);
    if (intentoError) throw intentoError;
    if (Math.random() < 0.02) {
      await admin.from("intentos_solicitud").delete().lt("creado_en", new Date(ahora - 2 * 24 * 60 * 60 * 1000).toISOString());
    }

    // Solo se reconoce como gratuita una coincidencia exacta de barrio en Cali.
    let barrioMatch: { id_barrio: number; id_zona: number; barrio: string } | null = null;
    let tipoZona: string | null = null;
    if (ciudad === "Cali" && barrio) {
      const { data: barrios, error: barriosError } = await admin
        .from("barrios_visita").select("id_barrio, id_zona, barrio").eq("ciudad", "Cali").eq("activo", true);
      if (barriosError) throw barriosError;
      barrioMatch = (barrios ?? []).find((item) => normalize(item.barrio) === normalize(barrio)) ?? null;
      if (barrioMatch) {
        const { data: zona, error: zonaError } = await admin
          .from("zonas_visita").select("tipo_zona").eq("id_zona", barrioMatch.id_zona).eq("activo", true).maybeSingle();
        if (zonaError) throw zonaError;
        tipoZona = zona?.tipo_zona ?? null;
      }
    }
    const esGratuita = tipoZona === "gratuita";

    // Un cliente por teléfono; un cliente existente no se modifica desde un formulario público.
    const buscarCliente = async () => {
      const { data, error } = await admin.from("clientes").select("id_cliente").eq("telefono_whatsapp", telefono).maybeSingle();
      if (error) throw error;
      return data?.id_cliente ?? null;
    };
    let idCliente: number | null = await buscarCliente();
    if (!idCliente) {
      const { data: nuevo, error: nuevoError } = await admin.from("clientes").insert({
        nombre, telefono_whatsapp: telefono, correo: correo || null, direccion,
        barrio: barrio || null, ciudad, etapa: "prospecto",
      }).select("id_cliente").single();
      if (nuevoError) {
        if (nuevoError.code === "23505") idCliente = await buscarCliente();
        else throw nuevoError;
      } else {
        idCliente = nuevo.id_cliente;
      }
    }
    if (!idCliente) throw new Error("No se pudo obtener el cliente.");

    const { data: minutos, error: minutosError } = await admin.rpc("minutos_atencion_productos", { p_productos: productosSolicitados });
    if (minutosError) throw minutosError;

    const { data: visita, error: visitaError } = await admin.from("visitas").insert({
      id_cliente: idCliente,
      id_zona: barrioMatch?.id_zona ?? null,
      id_barrio: barrioMatch?.id_barrio ?? null,
      nombre_solicitante: nombre,
      telefono_solicitante: telefono,
      direccion,
      barrio: barrio || null,
      ciudad,
      fecha_solicitada: fechaSolicitada.toISOString(),
      notas_cliente: notas || null,
      tipos_mueble: tipos,
      productos_solicitados: productosSolicitados,
      minutos_visita: minutos,
      estado: "solicitada",
      estado_pago: esGratuita ? "no_aplica" : "pendiente",
      estado_tarifa: esGratuita ? "gratuita" : "pendiente_calculo",
      tarifa_calculada: 0,
      tarifa_cobrada: 0,
      tarifa_exacta: esGratuita ? 0 : null,
      tarifa_reembolsable: !esGratuita,
      clave_idempotencia: claveIdem || null,
    }).select(COLUMNAS_VISITA).single();

    if (visitaError) {
      if (visitaError.code === "23505" && claveIdem) {
        const { data: previa } = await admin.from("visitas").select(COLUMNAS_VISITA).eq("clave_idempotencia", claveIdem).maybeSingle();
        if (previa) return json(await construirRespuesta(admin, previa));
      }
      throw visitaError;
    }

    let visitaFinal = visita;
    if (!esGratuita) {
      await calcularTarifaAutomatica(admin, visita);
      const { data: actualizada, error: actualizadaError } = await admin
        .from("visitas").select(COLUMNAS_VISITA).eq("id_visita", visita.id_visita).single();
      if (actualizadaError) throw actualizadaError;
      visitaFinal = actualizada;
    }

    return json(await construirRespuesta(admin, visitaFinal));
  } catch (error) {
    console.error("solicitar-visita:", error);
    return json({ ok: false, error: "No se pudo registrar la solicitud. Revisa los datos e inténtalo nuevamente." }, 500);
  }
});
