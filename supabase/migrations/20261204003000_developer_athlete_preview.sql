begin;

create function public.team_foster_plan_paces_for(account_id uuid)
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
    where p.id = account_id and p.active and plan.published_at is not null
      and plan.starts_on <= c.today + 14
      and pace.key in ('ccs', 'ccm', 'ccr') and btrim(pace.value) <> ''
    order by pace.key,
      case when c.today between plan.starts_on and plan.starts_on + plan.published_duration - 1 then 0
           when plan.starts_on > c.today then 1 else 2 end,
      case when plan.starts_on > c.today then plan.starts_on end,
      plan.starts_on desc
  ) recent;
$$;

create or replace function public.my_published_plan_paces()
returns jsonb language sql stable security definer set search_path = ''
as $$
  select public.team_foster_plan_paces_for(auth.uid());
$$;

create function public.require_team_foster_developer()
returns void language plpgsql stable security definer set search_path = ''
as $$
begin
  if public.is_team_foster_admin() is not true or not exists (
    select 1 from auth.users u where u.id = auth.uid()
      and u.raw_app_meta_data -> 'team_foster_developer' = 'true'::jsonb
      and coalesce(u.raw_app_meta_data ->> 'must_change_password', 'false') <> 'true'
  ) then
    raise exception 'Developer required' using errcode = '42501';
  end if;
end;
$$;

create function public.developer_team_foster_athletes()
returns table (id uuid, full_name text, group_number integer)
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform public.require_team_foster_developer();
  return query select p.id, p.full_name::text, p.group_number
    from public.profiles p join auth.users u on u.id = p.id
    where p.active and coalesce(u.raw_app_meta_data ->> 'must_change_password', 'false') <> 'true'
    order by p.full_name, p.id;
end;
$$;

create function public.developer_team_foster_athlete(target_athlete uuid, start_day date, end_day date)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare
  athlete jsonb;
  workouts jsonb;
  dues jsonb;
  paces jsonb;
begin
  perform public.require_team_foster_developer();
  if start_day is null or end_day is null or end_day - start_day not between 0 and 366 then
    raise exception 'Invalid workout range' using errcode = '22023';
  end if;

  select jsonb_build_object(
    'id', p.id, 'full_name', p.full_name, 'group_number', p.group_number,
    'birth_date', p.birth_date, 'plan_alias', p.plan_alias, 'active', p.active, 'role', p.role,
    'accountCreatedAt', u.created_at,
    'accountEmail', case when u.raw_app_meta_data ->> 'team_foster_username' is null then u.email end,
    'planView', u.raw_user_meta_data -> 'team_foster_plan_view',
    'theme', u.raw_user_meta_data -> 'team_foster_theme',
    'notificationPreferences', u.raw_user_meta_data -> 'team_foster_notifications',
    'dues_exempt', p.dues_exempt
  ) into athlete
  from public.profiles p join auth.users u on u.id = p.id
  where p.id = target_athlete and p.active
    and coalesce(u.raw_app_meta_data ->> 'must_change_password', 'false') <> 'true';

  if athlete is null then
    raise exception 'Athlete unavailable' using errcode = '22023';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', w.id, 'group_plan_id', w.group_plan_id, 'workout_date', w.workout_date,
    'title', w.title, 'description', w.description, 'is_rest', w.is_rest, 'planned_km', w.planned_km,
    'workout_completions', case when c.workout_id is not null then jsonb_build_object('actual_km', c.actual_km) end
  ) order by w.workout_date, w.id), '[]'::jsonb) into workouts
  from public.athlete_workouts w
  left join public.workout_completions c on c.workout_id = w.id
  where w.athlete_id = target_athlete and w.workout_date between start_day and end_day;

  select jsonb_build_object('period', p.period, 'paid', p.paid, 'reported_at', p.reported_at)
  into dues from public.payments p
  where p.athlete_id = target_athlete
    and p.period = date_trunc('month', now() at time zone 'America/Argentina/Buenos_Aires')::date;

  select jsonb_build_object('ccs', p.ccs, 'ccm', p.ccm, 'ccr', p.ccr) into paces
  from public.paces p where p.athlete_id = target_athlete;

  return jsonb_build_object('profile', athlete, 'workouts', workouts, 'dues', dues,
    'paces', coalesce(paces, '{}'::jsonb) ||
      coalesce(public.team_foster_plan_paces_for(target_athlete), '{}'::jsonb));
end;
$$;

revoke all on function public.team_foster_plan_paces_for(uuid), public.require_team_foster_developer(),
  public.developer_team_foster_athletes(), public.developer_team_foster_athlete(uuid, date, date)
  from public, anon, authenticated;
grant execute on function public.developer_team_foster_athletes(),
  public.developer_team_foster_athlete(uuid, date, date) to authenticated;

commit;
