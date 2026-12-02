begin;

do $$
declare
  definition text;
begin
  select pg_get_constraintdef(oid) into strict definition
  from pg_constraint
  where conrelid = 'public.team_foster_activity'::regclass
    and conname = 'team_foster_activity_action_check';
  if position('help_opened' in definition) > 0 then return; end if;
  execute 'alter table public.team_foster_activity drop constraint team_foster_activity_action_check';
  execute 'alter table public.team_foster_activity add constraint team_foster_activity_action_check ' ||
    'check (action in (''help_opened'', ''signature_revealed'', ''help_whatsapp_opened'', ''widget_guide_opened'', ''setup_guide_opened'') or ' ||
    substring(definition from length('CHECK ') + 1) || ')';
end;
$$;

commit;
