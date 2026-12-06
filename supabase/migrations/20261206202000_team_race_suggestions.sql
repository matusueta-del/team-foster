begin;
create table public.team_foster_race_suggestions (
  id bigint generated always as identity primary key,
  athlete_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 100),
  proposed_date date,
  city text not null default '' check (char_length(city) <= 80),
  website text check (char_length(website) <= 500 and website ~* '^https://[^[:space:]]+$'),
  created_at timestamptz not null default now(),
  race_id bigint references public.team_foster_races(id)
);
alter table public.team_foster_race_suggestions enable row level security;
revoke all on public.team_foster_race_suggestions from public, anon, authenticated;
grant select on public.team_foster_race_suggestions to authenticated;
grant insert (name, proposed_date, city, website) on public.team_foster_race_suggestions to authenticated;
create policy "Active Foster accounts can suggest a race"
on public.team_foster_race_suggestions for insert to authenticated
with check (athlete_id = (select auth.uid())
  and exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.active is true)
  and coalesce((select auth.jwt()) -> 'app_metadata' ->> 'must_change_password', 'false') <> 'true');
create policy "Foster admins can read race suggestions"
on public.team_foster_race_suggestions for select to authenticated
using (exists (select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.active is true and p.role = 'admin')
  and coalesce((select auth.jwt()) -> 'app_metadata' ->> 'must_change_password', 'false') <> 'true');
create function public.publish_team_foster_race_suggestion(suggestion_id bigint, race_data jsonb)
returns bigint language plpgsql security definer set search_path = ''
as $$
declare
  saved_race bigint;
begin
  if public.is_team_foster_admin() is distinct from true then
    raise exception 'Administrator required' using errcode = '42501';
  end if;
  select s.race_id into saved_race
  from public.team_foster_race_suggestions s
  where s.id = suggestion_id
  for update;
  if not found then raise exception 'Suggestion unavailable' using errcode = '22023'; end if;
  if saved_race is not null then return saved_race; end if;
  insert into public.team_foster_races (name, race_month, race_date, distance, city, website, logo, photo)
  values (race_data ->> 'name', (race_data ->> 'race_month')::date, (race_data ->> 'race_date')::date,
    race_data ->> 'distance', race_data ->> 'city', race_data ->> 'website', race_data ->> 'logo', race_data ->> 'photo')
  returning id into saved_race;
  update public.team_foster_race_suggestions set race_id = saved_race where id = suggestion_id;
  return saved_race;
end;
$$;
revoke all on function public.publish_team_foster_race_suggestion(bigint, jsonb) from public, anon;
grant execute on function public.publish_team_foster_race_suggestion(bigint, jsonb) to authenticated;
commit;
