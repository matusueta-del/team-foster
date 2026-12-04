begin;

create function public.can_read_team_foster_preview_avatar(object_name text)
returns boolean language sql stable security definer set search_path = ''
as $$
  select public.is_team_foster_admin() is true
    and exists (
      select 1 from auth.users account
      where account.id = auth.uid()
        and account.raw_app_meta_data -> 'team_foster_developer' = 'true'::jsonb
        and coalesce(account.raw_app_meta_data ->> 'must_change_password', 'false') <> 'true'
    )
    and exists (
      select 1 from public.profiles athlete
      join auth.users account on account.id = athlete.id
      where athlete.active
        and athlete.id::text || '/avatar' = object_name
        and coalesce(account.raw_app_meta_data ->> 'must_change_password', 'false') <> 'true'
    );
$$;

revoke all on function public.can_read_team_foster_preview_avatar(text) from public, anon, authenticated;
grant execute on function public.can_read_team_foster_preview_avatar(text) to authenticated;

create policy "Read active avatar in developer preview"
on storage.objects for select to authenticated
using (
  bucket_id = 'athlete-avatars'
  and public.can_read_team_foster_preview_avatar(name)
);

commit;
