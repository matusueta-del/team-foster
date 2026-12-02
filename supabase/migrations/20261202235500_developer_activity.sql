begin;

create table if not exists public.team_foster_activity (
  id bigint generated always as identity primary key,
  actor_id uuid not null references public.profiles(id) on delete cascade,
  action text not null check (action in (
    'signed_in','signed_out','account_activated','password_changed','installed',
    'face_lock_on','face_lock_off','push_on','push_off','light_theme','dark_theme',
    'push_preferences','plan_view','workout_saved','progress_reset','payment_reported',
    'payment_managed','profile_updated','avatar_updated','athlete_invited','athlete_created',
    'athlete_updated','plan_details_updated','plan_draft_saved','plan_published','plan_removed',
    'opened_home','opened_plan','opened_progress','opened_dues','opened_profile',
    'opened_athletes','opened_admin_plans','opened_admin_dues','opened_admin_home',
    'widget_exported'
  )),
  occurred_at timestamptz not null default clock_timestamp()
);
alter table public.team_foster_activity enable row level security;
revoke all on public.team_foster_activity from public, anon, authenticated;
create unique index if not exists team_foster_activity_installed_once
  on public.team_foster_activity(actor_id) where action = 'installed';
create index if not exists team_foster_activity_recent
  on public.team_foster_activity(occurred_at desc, id desc);

create or replace function public.record_team_foster_activity(activity_action text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.profiles p where p.id = auth.uid() and p.active) then
    raise exception 'Active account required' using errcode = '42501';
  end if;
  if clock_timestamp() < timestamptz '2026-12-02 18:00:00-03' then return; end if;
  insert into public.team_foster_activity(actor_id, action)
  values (auth.uid(), activity_action) on conflict do nothing;
end;
$$;

create or replace function public.developer_team_foster_activity(before_id bigint default null)
returns table (event_id bigint, actor text, action text, occurred_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if public.is_team_foster_admin() is not true or not exists (
    select 1 from auth.users u where u.id = auth.uid()
    and u.raw_app_meta_data->'team_foster_developer' = 'true'::jsonb
  ) then raise exception 'Developer required' using errcode = '42501'; end if;
  return query
    select a.id, p.full_name::text, a.action, a.occurred_at
    from public.team_foster_activity a join public.profiles p on p.id = a.actor_id
    where a.occurred_at >= timestamptz '2026-12-02 18:00:00-03'
      and (before_id is null or a.id < before_id)
    order by a.id desc limit 75;
end;
$$;

revoke all on function public.record_team_foster_activity(text),
  public.developer_team_foster_activity(bigint) from public, anon, authenticated;
grant execute on function public.record_team_foster_activity(text),
  public.developer_team_foster_activity(bigint) to authenticated;

commit;
