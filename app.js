import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL = "https://ycktrpnrwqvhpnebmhsn.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_Mwr-BnLJTna_wq-NEG9JtA_YGpP-5WV";
const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);

const form = document.querySelector("#visit-form");
const button = document.querySelector("#submit-button");
const feedback = document.querySelector("#feedback");
const whatsappAction = document.querySelector("#whatsapp-action");
const dateInput = document.querySelector("#fecha");

// Las fechas se muestran según la hora local del dispositivo.
const now = new Date();
now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
dateInput.min = new Date(now.getTime() + 60 * 60 * 1000).toISOString().slice(0, 16);

function showFeedback(message, isError = false) {
  feedback.hidden = false;
  feedback.classList.toggle("error", isError);
  feedback.textContent = message;
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  feedback.hidden = true;
  whatsappAction.hidden = true;

  if (!form.reportValidity()) return;

  const data = new FormData(form);
  const payload = {
    nombre: String(data.get("nombre") || "").trim(),
    telefono: String(data.get("telefono") || "").trim(),
    correo: String(data.get("correo") || "").trim(),
    ciudad: String(data.get("ciudad") || "").trim(),
    direccion: String(data.get("direccion") || "").trim(),
    barrio: String(data.get("barrio") || "").trim(),
    fecha_solicitada: new Date(String(data.get("fecha"))).toISOString(),
    notas: String(data.get("notas") || "").trim(),
    website: String(data.get("website") || ""),
  };

  button.disabled = true;
  button.querySelector("span:first-child").textContent = "Enviando solicitud...";

  try {
    const { data: result, error } = await supabase.functions.invoke("solicitar-visita", {
      body: payload,
    });

    if (error) throw error;
    if (!result?.ok || !result?.referencia) {
      throw new Error(result?.error || "No fue posible registrar la solicitud.");
    }

    showFeedback(
      `Solicitud registrada. Tu número de referencia es ${result.referencia}. La fecha todavía debe ser confirmada por el equipo.`
    );
    form.reset();

    if (result.whatsapp) {
      const message = [
        "Hola, acabo de registrar una solicitud de visita en Orbes Mobiliarios.",
        `Referencia: ${result.referencia}`,
        `Nombre: ${payload.nombre}`,
        `Fecha solicitada: ${new Date(payload.fecha_solicitada).toLocaleString("es-CO")}`,
        "Quedo atento(a) a la confirmación.",
      ].join("\\n");
      const url = `https://wa.me/${result.whatsapp}?text=${encodeURIComponent(message)}`;
      whatsappAction.innerHTML = "";
      const link = document.createElement("a");
      link.href = url;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.textContent = "Continuar por WhatsApp";
      whatsappAction.appendChild(link);
      whatsappAction.hidden = false;
    } else {
      showFeedback(
        `Solicitud registrada con referencia ${result.referencia}. El WhatsApp del negocio todavía no está configurado; conserva esta referencia.`
      );
    }
  } catch (error) {
    console.error("Error al registrar visita:", error);
    showFeedback(
      error?.message || "Ocurrió un error al enviar la solicitud. Inténtalo nuevamente.",
      true
    );
  } finally {
    button.disabled = false;
    button.querySelector("span:first-child").textContent = "Enviar solicitud";
  }
});
