begin;

alter table public.workout_completions
  add column perceived_effort smallint check (perceived_effort between 1 and 5);

create table public.vacation_runs (
  athlete_id uuid not null references public.profiles(id) on delete cascade,
  run_date date not null check (run_date between date '2026-12-07' and date '2026-12-20'),
  actual_km numeric(8,2) not null check (actual_km > 0),
  perceived_effort smallint not null check (perceived_effort between 1 and 5),
  primary key (athlete_id, run_date)
);

alter table public.vacation_runs enable row level security;
revoke all on public.vacation_runs from public, anon, authenticated;
grant select on public.vacation_runs to authenticated;
create policy "Athletes read their own vacation runs"
  on public.vacation_runs for select to authenticated
  using ((select auth.uid()) = athlete_id);

create function public.save_my_workout_completion_with_effort(
  target_workout uuid, requested_km numeric, use_planned_distance boolean, effort_level smallint
) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if auth.uid() is null or effort_level is null or effort_level not between 1 and 5 then
    raise exception 'Invalid effort' using errcode = '22023';
  end if;
  perform public.save_my_workout_completion(target_workout, requested_km, use_planned_distance);
  update public.workout_completions c
  set perceived_effort = effort_level
  from public.athlete_workouts w
  where w.id = target_workout and w.athlete_id = auth.uid() and c.workout_id = w.id;
  if not found then
    raise exception 'Workout completion unavailable' using errcode = '22023';
  end if;
end;
$$;

create function public.save_my_vacation_run(run_day date, run_km numeric, effort_level smallint)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  athlete uuid := auth.uid();
begin
  if athlete is null or not exists (
    select 1 from public.profiles p where p.id = athlete and p.active
  ) or coalesce(auth.jwt() -> 'app_metadata' ->> 'must_change_password', 'false') = 'true' then
    raise exception 'Athlete unavailable' using errcode = '42501';
  end if;
  if run_day is null or run_day not between date '2026-12-07' and date '2026-12-20'
     or run_day > (now() at time zone 'America/Argentina/Buenos_Aires')::date
     or run_km is null or run_km not between 0.01 and 999999.99 or round(run_km, 2) <> run_km
     or effort_level is null or effort_level not between 1 and 5 then
    raise exception 'Invalid vacation run' using errcode = '22023';
  end if;
  if exists (select 1 from public.athlete_workouts w
    where w.athlete_id = athlete and w.workout_date = run_day and not w.is_rest) then
    raise exception 'A workout is already scheduled' using errcode = '22023';
  end if;
  insert into public.vacation_runs (athlete_id, run_date, actual_km, perceived_effort)
  values (athlete, run_day, run_km, effort_level)
  on conflict (athlete_id, run_date) do update
  set actual_km = excluded.actual_km, perceived_effort = excluded.perceived_effort;
end;
$$;

create function public.reset_my_workout_progress_with_vacation() returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform public.reset_my_workout_progress();
  delete from public.vacation_runs where athlete_id = auth.uid();
end;
$$;

revoke all on function public.save_my_workout_completion_with_effort(uuid, numeric, boolean, smallint) from public, anon;
revoke all on function public.save_my_vacation_run(date, numeric, smallint) from public, anon;
revoke all on function public.reset_my_workout_progress_with_vacation() from public, anon;
grant execute on function public.save_my_workout_completion_with_effort(uuid, numeric, boolean, smallint) to authenticated;
grant execute on function public.save_my_vacation_run(date, numeric, smallint) to authenticated;
grant execute on function public.reset_my_workout_progress_with_vacation() to authenticated;

commit;
