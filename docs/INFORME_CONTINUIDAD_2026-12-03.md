# Informe de continuidad — Orbes Mobiliarios
**Fecha:** 3 de diciembre de 2026  
**Objetivo:** dejar el contexto técnico y comercial listo para continuar con Google Maps, Google Calendar y WhatsApp Business en un nuevo chat.

## 1. Proyecto y repositorio

- Repositorio: https://github.com/Orbis10/Orbes-Mobiliarios
- Proyecto Supabase: `ycktrpnrwqvhpnebmhsn`
- Frontend actual: `index.html`, `styles.css`, `app.js`
- Función pública de solicitudes: `supabase/functions/solicitar-visita/index.ts`
- No rehacer el formulario: ya registraba solicitudes correctamente antes de estos cambios.

## 2. Reglas comerciales confirmadas

### Origen y vehículo
- Ciudad: Cali, Colombia.
- Dirección de origen: Calle 33c #26-11, barrio Alfonso Barberena.
- Vehículo: carro.
- Combustible: gasolina.
- Precio informado: $16.500 COP por galón.
- Rendimiento informado: 60 km por galón.
- Se cobra el recorrido de ida y vuelta para calcular los costos de una visita tarifada.

### Barrios gratuitos
La visita es gratuita en estos 11 barrios de Cali:
1. Barberena
2. Santa Mónica
3. Paraíso
4. Villanueva
5. Rodeo
6. Asturias
7. 12 de Octubre
8. Eduardo Santos
9. Nueva Floresta
10. El Sindical
11. Prados de Oriente

El usuario indicó que la mayoría están en la comuna 12. La regla del sistema es la lista exacta de barrios confirmados, no una suposición geográfica por comuna.

### Tiempo de trabajo
- Valor base configurado: $15.000 COP por hora.
- Escenario alternativo guardado: $20.000 COP por hora.
- Se eligió $15.000 como escenario económico inicial; el siguiente chat puede comparar y recomendar el valor definitivo.
- La duración de la visita es variable.

### Devoluciones
Si el cliente contrata el trabajo después de pagar la visita, se devuelve el valor completo pagado por la visita. No se descuenta del valor del pedido. La devolución debe quedar registrada y solo marcarse realizada cuando una persona confirme que se hizo.

## 3. Matemática de la tarifa

Costo de combustible por kilómetro recorrido:

`16.500 / 60 = $275 COP por km`

Como se recorre ida y vuelta, para una distancia de ida de `d` kilómetros:

`Combustible = d × 2 × 275 = d × $550`

Fórmula objetivo de la visita tarifada:

`Tarifa = combustible ida/vuelta + (minutos totales / 60 × tarifa por hora) + (km totales × desgaste por km)`

Donde:
- `minutos totales` = desplazamiento de ida y vuelta + tiempo de atención en el lugar.
- `km totales` = distancia de ida × 2.
- La tarifa por hora está configurada inicialmente en $15.000; existe alternativa de $20.000.
- El desgaste por kilómetro está temporalmente en $0 porque el negocio no entregó ese costo real. No presentar este valor como si el mantenimiento ya estuviera cubierto.
- No se fijó una tarifa mínima arbitraria; el parámetro está en $0 hasta poder calcularla con distancia y duración reales.

### Escenarios ilustrativos (todavía no son cotizaciones)
Los siguientes escenarios consideran el tiempo total combinado de desplazamiento y atención. No incluyen desgaste/mantenimiento, que sigue pendiente.

| Distancia de ida | Gasolina ida/vuelta | Total con 1 h a $15.000 | Total con 1 h a $20.000 |
|---:|---:|---:|---:|
| 5 km | $2.750 | $17.750 | $22.750 |
| 10 km | $5.500 | $20.500 | $25.500 |
| 15 km | $8.250 | $23.250 | $28.250 |

Con 1,5 horas totales, los resultados son:
- 5 km: $25.250 a $15.000/h; $32.750 a $20.000/h.
- 10 km: $28.000 a $15.000/h; $35.500 a $20.000/h.
- 15 km: $30.750 a $15.000/h; $38.250 a $20.000/h.

Estos importes son costos base calculados con gasolina y tiempo; todavía falta añadir desgaste real del vehículo.

### Regla obligatoria de redondeo
- Toda tarifa final que se muestre o comunique al cliente debe redondearse **hacia arriba al siguiente múltiplo de $1.000 COP**.
- Ejemplo: $16.240 se convierte en $17.000; $17.000 se conserva en $17.000; $17.001 se convierte en $18.000.
- Aplicar el redondeo una sola vez, al resultado final de la tarifa, después de sumar todos los componentes. No redondear por separado gasolina, tiempo, distancia ni desgaste.
- Conservar en la base de datos el valor exacto calculado antes del redondeo y guardar también el valor final redondeado, o definir campos equivalentes antes de implementar esta lógica. El cliente debe ver el precio final redondeado.
- No aplicar esta regla a devoluciones ni a importes históricos ya pagados: se devuelve exactamente lo que el cliente pagó.

## 4. Cambios realizados en Supabase

Se revisó el esquema existente. Todas las tablas públicas encontradas tienen RLS habilitado.

Tablas existentes:
- `perfiles`
- `clientes`
- `configuracion`
- `catalogo_modelos`
- `catalogo_colores`
- `pedidos`
- `items_pedido`
- `zonas_visita`
- `visitas`
- `agenda`
- `gastos_transporte`
- `plantillas_mensaje`
- `conversaciones_whatsapp`
- `mensajes_whatsapp`
- `barrios_visita`
- `devoluciones_visita`

### Estructura de zonas y barrios
- Se crearon/activaron dos zonas: `Barrios gratuitos - Cali` y `Zonas por cotizar - Cali`.
- Se registraron los 11 barrios confirmados en `barrios_visita`.
- `barrios_visita` tiene RLS habilitado y política de administración basada en `private.es_admin()`.
- La tabla `visitas` ahora relaciona la solicitud con `id_barrio` e `id_zona`.

### Tarifas y snapshots
En `configuracion` quedaron:
- `precio_combustible_galon` = 16500
- `rendimiento_vehiculo_km_galon` = 60
- `tarifa_hora_trabajo_cop` = 15000
- `tarifa_hora_alternativa_cop` = 20000
- `costo_desgaste_por_km_cop` = 0 (provisional, pendiente de dato real)
- `tarifa_minima_visita_cop` = 0 (sin mínimo inventado)
- `formula_tarifa_visita` = combustible + tiempo + desgaste

En `visitas` se agregaron campos para:
- barrio relacionado y estado de tarifa;
- tarifa por hora snapshot;
- costo de desgaste por kilómetro snapshot;
- distancia de ida y distancia total;
- precio de gasolina y rendimiento snapshot;
- costo de desgaste total snapshot;
- tarifa mínima snapshot;
- marca y fecha de trabajo contratado.

Los snapshots permiten conservar los parámetros utilizados cuando se calcule una visita, aunque las tarifas cambien después.

### Devoluciones
Existe `devoluciones_visita`, relacionada con una visita, con valor, estado, método, referencia, responsables y fecha de realización. La tabla tiene RLS y política administrativa.

## 5. Cambios en el código

### Edge Function `solicitar-visita`
- Está desplegada y activa en versión 5.
- Conserva la creación de cliente y visita.
- Para solicitudes en Cali compara el barrio recibido con la lista activa, sin distinguir mayúsculas ni tildes.
- Si coincide con un barrio de zona gratuita, guarda `estado_tarifa = gratuita` y tarifa $0.
- Si no coincide, guarda `estado_tarifa = pendiente_calculo`; no inventa una tarifa ni declara que el barrio es gratuito.
- Guarda snapshots de precio de gasolina, rendimiento, tarifa por hora, costo de desgaste por km y tarifa mínima.
- Sigue devolviendo la referencia de la solicitud y el WhatsApp del negocio si está configurado.

### Página web
- `app.js` ahora presenta el resultado de clasificación de tarifa al enviar el formulario.
- `styles.css` conserva los saltos de línea en los avisos.
- El formulario mantiene el barrio como campo de texto; la comparación se hace en el backend.
- El envío de solicitud no confirma automáticamente la visita.

## 6. Verificación del estado actual

Verificación realizada después de los cambios:
- 11 barrios activos y clasificados como gratuitos.
- 2 zonas activas.
- 5 parámetros de tarifa creados.
- 16 tablas públicas detectadas; RLS habilitado en todas.
- La función `solicitar-visita` está activa en versión 5.
- No se reportaron hallazgos críticos de seguridad en la consulta de Supabase.
- El linter sí muestra advertencias de rendimiento por políticas SELECT permisivas duplicadas en algunas tablas existentes; no se modificaron porque no era necesario para esta tarea.
- El proyecto tiene registros previos (1 cliente y 1 visita); no se borraron.

**Nota de migraciones:** las sentencias se ejecutaron directamente en la base de datos y los archivos SQL se guardaron en GitHub. El historial de migraciones de Supabase aparece vacío en la consulta actual. Antes de adoptar un flujo formal de migraciones, revisar y reconciliar ese historial para no volver a ejecutar cambios sobre producción a ciegas.

## 7. Pendientes para la siguiente etapa

### Google Maps
1. Configurar Google Maps Routes API y facturación/cuotas.
2. Calcular distancia y duración de ida desde la dirección de origen hasta el cliente.
3. Duplicar distancia para el trayecto de regreso.
4. Calcular combustible, tiempo y desgaste.
5. Guardar los resultados y snapshots en `visitas`.
6. Mostrar al cliente una tarifa clara antes de que pague o confirmar manualmente cuando falte información.
7. Si Maps falla, conservar la solicitud y dejar la tarifa pendiente.

### Definir desgaste real
El negocio debe calcular una reserva por kilómetro para mantenimiento, llantas, aceite y desgaste. No fijar ese valor sin datos del vehículo/costos. Mientras esté en cero, el cálculo no cubre todos los costos del vehículo.

### Google Calendar
- Crear evento solo cuando el negocio confirme la visita.
- Evitar eventos duplicados.
- Manejar reprogramación y cancelación.
- No crear evento solo por recibir una solicitud.

### WhatsApp Business
- El negocio conserva su número actual.
- El número puede recibir SMS o llamada de verificación.
- No tiene cuenta Meta Business configurada todavía.
- Quiere un bot completo con intervención humana.
- Antes de prometer coexistencia entre WhatsApp Business App y Cloud API, verificar si el número es elegible.
- Cuando el cliente envíe un comprobante o reporte un pago, el bot debe derivar a una persona; reporte de pago no significa pago verificado.
- No almacenar tokens en el frontend; usar secretos de Edge Functions.

### Horarios y agenda
Reglas informadas:
- Lunes a viernes: 9:00–11:00 a. m. y 3:00–4:00 p. m.
- Sábados: 9:00 a. m.–12:00 p. m.
- Entre semana, solicitud a las 11:00 a. m. se acepta; a las 12:00 p. m. no.
- La duración de la visita es variable.
- La validación real de horarios todavía debe implementarse en backend; actualmente el formulario solo exige una fecha al menos una hora en el futuro.

## 8. Instrucciones para continuar

- No rehacer el formulario que ya funciona.
- No crear inventarios, proveedores, costos de materia prima ni módulos ajenos al alcance.
- No borrar datos existentes.
- Inspeccionar el esquema, código y políticas antes de modificar.
- No publicar secretos ni claves privadas.
- Probar cada cambio con una consulta o prueba real antes de declararlo terminado.
- Prioridad siguiente: Google Maps para completar la tarifa; después agenda/Calendar y WhatsApp Cloud API.


## 9. Plan de trabajo obligatorio para la siguiente etapa

El siguiente asistente debe **continuar el desarrollo**, no limitarse a dar recomendaciones generales. Antes de tocar código o configuración, debe presentar una planeación técnica concreta, verificar el estado actual y después ejecutar el trabajo por etapas. No rehacer componentes funcionales ni introducir datos ficticios.

### 9.1 Inventario inicial y diagnóstico

Primero inspeccionar el repositorio y Supabase para confirmar el estado real, porque este informe puede quedar desactualizado:
- Leer este informe y revisar los archivos actuales `index.html`, `styles.css`, `app.js`, `supabase/functions/solicitar-visita/index.ts` y los SQL existentes.
- Revisar las tablas `visitas`, `agenda`, `configuracion`, `gastos_transporte`, `clientes`, `barrios_visita` y `devoluciones_visita`: columnas, tipos, valores por defecto, constraints, índices, relaciones, RLS y policies.
- Confirmar qué secretos y variables están configurados, sin revelar sus valores.
- Confirmar versiones desplegadas de Edge Functions y comparar con el código del repositorio.
- Revisar facturación, cuotas y APIs habilitadas en Google Cloud/Meta cuando se tenga acceso autorizado.
- Detectar diferencias entre producción y archivos SQL antes de proponer migraciones. No ejecutar migraciones repetidas a ciegas.

### 9.2 Google Maps: herramientas, datos y decisiones

**Herramientas/servicios por evaluar**
- Google Maps Platform y Routes API (Compute Routes), o alternativa oficial equivalente si hay una razón técnica y económica documentada.
- Proyecto de Google Cloud con facturación habilitada.
- API key restringida por API y, cuando sea viable, por servidor/IP; nunca exponer una clave privilegiada en el frontend.
- Edge Function o backend seguro para consultar rutas y calcular tarifas.
- Registro de solicitudes, errores, duración y consumo para controlar cuotas y costos.

**Datos que el negocio debe proporcionar o confirmar**
- Dirección de origen ya registrada: Calle 33c #26-11, barrio Alfonso Barberena, Cali. Confirmar que sigue siendo el punto de salida.
- Dirección del cliente: debe capturarse en el formulario o en el flujo de atención; definir campos mínimos y validación.
- Medio de transporte: carro (ya informado).
- Precio por galón y rendimiento: $16.500 y 60 km/galón (confirmar vigencia al implementar).
- Tarifa por hora definitiva: comparar $15.000 y $20.000 con costos y decisión del negocio.
- Costo real de desgaste/mantenimiento por km: pendiente; obtenerlo con datos de mantenimiento, llantas, aceite y otros costos pertinentes. No inventarlo.
- Tarifa mínima: pendiente de decisión basada en costos reales; no fijarla arbitrariamente.
- Tiempo de atención estimado o forma de determinarlo: la duración es variable. Definir si se pregunta al cliente, se estima por tipo de trabajo o se deja para confirmación humana.
- Política para peajes, parqueaderos, tráfico, rutas alternativas y direcciones no encontradas, si aplica.

**Diseño funcional requerido**
1. Validar y geocodificar la dirección del cliente.
2. Calcular distancia y duración de ida con la ruta elegida; documentar si la ruta considera tráfico y qué parámetro temporal utiliza.
3. Calcular ida y vuelta sin asumir que la ruta de regreso siempre es idéntica si el servicio permite rutas diferentes; documentar la aproximación usada.
4. Calcular combustible, tiempo y desgaste usando snapshots de los parámetros vigentes.
5. Aplicar el redondeo final obligatorio al siguiente múltiplo de $1.000 COP.
6. Conservar por separado el costo exacto sin redondear y el precio final redondeado para auditoría.
7. Mantener gratuidad determinada exclusivamente por la lista de barrios activos; Maps no decide si un barrio es gratuito.
8. Si falla la API, no perder la solicitud: guardar estado pendiente de cálculo y permitir revisión humana.
9. Evitar consultas repetidas innecesarias; definir límites, caché razonable y manejo de errores.
10. Antes de activar cobros automáticos, probar rutas reales representativas y validar resultados con cálculos manuales.

**Criterios de aceptación**
- Un barrio de la lista confirmada queda gratuito aunque Maps devuelva una distancia.
- Un barrio no listado nunca se declara gratuito por inferencia.
- Una dirección inválida o una falla de Maps conserva la solicitud y no inventa una tarifa.
- La tarifa se calcula con ida/vuelta, tiempo total, desgaste configurado y snapshots.
- $16.240 se muestra como $17.000; $17.000 permanece $17.000.
- El valor histórico pagado y las devoluciones no se alteran por el redondeo.

### 9.3 Google Calendar: herramientas, datos y reglas

**Herramientas/servicios por evaluar**
- Google Calendar API.
- Cuenta de Google propietaria del calendario del negocio.
- OAuth 2.0 o mecanismo servidor-servidor compatible con el tipo de cuenta y permisos disponibles.
- Almacenamiento seguro de credenciales/tokens en secretos del backend; nunca en HTML o JavaScript público.
- Edge Function/backend para crear, actualizar y cancelar eventos.

**Datos que faltan confirmar**
- Correo/cuenta propietaria del calendario.
- Calendario específico que se utilizará.
- Zona horaria del negocio (usar `America/Bogota`, confirmarla en configuración).
- Duración predeterminada o reglas para determinar duración de cada visita.
- Datos que deben aparecer en el evento: nombre y contacto del cliente, dirección, tipo de trabajo, observaciones y referencia interna.
- Quién puede confirmar, reprogramar y cancelar visitas.

**Reglas funcionales**
- Una solicitud recibida no crea evento automáticamente.
- Crear evento solo después de confirmación humana de la visita.
- Guardar el ID externo del evento para evitar duplicados.
- Reprogramar actualizando el evento existente; cancelar usando el mismo vínculo.
- Manejar fallos de sincronización sin perder el estado de la visita y permitir reintentos controlados.
- Validar disponibilidad con los horarios del negocio: lunes a viernes 9:00–11:00 y 15:00–16:00; sábados 9:00–12:00. La solicitud de las 11:00 entre semana se acepta y la de las 12:00 no. La duración variable obliga a definir cómo encajan las visitas en esos rangos antes de bloquear espacios.
- No asumir intervalos, duración fija ni disponibilidad que no estén confirmados.

**Criterios de aceptación**
- Solicitud sin confirmar: ningún evento.
- Confirmación: un único evento enlazado a la visita.
- Reprogramación: se actualiza el evento existente, sin duplicarlo.
- Cancelación: el evento se cancela y la visita conserva trazabilidad.
- Error de Calendar: la visita permanece registrada y el error puede reintentarse.

### 9.4 WhatsApp Business: herramientas, datos y reglas

**Herramientas/servicios por evaluar**
- Meta Business Portfolio/Business Manager y Meta for Developers.
- WhatsApp Business Platform / Cloud API.
- Webhook público seguro para mensajes entrantes y estados de mensajes.
- Edge Functions o backend para procesar webhooks y enviar respuestas.
- Secrets para access token, app secret, verify token y demás credenciales; nunca incluirlos en frontend ni en el repositorio.
- Base de datos existente: `conversaciones_whatsapp`, `mensajes_whatsapp`, `plantillas_mensaje`, `clientes` y tablas relacionadas.
- Evaluar elegibilidad del número actual para coexistencia entre WhatsApp Business App y Cloud API antes de prometer que ambas aplicaciones funcionarán simultáneamente.

**Datos y acciones que faltan**
- Configurar Meta Business y verificar la empresa si Meta lo exige.
- Confirmar titularidad y elegibilidad del número actual mediante el flujo oficial; no solicitar ni publicar códigos de verificación en el chat.
- Definir quién administra Meta Business y quién atenderá las conversaciones transferidas.
- Confirmar nombre visible, categoría y datos comerciales del perfil.
- Preparar respuestas aprobadas sobre servicios, cobertura, horarios, visitas, tarifas, pagos y políticas.
- Confirmar los datos oficiales de pago de Nequi y Bancolombia (titular, número/cuenta y condiciones). No inventar ni mostrar información pendiente.
- Definir mensajes plantilla necesarios para conversaciones iniciadas por la empresa y revisar aprobación/costos de Meta vigentes.
- Definir consentimiento, aviso de privacidad, retención de mensajes y mecanismo para solicitar atención humana.

**Flujo mínimo del bot**
1. Identificar la intención del cliente y ofrecer opciones claras.
2. Orientar por catálogo/servicios sin inventar modelos, medidas, precios ni disponibilidad.
3. Capturar los datos mínimos para una solicitud de visita.
4. Consultar el backend para registrar la solicitud y comunicar si la tarifa es gratuita, está pendiente o ya fue calculada.
5. Explicar los medios de pago solo cuando los datos estén confirmados.
6. Si el cliente envía comprobante o informa que pagó, detener cualquier decisión automática sobre el pago y transferir el caso a una persona.
7. Un comprobante o mensaje del cliente no equivale a pago verificado.
8. Permitir que el cliente solicite hablar con una persona en cualquier momento.
9. Registrar mensajes, estados, asignación humana y resultado de la conversación.
10. Evitar respuestas automáticas duplicadas ante reintentos de webhooks.

**Criterios de aceptación**
- Webhook valida autenticidad y procesa eventos de forma idempotente.
- El bot responde solo con información confirmada.
- Solicitud de asesor humano transfiere la conversación.
- Comprobante o reporte de pago pausa el flujo automático y genera tarea para revisión humana.
- Ningún token o secreto aparece en el frontend, logs públicos o GitHub.

### 9.5 Privacidad, seguridad y cumplimiento

Antes de publicar los flujos:
- Revisar aviso de privacidad y política de tratamiento de datos personales aplicables en Colombia (Ley 1581 de 2012 y normas reglamentarias), con asesoría responsable cuando corresponda.
- Informar qué datos se recogen, para qué se usan, cómo se contacta al cliente y cómo ejercer sus derechos.
- Recoger solo datos necesarios para cotizar y coordinar visitas.
- Proteger datos de contacto, direcciones, conversaciones y comprobantes con RLS y permisos mínimos.
- Definir retención y eliminación de datos; no conservar comprobantes o conversaciones indefinidamente sin necesidad.
- No exponer service role, tokens de Meta, credenciales OAuth ni claves privadas en el navegador, repositorio o respuestas del bot.
- Revisar CORS de la Edge Function y restringirlo al dominio definitivo cuando este exista.

### 9.6 Plan de ejecución y entregables

Trabajar en este orden, sin bloquear todo el proyecto por datos que todavía no se han definido:

1. **Diagnóstico:** entregar inventario de estado real, diferencias encontradas, dependencias y riesgos.
2. **Plan técnico:** tabla por integración con herramienta, cuenta/permisos, datos disponibles, datos faltantes, costo/cuota, seguridad, cambios de base de datos, archivos a modificar y pruebas.
3. **Maps:** implementar primero cálculo de distancia/duración y tarifa, conservando el formulario y el manejo de fallos.
4. **Tarifas:** validar fórmula, snapshots, redondeo y pruebas manuales antes de mostrar precios definitivos.
5. **Agenda/Calendar:** definir duración y disponibilidad; después integrar confirmación, reprogramación y cancelación.
6. **WhatsApp:** verificar primero la elegibilidad del número y la configuración de Meta; luego construir webhook, bot y transferencia humana.
7. **Pruebas integrales:** probar formulario → solicitud → tarifa → confirmación → Calendar → WhatsApp y los caminos de error.
8. **Documentación:** actualizar este informe con decisiones confirmadas, datos pendientes, archivos/cambios, versiones desplegadas y resultados de pruebas.

En cada etapa:
- Explicar brevemente qué se va a cambiar y por qué.
- Inspeccionar el estado real antes de modificar.
- No pedir todos los datos de una vez: solicitar solo el dato imprescindible cuando se llegue a esa dependencia.
- Si falta un dato, dejar la función en estado seguro/pending y avanzar con las partes que sí pueden desarrollarse.
- No inventar precios, direcciones, credenciales, titulares, disponibilidad, tiempos ni reglas comerciales.
- No afirmar que algo funciona hasta ejecutar y observar una prueba real.
- Mantener el alcance en la web, visitas, tarifas, agenda y atención por WhatsApp; no agregar inventario, proveedores ni costos de producción.
