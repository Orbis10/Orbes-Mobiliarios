# Orbes Mobiliarios — catálogo, solicitudes y administración

Aplicación web estática en HTML, CSS y JavaScript, conectada al proyecto Supabase.

## Módulos
- `index.html`: catálogo principal por cocinas, closets, muebles y puertas.
- `formulario/index.html`: formulario de visitas; admite varios productos, cantidades, dirección y hora solicitada.
- `administrador.html`: acceso administrativo, solicitudes, tarifas manuales, agenda y plantilla de WhatsApp.
- `supabase/functions/solicitar-visita/index.ts`: registra solicitudes de forma segura.

## Flujo
1. El visitante selecciona uno o varios productos en el catálogo y continúa al formulario.
2. La solicitud se registra en Supabase; el cliente no recibe ni ve una tarifa.
3. El administrador revisa la solicitud, registra manualmente el precio y prepara el mensaje de WhatsApp.
4. La visita pasa a la agenda cuando el administrador la confirma.

## Rutas y tarifas
La consulta de Google Routes y el cálculo automático de tarifas están desactivados en esta etapa. La tarifa queda pendiente de revisión manual en el administrador. No se necesita una clave de Google Maps para registrar solicitudes.

## Publicación
El repositorio todavía requiere configurar un proveedor de hosting estático (por ejemplo GitHub Pages, Netlify o Vercel) para obtener una URL pública. Supabase almacena los datos y ejecuta la función; no aloja por sí solo estas páginas HTML.

## Configuración de administrador
Crear el usuario en Supabase Authentication y asignarle el rol `admin` en `public.perfiles`. No guardar contraseñas en el repositorio. Las políticas RLS deben permitir al rol administrativo consultar y actualizar visitas, agenda y plantillas.
