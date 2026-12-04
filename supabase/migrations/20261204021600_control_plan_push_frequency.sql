begin;

do $$
declare
  definition text := pg_get_functiondef('public.claim_team_foster_push()'::regprocedure);
  event_marker text := $marker$where e.created_at > now() - interval '2 days'$marker$;
  device_marker text := $marker$d.subscribed_at = '-infinity'::timestamptz or$marker$;
  pending_marker text := $marker$where (e.kind <> 'newPlan' or$marker$;
  position_start integer;
  position_end integer;
begin
  if strpos(definition, pending_marker) = 0
    and strpos(definition, 'and e.created_at <= now() - interval ''10 minutes''') > 0 then
    return;
  end if;

  -- Only publish recent notices for a plan that has not ended. A quiet
  -- period combines successive edits of a plan into one change notice.
  position_start := strpos(definition, event_marker);
  position_end := strpos(substr(definition, position_start), E'\n  union all');
  if position_start = 0 or position_end = 0 then
    raise exception 'No se encontró el conjunto de avisos de planes';
  end if;
  definition := overlay(definition placing $events$where e.created_at > now() - interval '2 days'
    and g.published_at is not null
    and g.starts_on + g.published_duration - 1 >= (now() at time zone 'America/Argentina/Buenos_Aires')::date
    and (
      e.kind = 'newPlan'
      or (
        e.kind = 'planChanges'
        and e.created_at <= now() - interval '10 minutes'
        and not exists (
          select 1 from public.team_foster_plan_events newer
          where newer.plan_id = e.plan_id and (newer.created_at, newer.id) > (e.created_at, e.id)
        )
        and not exists (
          select 1 from public.team_foster_plan_events publication
          where publication.plan_id = e.plan_id and publication.kind = 'newPlan'
            and publication.created_at between e.created_at - interval '10 minutes' and e.created_at
        )
      )
    )$events$ from position_start for position_end - 1);

  -- Restore original device eligibility and remove onboarding replay.
  position_start := strpos(definition, device_marker);
  position_end := strpos(substr(definition, position_start), 'case e.kind');
  if position_start = 0 or position_end = 0 then
    raise exception 'No se encontró el filtro de suscripciones';
  end if;
  definition := overlay(definition placing device_marker || E'\n    ' from position_start for position_end - 1);

  position_start := strpos(definition, pending_marker);
  position_end := strpos(substr(definition, position_start), 'and coalesce(u.raw_app_meta_data');
  if position_start = 0 or position_end = 0 then
    raise exception 'No se encontró la excepción de avisos retroactivos';
  end if;
  definition := overlay(definition placing 'where ' from position_start for position_end - 1 + length('and '));
  execute definition;
end;
$$;

commit;
