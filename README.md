# Violet Drive

Violet Drive is a file library with email/password accounts, private files, and an open public gallery. New files are private unless the owner chooses to publish them. Public files stop appearing and stop downloading exactly 30 days after publication, then a scheduled job permanently deletes them from Storage within 15 minutes.

## Project

- Supabase project: `violet-drive` (`zbfubfxlmjjbdfgxlskn`)
- Region: São Paulo (`sa-east-1`)
- Site URL planned for GitHub Pages: `https://mody-player-studios.github.io/violet-drive/`
- Browser SDK: `@supabase/supabase-js` 2.120.0, pinned in `src/app.js`
- Bucket: `drive-files`, private, 50 MB maximum per file

The public gallery intentionally lists every public file and does not show the uploader's account information. Public downloads pass through an Edge Function that checks the 30-day expiration on every request. The bucket itself remains private.

## Deploy the site

Publish `index.html` and `src/app.js` from the repository's `main` branch using GitHub Pages with the root folder as its source. Then set the Supabase Auth Site URL to the Pages URL above and add that same URL to the allowed redirect URLs. Email confirmation is disabled for the shared Violet account system, so new users can sign in without verifying their address.

## Backend

The Supabase project contains:

- `public.drive_files` with owner-scoped row-level security and a database trigger that sets public expiry to exactly 30 days.
- A private Storage bucket with ownership enforced by Storage RLS.
- Edge Functions `public-gallery` and `public-file`, configured for public reads and limited to unexpired public files.
- Edge Function `expire-public-files`, which only accepts the private cleanup token.
- A `pg_cron` job that invokes cleanup every 15 minutes. The token, project URL, and publishable key used by the job are stored in Supabase Vault. The database validates the cleanup token through a function callable only by the server-side service role; no token or token-derived value is in the public code. The service-role key is never put in browser code.

The SQL definitions are captured in `supabase/schema.sql` and `supabase/setup-scheduler.sql`. Never copy a Supabase service-role key into this repository or the browser.

## Account and file behavior

- Accounts use e-mail and password. Passwords are handled by Supabase Auth.
- The Violet Player is shared by this Drive and Violet Vídeos for opening private and public photos and videos.
- Private files are visible only to their owner.
- Public files appear in the gallery for 30 days from publication.
- A 15-minute cleanup task permanently deletes expired public objects and metadata.
- Uploads are limited to 50 MB per file and 200 MB total per account.
