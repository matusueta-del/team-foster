begin;

create table public.team_foster_dues_switch (
  singleton boolean primary key default true check (singleton),
  enabled boolean not null default false
);
alter table public.team_foster_dues_switch enable row level security;
revoke all on public.team_foster_dues_switch from public, anon, authenticated;
insert into public.team_foster_dues_switch default values;

create function public.team_foster_dues_enabled()
returns boolean language sql stable security definer set search_path = ''
as $$
  select coalesce((select enabled from public.team_foster_dues_switch where singleton), false);
$$;

create function public.developer_set_team_foster_dues(requested_enabled boolean)
returns boolean language plpgsql security definer set search_path = ''
as $$
begin
  perform public.require_team_foster_developer();
  update public.team_foster_dues_switch set enabled = requested_enabled where singleton;
  return requested_enabled;
end;
$$;

create function public.team_foster_current_dues_rate()
returns numeric language sql stable security definer set search_path = ''
as $$
  select amount from public.dues_rates
    where public.team_foster_dues_enabled()
      and effective_month <= (now() at time zone 'America/Argentina/Buenos_Aires')::date
    order by effective_month desc limit 1;
$$;

create function public.require_team_foster_dues_enabled()
returns void language plpgsql stable security definer set search_path = ''
as $$
begin
  if not public.team_foster_dues_enabled() then
    raise exception 'Dues are disabled' using errcode = '42501';
  end if;
end;
$$;

-- Use a separate entry point so older clients can still edit account details.
create function public.admin_update_athlete_with_legacy_dues(
  target_athlete uuid, athlete_name text, athlete_group integer, athlete_active boolean,
  athlete_exempt boolean, athlete_alias text, november_paid boolean, december_paid boolean
)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  entry record;
  saved_count integer;
begin
  perform public.require_team_foster_dues_enabled();
  if (now() at time zone 'America/Argentina/Buenos_Aires')::date > date '2027-01-31'
      or athlete_group is null or athlete_exempt
      or november_paid is null or december_paid is null then
    raise exception 'Historical payment editing unavailable' using errcode = '22023';
  end if;
  perform public.admin_update_athlete_profile(target_athlete, athlete_name, athlete_group,
    athlete_active, athlete_exempt, athlete_alias);

  for entry in select * from (values (date '2026-11-01', november_paid),
    (date '2026-12-01', december_paid)) as months(month_start, paid)
  loop
    update public.payments p
      set paid = entry.paid,
        confirmed_at = case when entry.paid then coalesce(p.confirmed_at, now()) end,
        confirmed_by = case when entry.paid then coalesce(p.confirmed_by, auth.uid()) end,
        reported_at = case when p.paid is true and not entry.paid then null else p.reported_at end
      where p.athlete_id = target_athlete and p.period >= entry.month_start
        and p.period < entry.month_start + interval '1 month';
    get diagnostics saved_count = row_count;
    if saved_count = 0 then
      insert into public.payments (athlete_id, period, paid, amount, confirmed_at, confirmed_by)
      values (target_athlete, entry.month_start, entry.paid, null,
        case when entry.paid then now() end, case when entry.paid then auth.uid() end);
    end if;
  end loop;
end;
$$;

create or replace function public.report_my_dues_payment(month_key text)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  account_id uuid := auth.uid();
  today date := (now() at time zone 'America/Argentina/Buenos_Aires')::date;
  payment_month date;
  first_month date;
  fee numeric;
begin
  perform public.require_team_foster_dues_enabled();
  if month_key is null or month_key !~ '^[0-9]{4}-(0[1-9]|1[0-2])$'
      or month_key <= '2026-10' or month_key > to_char(today, 'YYYY-MM') then
    raise exception 'Payment unavailable' using errcode = '22023';
  end if;
  payment_month := (month_key || '-01')::date;
  lock table public.dues_rates in share mode;

  select greatest(date '2026-11-01', (date_trunc('month', u.created_at at time zone
    'America/Argentina/Buenos_Aires') + interval '1 month')::date)
    into first_month from public.profiles p join auth.users u on u.id = p.id
    where p.id = account_id and p.active and not p.dues_exempt for update of p;
  if not found then raise exception 'Account cannot report payment' using errcode = '42501'; end if;
  if payment_month < first_month and not exists (
    select 1 from public.payments p where p.athlete_id = account_id and p.period >= payment_month
      and p.period < payment_month + interval '1 month'
  ) then raise exception 'Payment unavailable' using errcode = '22023'; end if;

  if payment_month = date_trunc('month', today)::date and payment_month >= date '2027-01-01'
    and exists (
      select 1
      from generate_series(
        least(first_month, coalesce((select date_trunc('month', min(p.period))::date
          from public.payments p where p.athlete_id = account_id and p.period >= date '2026-11-01'), first_month)),
        payment_month - interval '1 month', interval '1 month'
      ) as earlier(month_start)
      where not exists (
        select 1 from public.payments p where p.athlete_id = account_id and p.paid is true
          and p.period >= earlier.month_start and p.period < earlier.month_start + interval '1 month'
      )
    ) then raise exception 'Earlier dues must be confirmed' using errcode = 'P0001'; end if;

  update public.payments set reported_at = coalesce(reported_at, now())
    where athlete_id = account_id and period >= payment_month
      and period < payment_month + interval '1 month' and paid is not true;
  if found then return; end if;
  if exists (select 1 from public.payments where athlete_id = account_id
    and period >= payment_month and period < payment_month + interval '1 month') then
    raise exception 'Payment unavailable' using errcode = '22023';
  end if;

  select amount into fee from public.dues_rates
    where effective_month <= payment_month order by effective_month desc limit 1;
  insert into public.payments (athlete_id, period, amount, paid, reported_at)
    values (account_id, payment_month, fee, false, now());
end;
$$;

-- Keep the existing administrative checks and the notification rules.
do $$
declare
  target regprocedure;
  definition text;
  marker text := E'begin\n';
begin
  foreach target in array array['public.admin_confirm_dues_payment(uuid,text)'::regprocedure,
    'public.admin_set_dues_rate(date,numeric)'::regprocedure] loop
    definition := pg_get_functiondef(target);
    if strpos(definition, marker) = 0 then raise exception 'Dues guard missing for %', target; end if;
    execute replace(definition, marker, marker || E'  perform public.require_team_foster_dues_enabled();\n');
  end loop;
  definition := pg_get_functiondef('public.claim_team_foster_push()'::regprocedure);
  marker := 'where not p.dues_exempt and pay.paid is not true';
  if strpos(definition, marker) = 0 then raise exception 'Dues notification filters unavailable'; end if;
  execute replace(definition, marker, 'where public.team_foster_dues_enabled() and not p.dues_exempt and pay.paid is not true');
end;
$$;

insert into public.dues_rates (effective_month, amount) values (date '2027-01-01', 50000)
on conflict (effective_month) do update set amount = excluded.amount;

update public.payments p set amount = 50000
  where p.paid is not true and p.reported_at is null and p.period >= date '2027-01-01'
    and not exists (select 1 from public.dues_rates r where r.effective_month > date '2027-01-01'
      and r.effective_month <= p.period);

revoke all on function public.team_foster_dues_enabled(), public.team_foster_current_dues_rate(), public.developer_set_team_foster_dues(boolean),
  public.require_team_foster_dues_enabled(),
  public.admin_update_athlete_with_legacy_dues(uuid,text,integer,boolean,boolean,text,boolean,boolean)
  from public, anon, authenticated;
grant execute on function public.team_foster_dues_enabled(), public.team_foster_current_dues_rate(), public.developer_set_team_foster_dues(boolean),
  public.admin_update_athlete_with_legacy_dues(uuid,text,integer,boolean,boolean,text,boolean,boolean)
  to authenticated;

commit;
