create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net;

do $$
begin
  if not exists (select 1 from vault.secrets where name = 'violet_drive_cleanup_token') then
    perform vault.create_secret(
      encode(extensions.gen_random_bytes(32), 'hex'),
      'violet_drive_cleanup_token',
      'Random token used only by the scheduled Violet Drive cleanup task',
      null
    );
  end if;
  if not exists (select 1 from vault.secrets where name = 'violet_drive_project_url') then
    perform vault.create_secret('https://zbfubfxlmjjbdfgxlskn.supabase.co', 'violet_drive_project_url', 'Violet Drive project URL for scheduled cleanup', null);
  end if;
  if not exists (select 1 from vault.secrets where name = 'violet_drive_publishable_key') then
    perform vault.create_secret('sb_publishable_kd0R-P1JlqVLmAg3JlRoiw_zILpoB7q', 'violet_drive_publishable_key', 'Publishable key for scheduled cleanup requests', null);
  end if;
end;
$$;

select cron.schedule(
  'violet-drive-expire-public-files',
  '*/15 * * * *',
  $job$
    select net.http_post(
      url := (select decrypted_secret from vault.decrypted_secrets where name = 'violet_drive_project_url') || '/functions/v1/expire-public-files',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'apikey', (select decrypted_secret from vault.decrypted_secrets where name = 'violet_drive_publishable_key'),
        'x-violet-cleanup-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'violet_drive_cleanup_token')
      ),
      body := '{}'::jsonb,
      timeout_milliseconds := 10000
    );
  $job$
);
