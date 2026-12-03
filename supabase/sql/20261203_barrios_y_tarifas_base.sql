BEGIN;

INSERT INTO public.zonas_visita
  (nombre, distancia_min_km, distancia_max_km, recargo, activo, tipo_zona, descripcion)
VALUES
  ('Barrios gratuitos - Cali', 0, NULL, 0, true, 'gratuita',
   'Barrios autorizados por el negocio; visita sin cobro.'),
  ('Zonas por cotizar - Cali', 0, NULL, 0, true, 'tarifada',
   'Fuera de la lista gratuita; requiere distancia y cálculo antes de informar precio.')
ON CONFLICT (nombre) DO UPDATE SET
  tipo_zona = EXCLUDED.tipo_zona,
  activo = true,
  descripcion = EXCLUDED.descripcion;

ALTER TABLE public.visitas
  ADD COLUMN IF NOT EXISTS id_barrio bigint
    REFERENCES public.barrios_visita(id_barrio) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS estado_tarifa text NOT NULL DEFAULT 'pendiente_calculo',
  ADD COLUMN IF NOT EXISTS tarifa_hora_snapshot numeric(12,2),
  ADD COLUMN IF NOT EXISTS costo_desgaste_por_km_snapshot numeric(12,2);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'visitas_estado_tarifa_check'
      AND conrelid = 'public.visitas'::regclass
  ) THEN
    ALTER TABLE public.visitas
      ADD CONSTRAINT visitas_estado_tarifa_check
      CHECK (estado_tarifa IN ('gratuita', 'pendiente_calculo', 'calculada', 'pendiente_revision'));
  END IF;
END $$;

WITH zona_gratuita AS (
  SELECT id_zona
  FROM public.zonas_visita
  WHERE nombre = 'Barrios gratuitos - Cali'
  LIMIT 1
),
barrios(nombre) AS (
  VALUES
    ('Barberena'),
    ('Santa Mónica'),
    ('Paraíso'),
    ('Villanueva'),
    ('Rodeo'),
    ('Asturias'),
    ('12 de Octubre'),
    ('Eduardo Santos'),
    ('Nueva Floresta'),
    ('El Sindical'),
    ('Prados de Oriente')
)
INSERT INTO public.barrios_visita (ciudad, barrio, id_zona, activo)
SELECT 'Cali', barrios.nombre, zona_gratuita.id_zona, true
FROM barrios
CROSS JOIN zona_gratuita
ON CONFLICT (lower(btrim(ciudad)), lower(btrim(barrio)))
DO UPDATE SET
  id_zona = EXCLUDED.id_zona,
  activo = true,
  actualizado_en = now();

INSERT INTO public.configuracion (clave, valor, descripcion)
VALUES
  ('tarifa_hora_trabajo_cop', to_jsonb(15000::numeric),
   'Tarifa base de tiempo: $15.000 COP por hora. Escenario económico inicial.'),
  ('tarifa_hora_alternativa_cop', to_jsonb(20000::numeric),
   'Escenario alternativo para comparar: $20.000 COP por hora.'),
  ('costo_desgaste_por_km_cop', to_jsonb(0::numeric),
   'Reserva por mantenimiento/desgaste por km. En cero provisional hasta definir costo real.'),
  ('tarifa_minima_visita_cop', to_jsonb(0::numeric),
   'Sin mínimo arbitrario: se calcula a partir de distancia, tiempo y costos configurados.'),
  ('formula_tarifa_visita',
   to_jsonb('combustible_ida_vuelta + tiempo_total_horas * tarifa_hora + desgaste_ida_vuelta'::text),
   'Modelo transparente; distancia y duración se conectarán con Google Maps.')
ON CONFLICT (clave) DO UPDATE SET
  valor = EXCLUDED.valor,
  descripcion = EXCLUDED.descripcion,
  actualizado_en = now();

COMMIT;
