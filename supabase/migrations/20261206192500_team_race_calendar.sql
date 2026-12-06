begin;

create table public.team_foster_races (
  id bigint generated always as identity primary key,
  name text not null check (char_length(trim(name)) between 1 and 100),
  race_month date not null check (extract(day from race_month) = 1),
  race_date date check (date_trunc('month', race_date)::date = race_month),
  distance text not null default '' check (char_length(distance) <= 80),
  city text not null check (char_length(trim(city)) between 1 and 80),
  website text check (char_length(website) <= 500 and website ~* '^https://[^[:space:]]+$'),
  logo text check (char_length(logo) <= 300000 and logo ~ '^(/calendar-[a-z0-9-]+\.(png|jpg)|data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2})$'),
  photo text check (char_length(photo) <= 500000 and photo ~ '^(/calendar-[a-z0-9-]+\.(png|jpg)|data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2})$')
);

alter table public.team_foster_races enable row level security;
revoke all on public.team_foster_races from public, anon, authenticated;
grant select, insert, update on public.team_foster_races to authenticated;
create policy "Active Foster accounts read races"
on public.team_foster_races for select to authenticated
using (exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.active)
  and coalesce((select auth.jwt()) -> 'app_metadata' ->> 'must_change_password', 'false') <> 'true');
create policy "Foster admins create races"
on public.team_foster_races for insert to authenticated
with check ((select public.is_team_foster_admin()) is true
  and coalesce((select auth.jwt()) -> 'app_metadata' ->> 'must_change_password', 'false') <> 'true');
create policy "Foster admins edit races"
on public.team_foster_races for update to authenticated
using ((select public.is_team_foster_admin()) is true
  and coalesce((select auth.jwt()) -> 'app_metadata' ->> 'must_change_password', 'false') <> 'true')
with check ((select public.is_team_foster_admin()) is true
  and coalesce((select auth.jwt()) -> 'app_metadata' ->> 'must_change_password', 'false') <> 'true');

insert into public.team_foster_races (name, race_month, race_date, distance, city, website, logo, photo) values
('Run Altas Cumbres', '2027-03-01', '2027-03-20', '10K · 21K · 45K · 60K', 'Villa Cura Brochero, Córdoba', 'https://runaltascumbres.com/', '/calendar-altas.png', '/calendar-altas.jpg'),
('Carrera Leandra Barros', '2027-03-01', null, '', 'Pergamino, Buenos Aires', 'https://maraton.leandrabarros.org.ar/', null, null),
('15K Puerto Norte', '2027-04-01', null, '15 km', 'Rosario, Santa Fe', 'https://www.ecorace.com.ar/es/', null, null),
('Media Maratón Ciudad de Rosario', '2027-05-01', null, '21K · 8K', 'Rosario, Santa Fe', 'https://21krosario.com.ar/', null, null),
('Maratón Internacional de la Bandera', '2027-06-01', '2027-06-27', '42K · 10K', 'Rosario, Santa Fe', 'https://42krosario.com.ar/', null, null),
('Media Maratón de Buenos Aires', '2027-08-01', '2027-08-22', '21,1 km', 'Buenos Aires', 'https://www.maratondebuenosaires.com/medio-maraton-de-buenos-aires-21k.html', '/calendar-21k.png', '/calendar-21k.jpg'),
('Maratón de Buenos Aires', '2027-09-01', '2027-09-19', '42,195 km', 'Buenos Aires', 'https://www.maratondebuenosaires.com/?lang=es_es', '/calendar-42k.png', '/calendar-42k.jpg');

commit;
