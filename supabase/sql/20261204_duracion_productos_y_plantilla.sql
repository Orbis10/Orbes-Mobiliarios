create or replace function public.minutos_atencion_productos(p_productos jsonb) returns integer language plpgsql stable set search_path='' as $$
declare v_total integer; v_max integer:=public.config_numero('atencion_max_minutos')::integer;
begin
 select coalesce(sum(least(greatest(coalesce((p.value->>'cantidad')::integer,1),1),20)*coalesce(t.minutos,10)),0) into v_total
 from jsonb_array_elements(case when jsonb_typeof(p_productos)='array' then p_productos else '[]'::jsonb end) p(value)
 left join public.tiempos_atencion t on t.tipo=p.value->>'tipo';
 return least(greatest(v_total,20),v_max);
end; $$;
insert into public.plantillas_mensaje(clave,descripcion,texto,activo) values('admin_whatsapp_tarifa','Mensaje que el carpintero envía al cliente para confirmar el precio de la visita','Hola {nombre}. El valor de la visita a {direccion} es {tarifa}. ¿Nos confirmas para agendar?',true) on conflict(clave) do nothing;
update public.tiempos_atencion set minutos=case when tipo='cocina' then 30 when tipo='closet' then 20 when tipo in ('bano','puerta','mueble','otro') then 10 else minutos end,actualizado_en=now();
