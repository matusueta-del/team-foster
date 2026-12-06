begin;
alter table public.team_foster_races add column cover_title text not null default '' check (char_length(cover_title) <= 100);
create or replace function public.publish_team_foster_race_suggestion(suggestion_id bigint, race_data jsonb)
returns bigint language plpgsql security definer set search_path = ''
as $$
declare saved_race bigint;
begin
  if public.is_team_foster_admin() is distinct from true then
    raise exception 'Administrator required' using errcode = '42501';
  end if;
  select s.race_id into saved_race from public.team_foster_race_suggestions s where s.id = suggestion_id for update;
  if not found then raise exception 'Suggestion unavailable' using errcode = '22023'; end if;
  if saved_race is not null then return saved_race; end if;
  insert into public.team_foster_races (name, cover_title, race_month, race_date, distance, city, website, logo, photo)
  values (race_data ->> 'name', coalesce(race_data ->> 'cover_title', ''), (race_data ->> 'race_month')::date, (race_data ->> 'race_date')::date,
    race_data ->> 'distance', race_data ->> 'city', race_data ->> 'website', race_data ->> 'logo', race_data ->> 'photo') returning id into saved_race;
  update public.team_foster_race_suggestions set race_id = saved_race where id = suggestion_id;
  return saved_race;
end;
$$;
commit;
