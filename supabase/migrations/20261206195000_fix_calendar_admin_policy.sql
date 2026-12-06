begin;

alter policy "Foster admins create races" on public.team_foster_races
with check (exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.active is true and p.role = 'admin')
  and coalesce((select auth.jwt()) -> 'app_metadata' ->> 'must_change_password', 'false') <> 'true');

alter policy "Foster admins edit races" on public.team_foster_races
using (exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.active is true and p.role = 'admin')
  and coalesce((select auth.jwt()) -> 'app_metadata' ->> 'must_change_password', 'false') <> 'true')
with check (exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.active is true and p.role = 'admin')
  and coalesce((select auth.jwt()) -> 'app_metadata' ->> 'must_change_password', 'false') <> 'true');

commit;
