begin;

-- Profile changes already synchronize published blocks whose end date has
-- not passed. Include the beginning of those blocks when assigning them.
do $$
declare
  definition text := pg_get_functiondef('public.sync_group_workouts(uuid, uuid)'::regprocedure);
  day_filter text := $filter$and (only_athlete is null or plan.starts_on + x.day_index >= (now() at time zone 'America/Argentina/Buenos_Aires')::date)$filter$;
begin
  if strpos(definition, day_filter) = 0 then
    raise exception 'No se encontró el recorte de días al asignar el plan';
  end if;
  execute replace(definition, day_filter, '');
end;
$$;

-- Fill the missing days for athletes who already joined an active block.
-- Existing workouts and completions keep their original IDs and contents.
insert into public.athlete_workouts (group_plan_id, athlete_id, workout_date, title, description, is_rest, planned_km)
select plan.id, p.id, plan.starts_on + x.day_index, x.title, x.description, x.is_rest, x.planned_km
from public.profiles p
join public.group_training_plans plan on plan.group_number = p.group_number
cross join lateral jsonb_to_recordset(plan.published_days) as x(
  day_index integer, title text, description text, is_rest boolean, planned_km numeric
)
where p.active and plan.published_at is not null
  and (now() at time zone 'America/Argentina/Buenos_Aires')::date
    between plan.starts_on and plan.starts_on + plan.published_duration - 1
  and plan.starts_on + x.day_index < (now() at time zone 'America/Argentina/Buenos_Aires')::date
on conflict (group_plan_id, athlete_id, workout_date) do nothing;

-- Prefer today's block, then the next assigned block, then previous
-- published values as a fallback. Ignore empty pace overrides.
create or replace function public.my_published_plan_paces()
returns jsonb language sql stable security definer set search_path = ''
as $$
  with calendar as (
    select (now() at time zone 'America/Argentina/Buenos_Aires')::date as today
  )
  select jsonb_object_agg(recent.key, recent.value)
  from (
    select distinct on (pace.key) pace.key, pace.value
    from public.profiles p
    join public.group_training_plans plan on plan.group_number = p.group_number
    cross join calendar c
    cross join lateral jsonb_each_text(
      jsonb_strip_nulls(coalesce(plan.published_paces, '{}'::jsonb)) ||
      jsonb_strip_nulls(coalesce(plan.published_athlete_paces -> p.id::text, '{}'::jsonb))
    ) pace
    where p.id = auth.uid() and p.active and plan.published_at is not null
      and plan.starts_on <= c.today + 14
      and pace.key in ('ccs', 'ccm', 'ccr') and btrim(pace.value) <> ''
    order by pace.key,
      case when c.today between plan.starts_on and plan.starts_on + plan.published_duration - 1 then 0
           when plan.starts_on > c.today then 1 else 2 end,
      case when plan.starts_on > c.today then plan.starts_on end,
      plan.starts_on desc
  ) recent;
$$;

-- Reuse the original new-plan event for recent accounts that subscribed
-- after publication. The existing delivery key still deduplicates retries.
do $$
declare
  definition text := pg_get_functiondef('public.claim_team_foster_push()'::regprocedure);
  event_filter text := $filter$where e.created_at > now() - interval '2 days'$filter$;
  subscription_filter text := $filter$d.subscribed_at = '-infinity'::timestamptz or$filter$;
  catchup text := $filter$(
    e.kind = 'newPlan' and exists (
      select 1
      from public.team_foster_plan_events pe
      join public.group_training_plans plan on plan.id = pe.plan_id
      join auth.users account on account.id = d.user_id
      where 'plan:' || pe.id = e.event_key
        and d.subscribed_at >= account.created_at
        and d.subscribed_at < account.created_at + interval '14 days'
        and pe.created_at <= account.created_at
        and (now() at time zone 'America/Argentina/Buenos_Aires')::date
          between plan.starts_on and plan.starts_on + plan.published_duration - 1
    )
  )$filter$;
begin
  if strpos(definition, event_filter) = 0 or strpos(definition, subscription_filter) = 0 then
    raise exception 'No se encontró el filtro de publicación o suscripción de avisos';
  end if;
  definition := replace(definition, event_filter, event_filter || $filter$
    or (e.kind = 'newPlan' and (now() at time zone 'America/Argentina/Buenos_Aires')::date
      between g.starts_on and g.starts_on + g.published_duration - 1)$filter$);
  definition := replace(definition, subscription_filter, subscription_filter || ' ' || catchup || ' or');
  -- An older event is eligible exclusively under the onboarding exception.
  definition := replace(definition,
    $filter$where coalesce(u.raw_app_meta_data$filter$,
    'where (e.kind <> ''newPlan'' or ' || catchup || $filter$
      or exists (select 1 from public.team_foster_plan_events pe
        where 'plan:' || pe.id = e.event_key and pe.created_at > now() - interval '2 days'))
    and coalesce(u.raw_app_meta_data$filter$);
  if strpos(definition, 'where (e.kind') = 0 then
    raise exception 'No se encontró el filtro de destinatarios de avisos';
  end if;
  execute definition;
end;
$$;

commit;
