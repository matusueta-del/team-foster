begin;

alter table public.team_foster_races
  drop constraint team_foster_races_name_check,
  add constraint team_foster_races_name_or_cover_check
    check (char_length(trim(name)) <= 100 and (trim(name) <> '' or photo is not null));

commit;
