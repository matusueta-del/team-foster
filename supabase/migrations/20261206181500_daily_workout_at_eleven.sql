begin;

do $migration$
declare
  definition text := pg_get_functiondef('public.claim_team_foster_push()'::regprocedure);
  trigger_new text := $marker$c.local_time::time >= time '11:00' and not w.is_rest$marker$;
  device_old text := $marker$when 'dailyWorkout' then (split_part(e.event_key, ':', 2)::date + time '08:00')$marker$;
  device_new text := $marker$when 'dailyWorkout' then (split_part(e.event_key, ':', 2)::date + time '11:00')$marker$;
  time_check text := $pattern$c\.local_time::time\s*>=\s*time '08:00'\s+and not w\.is_rest$pattern$;
begin
  if strpos(definition, device_new) > 0
    and definition ~ $pattern$c\.local_time::time\s*>=\s*time '11:00'\s+and not w\.is_rest$pattern$
  then return; end if;
  if definition !~ time_check or strpos(definition, device_old) = 0 then
    raise exception 'No se encontró el horario actual del recordatorio diario';
  end if;
  definition := regexp_replace(definition, time_check, trigger_new);
  definition := replace(definition, device_old, device_new);
  execute definition;
end;
$migration$;

commit;
