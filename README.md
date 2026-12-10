# NutriOS

A personal food and weight tracker with Ethiopian foods built in. The app is a Vite single-page frontend with an optional Supabase backend for accounts, cross-device sync, private meal photos, and AI helpers.

## Quick start

```bash
npm install
npm run dev
```

Build and verify:

```bash
npm run build
npm run smoke
```

`npm run smoke` builds the app, starts a local preview server, and drives Chrome through the main flows (log a meal, edit it, navigation, settings, export/import, reset). It requires Chrome at `C:/Program Files/Google/Chrome/Application/chrome.exe` (override with `CHROME_PATH`).

The original single-file app is kept untouched at `NutriOS (6).html`. `legacy/NutriOS-export.html` is the same app plus Export/Import so existing browser data can be moved into this build.

## Local mode vs cloud mode

Without environment variables the app runs exactly like the legacy app: all data stays in `localStorage` under `nutrios.v2`. Everything except AI and cross-device sync works offline.

To enable accounts and sync, create `.env.local` from `.env.example`:

```bash
VITE_SUPABASE_URL=https://your-project.supabase.co
VITE_SUPABASE_ANON_KEY=your-anon-key
```

The anon key is safe in the browser. Never put the service-role key or an Anthropic key in frontend code. Vite bakes these values in at build time, so rebuild after changing `.env.local`.

Without Supabase values, the production build intentionally tree-shakes the cloud paths; that is why the local bundle is much smaller.

## Supabase setup

1. Create a Supabase project.
2. Run `supabase/migrations/20261210090000_init.sql` in the SQL editor (or `supabase db push`).
3. Set the environment variables above.
4. Enable the Email provider in Supabase Auth. Under **Authentication → URL Configuration**, set the Site URL and add your deployed URL (and `http://localhost:5173` for development) to the redirect allow list. Magic links work immediately with Supabase's built-in sender, but it is heavily rate-limited — configure your own SMTP (Resend, SendGrid, Postmark, etc.) before other people use the app.
5. Deploy the AI functions:

```bash
supabase functions deploy claude-helper
supabase functions deploy claude-vision
supabase secrets set ANTHROPIC_API_KEY=... CLAUDE_MODEL=claude-3-5-haiku-latest
```

`claude-helper` handles both the eating helper and the recipe helper. `claude-vision` reads a private meal photo.

### Cloud verification checklist

Run this once real credentials exist:

1. Sign in with a magic link and confirm the email redirects back to the app.
2. Log a meal, a weight, a pantry item, and a custom food; reload and confirm they come back from Supabase.
3. Open the app in a second browser profile, sign in, and confirm the same data loads.
4. Go offline, change data, reload, then go online. Check that `nutrios.queue` drains and the changes reach the server.
5. Edit the same meal from two profiles with the older timestamp last; confirm the stale write is rejected and merged rather than silently overwriting.
6. Delete a meal on one profile, let the other sync, and confirm it stays deleted instead of reappearing.
7. Confirm a signed-out user gets no AI response, and that `ai_usage` cannot be read or written with the anon key.
8. Exceed the daily helper limit and confirm the function returns `429`.

### Security model

- All data tables use row-level security with `user_id = auth.uid()`.
- Writes include `updated_at`; a database trigger rejects older values with error `40001`, so a stale device cannot silently overwrite newer data.
- Deletions are soft (`deleted_at`) so a device replaying an old queue cannot resurrect removed rows.
- The client keeps a persisted write queue in `nutrios.queue`; it is flushed before remote data replaces local state. Failed changes stay queued. Queue entries are bound to the account that created them.
- **Reset all data** clears the pending queue and soft-deletes every synced row before uploading the fresh seed, so old history does not reappear.
- `ai_usage` has row-level security enabled and no user policies. Only Edge Functions using the service role can call the atomic `consume_ai_usage` RPC that increments the daily counter.
- AI limits: 20 helper/recipe calls and 5 photo analyses per user per UTC day. Adjust the constants in the Edge Functions and the `p_limit` values together.
- Meal photos live in the private `meal-photos` bucket, scoped to the owner's folder. They are not public URLs.

### Data migration

1. Open `legacy/NutriOS-export.html` where the old data lives.
2. Settings → **Export backup**. The export deliberately strips the MCP token.
3. Open the new app → Settings → **Import backup**.
4. Sign in. Local changes are queued and uploaded; remote data is only loaded after the queue drains.
5. The app keeps timestamped copies under `nutrios.v2.backup.*`; it never deletes the local cache during migration.

Do not clear browser storage before exporting.

## What is not built yet

- Real MCP proxy (settings are stored, but `MCP.ask` is a stub).
- Displaying remotely stored meal photos after reload (the private path is saved; signed-URL rendering is deferred).
- Real-time sync. Replaced and deleted uploads are removed best-effort, but there is no background job that sweeps abandoned photos.
- A server-side rate limit beyond the daily per-user quota.

## Project layout

```
index.html                 markup and data-action attributes
src/main.js                startup, subtabs, title animation
src/state.js               store.S, seed, local persistence, derived helpers
src/data.js                food DB, recipes, themes, vitamins
src/parser.js              regex food parser + portion multiplier
src/render.js              all rendering and innerHTML templates
src/actions.js             user actions
src/events.js              delegated click/change/input/keydown wiring
src/ai.js                  Edge Function calls and MCP stub
src/supabase.js            optional client
src/sync.js                persisted queue, conflict handling, remote load
src/styles.css             legacy styles
supabase/migrations/       schema, RLS, triggers, storage policies, quota RPC
supabase/functions/        claude-helper and claude-vision
legacy/                    untouched single-file backup + export copy
```
