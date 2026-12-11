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
4. Enable the Email provider in Supabase Auth. Under **Authentication → URL Configuration**, set the Site URL and add your deployed URL (and `http://localhost:5173` for development) to the redirect allow list. Sign-in is email + password. The first time, use **Email me a one-time sign-in link** (or create the user in the dashboard), then set a password under **Preferences → Cloud Sync**. New accounts created through the public sign-up form still need email confirmation while `mailer_autoconfirm` is off; for a private deployment, create/confirm the account in the Supabase dashboard instead. The built-in sender is heavily rate-limited, so configure your own SMTP (Resend, SendGrid, Postmark, etc.) before relying on the email fallback.
5. Deploy the Edge Functions:

```bash
supabase functions deploy claude-helper
supabase functions deploy claude-vision
supabase functions deploy mcp
supabase secrets set ANTHROPIC_API_KEY=... CLAUDE_MODEL=claude-3-5-haiku-latest
```

`claude-helper` handles both the eating helper and the recipe helper. `claude-vision` reads a private meal photo. `mcp` is the MCP server described below; it authenticates itself, so `supabase/config.toml` sets `verify_jwt = false` for it. Keep that setting.

Push the token table too:

```bash
supabase db push
```

### Connect an AI client (MCP server)

NutriOS exposes a remote MCP server at:

```text
https://<project-ref>.supabase.co/functions/v1/mcp
```

1. Sign in to the app and open **Settings → MCP Server**. The card creates your personal key automatically on first open.
2. Copy the read-only **personal MCP URL** (`…/functions/v1/mcp?key=nt_mcp_…`). The key is embedded, so clients that cannot set headers still work.
3. Paste that URL into your AI client. Collapsible guides in the card cover Claude Desktop (Custom Connectors), Gemini CLI, and ChatGPT/OpenAI.
4. Use **Test connection** to call `tools/list`, **Regenerate key** to invalidate the old URL immediately.

The server also accepts the same secret as `Authorization: Bearer <key>`, a legacy hashed `nt_mcp_…` token in `mcp_tokens`, or a short-lived Supabase session JWT. Auth failures return **403** without a `WWW-Authenticate` header so clients do not start OAuth discovery.

Default dates, meal slots, and minutes come from the timezone stored in `profiles.prefs.timezone`, which the app fills from the browser. Explicit `date` and `time` arguments still win. This matters around midnight: without it, meals logged late in EAT could land on the previous UTC day.

While the app is open and signed in, it refreshes today's meals and weights on focus and every 15 seconds (paused when the tab is hidden). **Preferences → Refresh from cloud** and the MCP card's **Refresh meals from cloud** do it manually. A refresh only merges when the local write queue is empty; meals are matched by `id` and weights by date, remote soft-deletes remove local rows, and remote edits win over an already-synced local copy. Meals that merely look similar (same text/slot/time) stay separate. Absence from a response never deletes a local row.

Tools:

| Tool | Type | Notes |
| --- | --- | --- |
| `estimate_meal` | read | Draft only: recognized foods, unknowns, rough macros. |
| `log_meal` | write | Requires `confirm: true`; recomputes macros server-side from its own food data. Unknown foods force a clarifying question unless `confirm_unknown: true`. |
| `get_meals` | read | One date or a range. |
| `get_nutrition_summary` | read | Totals, goals, and remaining. |
| `search_foods` | read | Built-in estimates plus the user's custom foods. |
| `get_weight_history` | read | Recent entries. |
| `log_weight` | write | Requires `confirm: true`; rejects values outside 20–400 kg and asks before jumps over 5 kg. |
| `get_kitchen` | read | Pantry, plan, shopping list, recipes. |
| `get_user_preferences` | read | Goals, theme, preferences, fasting mode. |

Safety rules are enforced in the server instructions and in the write tools themselves: the AI must not invent foods, portions, nutrition numbers, or dates; it must ask a short question when a request is ambiguous; and it must show a draft and get confirmation before writing. It never sends macros to `log_meal` — the server estimates them.

Your raw key lives in `public.mcp_keys` (one row per user, RLS owner-only, `last_used_at` tracked). It is shown again in the card but never written to the app store, `localStorage`, or export/import. Because query strings can appear in proxy/server logs, treat the URL as a secret and regenerate it if it leaks; the Bearer fallback avoids the query string on clients that support headers.

### Cloud verification checklist

Run this once real credentials exist:

1. Sign in with a password. Use the one-time email link once if the account has no password, set one in **Preferences → Cloud Sync**, sign out, and sign back in without email.
2. With the app open, call MCP `log_meal`; the meal should appear within about 15 seconds, and immediately with **Refresh from cloud**. Reload and confirm it is still there.
3. Log a meal near local midnight (EAT) and confirm the date, slot, and time are local rather than UTC.
4. Log a meal, a weight, a pantry item, and a custom food; reload and confirm they come back from Supabase.
5. Open the app in a second browser profile, sign in, and confirm the same data loads.
6. Go offline, change data, reload, then go online. Check that `nutrios.queue` drains and the changes reach the server.
7. Edit the same meal from two profiles with the older timestamp last; confirm the stale write is rejected and merged rather than silently overwriting.
8. Delete a meal on one profile, let the other sync, and confirm it stays deleted instead of reappearing.
9. Confirm a signed-out user gets no AI response, and that `ai_usage` cannot be read or written with the anon key.
10. Exceed the daily helper limit and confirm the function returns `429`.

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
2. Settings → **Export backup**. The export deliberately strips the MCP key.
3. Open the new app → Settings → **Import backup**.
4. Sign in. Local changes are queued and uploaded; remote data is only loaded after the queue drains.
5. The app keeps timestamped copies under `nutrios.v2.backup.*`; it never deletes the local cache during migration.

Do not clear browser storage before exporting.

## What is not built yet

- Using an external third-party MCP server from inside the app (`MCP.ask` is still a stub; the old advanced client card was removed from Settings). The app acting as an MCP server is built.
- Displaying remotely stored meal photos after reload (the private path is saved; signed-URL rendering is deferred).
- Real-time push. The app polls every 15 seconds while visible and refreshes on focus; there is no database realtime subscription yet.
- A server-side rate limit on MCP tool calls beyond the token scoping and daily AI quota.
- The Anthropic-backed helpers require `ANTHROPIC_API_KEY`; without it they return a "not configured" message.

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
src/ai.js                  Edge Function calls, photo upload, external MCP stub
src/mcp.js                 personal MCP key, URL, last-used, test call, client config
src/supabase.js            optional client
src/sync.js                persisted queue, conflict handling, remote load, auth gate, polling
src/styles.css             legacy styles plus the sign-in gate
supabase/migrations/       schema, RLS, triggers, storage policies, quota RPC, MCP keys
supabase/functions/        claude-helper, claude-vision, and the MCP server
legacy/                    untouched single-file backup + export copy
```
