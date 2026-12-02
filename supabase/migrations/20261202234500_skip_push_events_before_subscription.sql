begin;

alter table public.team_foster_push_devices
  add column if not exists subscribed_at timestamptz;
update public.team_foster_push_devices
  set subscribed_at = '-infinity'::timestamptz where subscribed_at is null;
alter table public.team_foster_push_devices
  alter column subscribed_at set default statement_timestamp(),
  alter column subscribed_at set not null;

-- Keep delivery history for devices already registered. New subscriptions
-- start at the time they were enabled, even if iOS assigns a new endpoint.
do $$
declare
  definition text := pg_get_functiondef('public.claim_team_foster_push()'::regprocedure);
  marker text := 'd.user_id\s*=\s*e.recipient';
  eligible text := $filter$d.user_id = e.recipient and (
    d.subscribed_at = '-infinity'::timestamptz or
    case e.kind
      when 'newPlan' then (select pe.created_at from public.team_foster_plan_events pe where 'plan:' || pe.id = e.event_key)
      when 'planChanges' then (select pe.created_at from public.team_foster_plan_events pe where 'plan:' || pe.id = e.event_key)
      when 'dailyWorkout' then (split_part(e.event_key, ':', 2)::date + time '08:00') at time zone 'America/Argentina/Buenos_Aires'
      when 'unpaidDues' then ((split_part(e.event_key, ':', 2) || '-01')::date + time '08:00') at time zone 'America/Argentina/Buenos_Aires'
      when 'adminPayment' then (
        select max(pay.reported_at) from public.payments pay
        where pay.athlete_id::text = split_part(e.event_key, ':', 2)
          and left(pay.period::text, 7) = split_part(e.event_key, ':', 3)
      )
    end >= d.subscribed_at
  )$filter$;
begin
  if definition like '%d.subscribed_at%' then return; end if;
  if definition !~ marker then
    raise exception 'No se encontró la selección de dispositivos de avisos';
  end if;
  definition := regexp_replace(definition, marker, eligible);
  if definition not like '%d.subscribed_at%' then raise exception 'Selección de dispositivos sin modificar'; end if;
  execute definition;
end;
$$;

commit;
