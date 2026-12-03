# Orbes Mobiliarios — solicitud de visita

Frontend inicial en HTML, CSS y JavaScript puro. La solicitud pública se registra mediante la Edge Function `solicitar-visita`; el navegador nunca recibe una clave secreta.

## Archivos
- `index.html`: formulario de solicitud.
- `styles.css`: estilos responsive.
- `app.js`: conexión al proyecto Supabase y apertura de WhatsApp.
- `supabase/functions/solicitar-visita/index.ts`: backend de registro seguro.

## Flujo actual
1. El cliente envía sus datos y fecha solicitada.
2. La Edge Function valida y crea/actualiza el cliente.
3. Registra la visita con estado `solicitada` y pago `pendiente`.
4. Devuelve la referencia.
5. Si `configuracion.whatsapp_negocio` tiene un número válido, el formulario muestra el enlace para continuar en WhatsApp.

## Pendiente antes de publicar
- Configurar `whatsapp_negocio` con el número internacional del negocio, solo dígitos e incluyendo el indicativo de Colombia (57).
- Configurar dirección y coordenadas del origen, precio de combustible, rendimiento, costo por hora y tarifa mínima.
- Integrar un proveedor de rutas para calcular distancia y tiempo reales. El formulario inicial no calcula ni cobra tarifas todavía.
- Revisar las advertencias de seguridad detectadas por Supabase y añadir protección contra abuso/rate limiting antes de anunciar el formulario públicamente.
- Configurar el dominio permitido en CORS cuando el sitio tenga dominio definitivo.
