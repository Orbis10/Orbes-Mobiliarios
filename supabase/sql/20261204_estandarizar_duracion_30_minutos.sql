update public.tiempos_atencion set minutos = 30, actualizado_en = now();
update public.configuracion set valor = to_jsonb(60), actualizado_en = now() where clave = 'atencion_max_minutos';
