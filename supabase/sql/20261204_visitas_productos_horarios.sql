alter table public.visitas add column if not exists productos_solicitados jsonb not null default '[]'::jsonb;
update public.configuracion set valor=to_jsonb('573167529154'::text),actualizado_en=now() where clave='whatsapp_negocio';
update public.configuracion set valor=to_jsonb(60),actualizado_en=now() where clave='atencion_max_minutos';
update public.tiempos_atencion set minutos=case when tipo in ('bano','puerta','mueble','otro') then 15 else 30 end,actualizado_en=now();
create or replace function public.minutos_atencion(p_tipos text[]) returns integer language plpgsql stable set search_path='' as $$
declare v_max integer:=public.config_numero('atencion_max_minutos')::integer; v_suma integer;
begin
 select coalesce(sum(t.minutos),0) into v_suma from unnest(coalesce(p_tipos,'{}'::text[])) as seleccionado(tipo) join public.tiempos_atencion t on t.tipo=seleccionado.tipo;
 if v_suma<=0 then return v_max; end if; return least(greatest(v_suma,20),v_max);
end; $$;
create index if not exists visitas_fecha_estado_idx on public.visitas(fecha_solicitada,estado);
create or replace function private.validar_horario_y_cruce_visita() returns trigger language plpgsql security definer set search_path='' as $$
declare v_horario jsonb; v_dia text; v_hora text; v_franja jsonb; v_inicio text; v_cierre text; v_dentro boolean:=false; v_cierre_ts timestamptz; v_drive integer:=greatest(coalesce(new.minutos_desplazamiento,30),0); v_atencion integer:=greatest(coalesce(new.minutos_visita,30),1); v_inicio_bloque timestamptz; v_fin_bloque timestamptz; v_conflicto boolean:=false;
begin
 if new.estado='cancelada' or new.fecha_solicitada is null then return new; end if;
 select c.valor into v_horario from public.configuracion c where c.clave='horario_visitas';
 if v_horario is not null then
  v_dia:=lower(to_char(new.fecha_solicitada at time zone 'America/Bogota','Dy'));
  v_hora:=to_char(new.fecha_solicitada at time zone 'America/Bogota','HH24:MI');
  for v_franja in select value from jsonb_array_elements(case when v_dia in ('mon','tue','wed','thu','fri') then coalesce(v_horario->'lun-vie','[]'::jsonb) when v_dia='sat' then coalesce(v_horario->'sab','[]'::jsonb) else '[]'::jsonb end) loop
   v_inicio:=v_franja->>0; v_cierre:=v_franja->>1;
   if v_hora>=v_inicio and v_hora<=v_cierre then v_dentro:=true; v_cierre_ts:=(((new.fecha_solicitada at time zone 'America/Bogota')::date+v_cierre::time) at time zone 'America/Bogota'); exit; end if;
  end loop;
  if not v_dentro then raise exception 'La hora elegida está fuera del horario de visitas.'; end if;
 end if;
 v_inicio_bloque:=new.fecha_solicitada-make_interval(mins=>v_drive);
 v_fin_bloque:=new.fecha_solicitada+make_interval(mins=>v_atencion+v_drive);
 if v_cierre_ts is not null and v_fin_bloque>v_cierre_ts then raise exception 'La duración estimada de la visita y el recorrido supera el horario de atención. Elige otra hora o franja.'; end if;
 perform pg_advisory_xact_lock(hashtext((new.fecha_solicitada at time zone 'America/Bogota')::date::text));
 select exists(select 1 from public.visitas v where v.id_visita<>coalesce(new.id_visita,-1) and v.estado not in ('cancelada','realizada') and (v.fecha_solicitada-make_interval(mins=>greatest(coalesce(v.minutos_desplazamiento,30),0)))<v_fin_bloque and (v.fecha_solicitada+make_interval(mins=>greatest(coalesce(v.minutos_visita,30),1)+greatest(coalesce(v.minutos_desplazamiento,30),0)))>v_inicio_bloque) into v_conflicto;
 if not v_conflicto then select exists(select 1 from public.agenda a where a.id_visita is null and not a.completado and a.inicio<v_fin_bloque and coalesce(a.fin,a.inicio+interval '30 minutes')>v_inicio_bloque) into v_conflicto; end if;
 if v_conflicto then raise exception 'Ese horario ya está ocupado o no deja tiempo suficiente para los desplazamientos. Selecciona otro horario.'; end if;
 return new;
end; $$;
drop trigger if exists visitas_validar_horario_y_cruce on public.visitas;
create trigger visitas_validar_horario_y_cruce before insert or update of fecha_solicitada,minutos_desplazamiento,minutos_visita,estado on public.visitas for each row execute function private.validar_horario_y_cruce_visita();