# Vercel + Supabase setup

The app uses the local JSON file and `public/uploads` during local development. On Vercel, it uses Supabase for the shared database state and receipt images.

## Configure Supabase

1. Open the Supabase project SQL Editor and run [`supabase/setup.sql`](https://github.com/omtechnologyco/kc_city_2026/blob/main/supabase/setup.sql).
2. In Vercel Project Settings → Environment Variables, set these for Production:
   - `SUPABASE_URL`: the project URL, such as `https://your-project.supabase.co`
   - `SUPABASE_SERVICE_ROLE_KEY`: the Supabase secret key (`sb_secret_...`)
3. Redeploy the Vercel project.

The service key is only read by the server. Never expose it in frontend JavaScript or commit it to the repository.

## Initial data

On the first API request, if `public.app_state` has no row yet, the server copies `data/database.json` into Supabase. Later API changes are saved to the same row. The setup function uses a version check so simultaneous writes cannot silently overwrite newer data; one conflicting request receives HTTP 409 and can be retried.

Receipt uploads are stored in the public `receipts` Storage bucket and the app saves their public URLs. This makes receipt images viewable by the existing frontend.

## Local development

Without both Supabase environment variables, `npm start` continues using `data/database.json` and `public/uploads` locally.
