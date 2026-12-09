create table public.drive_files (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 255),
  object_path text not null unique,
  mime_type text not null default 'application/octet-stream',
  size_bytes bigint not null check (size_bytes > 0 and size_bytes <= 52428800),
  is_public boolean not null default false,
  created_at timestamptz not null default now(),
  expires_at timestamptz,
  constraint drive_files_expiry_matches_visibility check (
    (is_public and expires_at is not null) or (not is_public and expires_at is null)
  )
);

create index drive_files_owner_created_idx on public.drive_files (owner_id, created_at desc);
create index drive_files_public_expiry_idx on public.drive_files (expires_at) where is_public;

alter table public.drive_files enable row level security;
revoke all on public.drive_files from anon, authenticated;
grant select, insert, update, delete on public.drive_files to authenticated;

create policy "Owners read their files"
  on public.drive_files for select to authenticated
  using (owner_id = (select auth.uid()));
create policy "Owners add their files"
  on public.drive_files for insert to authenticated
  with check (owner_id = (select auth.uid()));
create policy "Owners update their files"
  on public.drive_files for update to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));
create policy "Owners delete their files"
  on public.drive_files for delete to authenticated
  using (owner_id = (select auth.uid()));

create or replace function public.manage_drive_file_expiry()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.created_at := now();
    if new.is_public then
      new.expires_at := new.created_at + interval '30 days';
    else
      new.expires_at := null;
    end if;
    return new;
  end if;

  if new.owner_id is distinct from old.owner_id
     or new.object_path is distinct from old.object_path
     or new.created_at is distinct from old.created_at then
    raise exception 'Owner, object path, and creation time cannot be changed';
  end if;
  if old.is_public and old.expires_at <= now() then
    raise exception 'Expired public files cannot be changed';
  end if;
  if new.is_public is distinct from old.is_public then
    if new.is_public then
      new.expires_at := now() + interval '30 days';
    else
      new.expires_at := null;
    end if;
  else
    new.expires_at := old.expires_at;
  end if;
  return new;
end;
$$;

create trigger drive_file_expiry_before_write
before insert or update on public.drive_files
for each row execute function public.manage_drive_file_expiry();


create or replace function public.enforce_drive_storage_quota()
returns trigger language plpgsql security invoker set search_path = ''
as $function$
declare v_used_bytes bigint;
begin
  if new.owner_id is distinct from (select auth.uid()) then
    raise exception 'File owner does not match the signed-in account';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(new.owner_id::text, 0));
  select coalesce(sum(existing.size_bytes), 0)::bigint into v_used_bytes
  from public.drive_files as existing where existing.owner_id = new.owner_id;
  if v_used_bytes + new.size_bytes > 209715200 then
    raise exception using errcode = 'check_violation', message = 'A conta atingiu o limite de 200 MB do Violet Drive.';
  end if;
  return new;
end;
$function$;

create trigger drive_file_quota_before_insert
before insert on public.drive_files
for each row execute function public.enforce_drive_storage_quota();



create or replace function public.verify_violet_drive_cleanup(p_token text)
returns boolean
language sql
security definer
set search_path = ''
as $$
  select p_token is not null
    and p_token = (
      select decrypted_secret
      from vault.decrypted_secrets
      where name = 'violet_drive_cleanup_token'
      limit 1
    );
$$;
revoke all on function public.verify_violet_drive_cleanup(text) from public;
revoke all on function public.verify_violet_drive_cleanup(text) from anon, authenticated;
grant execute on function public.verify_violet_drive_cleanup(text) to service_role;

insert into storage.buckets (id, name, public, file_size_limit)
values ('drive-files', 'drive-files', false, 52428800)
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit;

create policy "Users read their own drive objects"
  on storage.objects for select to authenticated
  using (bucket_id = 'drive-files' and (storage.foldername(name))[1] = (select auth.uid()::text));
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
grant usage on schema private to authenticated;

create or replace function private.violet_drive_can_upload(p_user_id uuid, p_new_size bigint)
returns boolean language sql stable security definer set search_path = ''
as $function$
  select p_user_id is not null
    and p_user_id = (select auth.uid())
    and p_new_size is not null
    and p_new_size >= 0
    and p_new_size <= 52428800
    and coalesce((
      select sum(coalesce((stored.metadata ->> 'size')::bigint, 0))
      from storage.objects as stored
      where stored.bucket_id = 'drive-files'
        and (storage.foldername(stored.name))[1] = p_user_id::text
    ), 0) + p_new_size <= 209715200;
$function$;
revoke all on function private.violet_drive_can_upload(uuid, bigint) from public, anon;
grant execute on function private.violet_drive_can_upload(uuid, bigint) to authenticated;

create policy "Users upload their own drive objects"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'drive-files'
    and (storage.foldername(name))[1] = (select auth.uid()::text)
    and private.violet_drive_can_upload((select auth.uid()), coalesce((metadata ->> 'size')::bigint, 0))
  );
create policy "Users update their own drive objects"
  on storage.objects for update to authenticated
  using (bucket_id = 'drive-files' and (storage.foldername(name))[1] = (select auth.uid()::text))
  with check (bucket_id = 'drive-files' and (storage.foldername(name))[1] = (select auth.uid()::text));
create policy "Users delete their own drive objects"
  on storage.objects for delete to authenticated
  using (bucket_id = 'drive-files' and (storage.foldername(name))[1] = (select auth.uid()::text));
