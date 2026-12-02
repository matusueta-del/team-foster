begin;

alter table public.team_foster_activity drop constraint team_foster_activity_action_check;
alter table public.team_foster_activity
  add constraint team_foster_activity_action_check check (action in (
    'signed_in','signed_out','account_activated','password_changed','installed',
    'face_lock_on','face_lock_off','push_on','push_off','light_theme','dark_theme',
    'push_preferences','plan_view','workout_saved','progress_reset','payment_reported',
    'payment_managed','profile_updated','avatar_updated','athlete_invited','athlete_created',
    'athlete_updated','plan_details_updated','plan_draft_saved','plan_published','plan_removed',
    'opened_home','opened_plan','opened_progress','opened_dues','opened_profile',
    'opened_athletes','opened_admin_plans','opened_admin_dues','opened_admin_home',
    'widget_exported','push_accepted','push_opened'
  ));

create or replace function public.record_team_foster_activity(activity_action text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if activity_action = 'push_accepted' then raise exception 'Service-generated event' using errcode = '42501'; end if;
  if not exists (select 1 from public.profiles p where p.id = auth.uid() and p.active) then
    raise exception 'Active account required' using errcode = '42501';
  end if;
  if clock_timestamp() < timestamptz '2026-12-02 18:00:00-03' then return; end if;
  insert into public.team_foster_activity(actor_id, action)
  values (auth.uid(), activity_action) on conflict do nothing;
end;
$$;

create or replace function public.log_team_foster_push_delivery()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if old.delivered_at is null and new.delivered_at is not null then
    insert into public.team_foster_activity(actor_id, action, occurred_at)
      select d.user_id, 'push_accepted', new.delivered_at
      from public.team_foster_push_devices d where d.endpoint = new.endpoint;
  end if;
  return new;
end;
$$;

revoke all on function public.log_team_foster_push_delivery() from public, anon, authenticated;
drop trigger if exists log_team_foster_push_delivery on public.team_foster_push_deliveries;
create trigger log_team_foster_push_delivery after update of delivered_at on public.team_foster_push_deliveries
  for each row execute function public.log_team_foster_push_delivery();

commit;
