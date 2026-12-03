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
- La función `solicitar-visita` está activa en versión 4.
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
