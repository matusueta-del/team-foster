begin;

do $migration$
declare
  definition text := pg_get_functiondef('public.claim_team_foster_push()'::regprocedure);
  events_marker text := '), pending as (';
  delivery_marker text := $marker$when 'dailyWorkout' then$marker$;
begin
  if strpos(definition, $marker$'birthday:'$marker$) > 0 then return; end if;
  if strpos(definition, events_marker) = 0 or strpos(definition, delivery_marker) = 0 then
    raise exception 'No se encontró la cola de notificaciones esperada';
  end if;
  definition := replace(definition, events_marker, $events$
    union all
    select p.id, 'birthday:' || c.local_time::date, 'birthday',
      '¡Feliz cumpleaños, ' || coalesce(nullif(split_part(trim(p.full_name), ' ', 1), ''), 'atleta') || '!',
      'Que tengas un gran día. ¡Te saluda todo Team Foster!', 0
    from public.profiles p cross join current_local c
    where p.active and p.birth_date <= c.local_time::date
      and extract(month from p.birth_date) = extract(month from c.local_time)
      and extract(day from p.birth_date) = extract(day from c.local_time)
      and c.local_time::time >= time '08:00'
  ), pending as ($events$);
  definition := replace(definition, delivery_marker, $delivery$
      when 'birthday' then (split_part(e.event_key, ':', 2)::date + time '08:00') at time zone 'America/Argentina/Buenos_Aires'
      when 'dailyWorkout' then$delivery$);
  execute definition;
end;
$migration$;

commit;
