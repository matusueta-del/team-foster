begin;

do $$
declare
  definition text := pg_get_functiondef('public.claim_team_foster_push()'::regprocedure);
  account_join text := 'join auth.users account on account.id = d.user_id';
begin
  if strpos(definition, account_join) = 0 then
    raise exception 'No se encontró el filtro de altas nuevas';
  end if;
  execute replace(definition, account_join, account_join || $filter$
      join public.profiles onboarding_athlete on onboarding_athlete.id = account.id
        and onboarding_athlete.role = 'athlete'$filter$);
end;
$$;

commit;
