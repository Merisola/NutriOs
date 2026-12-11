# AGENTS.md

## Repository shape
- The app is a Vite single-page app: `index.html` plus ES modules in `src/`. There is no TypeScript, framework, or build step beyond Vite.
- `npm install`, `npm run dev`, `npm run build`, `npm run smoke`.
- `npm run smoke` is self-contained: it builds, starts its own preview server, drives Chrome through the main flows, and shuts the server down. It needs Chrome at the default path or `CHROME_PATH` set.
- `NutriOS (6).html` is the untouched legacy single-file app. `legacy/NutriOS-export.html` is its backup/export copy for migrating old browser data. Do not rewrite either when changing the Vite app.
- The filename `NutriOS (6).html` contains spaces and parentheses; quote it in shell commands.

## Module boundaries
- `src/main.js`: startup, subtabs, audit toggle, title animation, initial render and `initSync()`.
- `src/state.js`: `store`, `UI`, `seed()`, local persistence, rollover, derived helpers, theme.
- `src/render.js`: all `innerHTML` templates and render functions.
- `src/actions.js`: every user action and async handler.
- `src/events.js`: delegated `click`/`change`/`input`/`keydown` dispatcher.
- `src/parser.js`: regex food parser; reads the portion multiplier from `UI.portion`.
- `src/data.js`: food DB, recipes, themes, vitamins, constants.
- `src/sync.js`: persisted write queue, diffing, conflict handling, remote load/refresh, auth gate, polling loops.
- `src/ai.js`: Edge Function calls, photo upload, external MCP client stub.
- `src/mcp.js`: personal MCP key ensure/regenerate/test, personal URL, `last_used_at`, client config JSON. The raw key lives only in `UI.mcpKey` and `public.mcp_keys`; never in `store.S`, `localStorage`, or export/import.
- `src/supabase.js`: optional Supabase client and `supabaseUrl` (`null` when env vars are absent).

## State & rendering
- App state lives at `store.S`, not a module-level `let`, so modules can replace it. Pattern: mutate `store.S` → `save()` → `render()`.
- `save()` persists and dispatches `nutrios:save`; `render()` persists again and dispatches `nutrios:changed`. Sync listens to both. Don't add a second persistence path.
- `API.save` intentionally strips `photo` (blob URL) and `mcp.token`. Do not "fix" token persistence.
- `seed()` defines a fresh state. `extra()` backfills defaults for preference keys added later (`D`); register new prefs there or existing saved states will not have them.
- On startup, if `S.date` isn't today, meals are summarized into `S.hist` and `S.log`, then meals/water reset. Keep rollover and its consumers (`extra`, vitamins, patterns) consistent with meal-schema changes.
- Dates are ISO (`YYYY-MM-DD`) everywhere: `S.date`, meal `date`, `S.log[].d`, and Supabase `date`. Use `todayISO()`; never compare an ISO meal date to `toDateString()`. `loadLocal()` normalizes legacy `"Fri Dec 11 2026"` values, and unreadable log dates are dropped rather than dated today.
- Food parsing uses a regex DB (`DB`) with rough per-serving macros. `rebuildDB()` refreshes it from `S.foods` + `BASE`; add custom foods through `S.foods`, never by editing `DB`.
- User-controlled strings must pass through `esc()` before entering templates.

## Events & handlers
- Inline `onclick=` is not used because modules aren't globals. Markup uses `data-click`, `data-change`, `data-input`, or `data-keydown`, with the action name. `events.js` calls the matching export on `actions.js`.
- Arguments: `data-arg` is one value, `data-args='[...]'` is JSON, and `data-value` adds `self`, `value`, `checked`, `number`, or `files`. `data-stop="true"` stops bubbling; `data-keys` selects keys for keydown.
- Add new actions to `actions.js` and reference them by exact export name. Never add inline handlers or `window` globals.
- Direct listeners are reserved for things delegation cannot express: the food input's Enter key, modal backdrop, global Escape, and dynamically built picker pills.

## Persistence & sync
- Local key: `nutrios.v2`. Queue key: `nutrios.queue`. Export/import is the migration path between localStorage origins.
- Export strips the MCP key; import never restores one. Never clear the local copy after an upload.
- `sync.js` snapshots local state, diffs it, and persists operations (including soft deletes) in the queue. Queue items survive reloads and are tagged with the account that created them.
- Writes carry `updated_at`. The database trigger rejects older values with `40001`; the client merges and retries once.
- Deletions are soft (`deleted_at`) so an old device cannot resurrect removed rows. **Reset all data** clears the queue and soft-deletes all synced rows before uploading the fresh seed.
- Remote replace is only allowed after the queue drains. If anything remains queued, local data is kept.
- Before replacing local data, `syncFromRemote()` writes a timestamped backup under `nutrios.v2.backup.*`. Keep that behavior.
- When Supabase is configured the app is behind a forced email/password gate (`#authGate`, `body.auth-locked`); the magic-link button is the recovery path. The Vite `smoke` mode skips the gate so automated tests can run, and local mode (no env vars) never shows it.
- `refreshFromRemote()` merges today's meals by `id` and weights by `date`, only when the write queue is empty. Remote soft-deletes remove rows; absence never does. With an empty queue, remote wins over an already-synced local copy. Similar-looking meals with different IDs stay separate. One 15s loop plus focus/visibility refresh; `startRefreshLoop()` always stops the old loop first, and `refreshBusy` prevents pile-ups.
- A day change while open goes through the full `syncFromRemoteInner()` path, not a local diff, so yesterday's meals are not queued as deleted.
- Meal IDs are text (`m…`) and the primary key is `text`, not UUID. Weight keys are `(user_id, date)`; pantry/plan/foods are unique per user and name/slot.
- `photo_path` is persisted and synced. Displaying remote photos via signed URLs is deliberately deferred; `photo` is only the in-session blob URL. Replaced/deleted uploads are best-effort removed.

## AI integration
- AI calls go through Edge Functions (`supabase/functions/claude-helper`, `claude-vision`). Keys live only in Supabase secrets. Do not call Anthropic directly from the browser or commit keys.
- Both functions verify the bearer token server-side, then call the atomic `consume_ai_usage` RPC. Limits are 20 helper/recipe and 5 vision calls per user per UTC day.
- `ai_usage` has RLS with no user policies and is revoked from `anon`/`authenticated`; only the service role can execute the RPC.
- AI paths require a signed-in Supabase session. `runAudit()` stays local and must work without AI or network.
- `window.claude` exists only when the page runs inside Claude. Preserve the fallbacks in `askHelper()`, `analyzePhotoAI()`, and `chef()`.
- The app is an MCP **server** at `supabase/functions/mcp`. It must keep `verify_jwt = false` in `supabase/config.toml` because it authenticates itself and `nt_mcp_…` keys are not JWTs.
- Auth order: `?key=<secret>` (primary, personal URL), `Authorization: Bearer <same secret>`, legacy hashed `nt_mcp_…` tokens in `public.mcp_tokens` (Bearer), then short-lived Supabase session JWT. Auth failures return **403 with no `WWW-Authenticate`** so clients do not start OAuth discovery. `GET` is 405; `OPTIONS` is 200.
- The personal key is auto-created on first Settings open into `public.mcp_keys` (`user_id` PK, `secret` unique, `created_at`, `last_used_at`; RLS owner-only). Regenerate replaces the secret, instantly invalidating the old URL. The card shows the URL again, so the raw key must stay in that table — never log it.
- The MCP server defaults dates/slots/minutes from `profiles.prefs.timezone` (the browser timezone saved by the app), falling back to UTC only when absent. Explicit `date`/`time` arguments win. Update this whenever the profile shape changes.
- MCP tools are draft-first: `estimate_meal` is read-only, `log_meal`/`log_weight` require `confirm:true`, unknown foods need `confirm_unknown:true`, and large weight jumps need `acknowledge_jump:true`. The server never trusts client-supplied macros; it recomputes them from the food table mirrored in `supabase/functions/mcp/index.ts`, which must be updated whenever `src/data.js` changes.
- The separate "external MCP server (advanced)" client card was removed. `MCP.ask` remains a stub that throws `not_implemented`; do not confuse that client path with the live server.
- UI copy must stay non-judgmental and "not medical advice". Fasting mode (`S.fast`) must keep suggestions vegan-only, and Ethiopian foods remain core.

## UI quirks
- Diary and Vitamins have no nav buttons. `GROUPS` injects them as subtabs into Kitchen and Insights; `navigate()` maps `diary→kitchen` / `vitamins→insights` for tab highlighting.
- The stylesheet is append-overridden: later `.app` rules replace the original two-column layout. Change the last matching rule, not the first.
- Theming uses CSS variables from `applyTheme()`; dark mode is `body.dark`, `body.exact` controls grams/calories, and `body.compact`/zoom/radius are preferences.
- `#addBtn` is hidden by CSS on overview and the first-run simple card hides some cards. This is intentional; smoke tests click these programmatically.

## Verification
- Run `npm run build` and `npm run smoke` after behavior changes. Smoke builds to `dist-smoke/` with `mode: 'smoke'`, which skips the forced login gate.
- Manually test first-run and date-rollover via Preferences → "Reset all data" (tap twice).
- Forced-login loop: sign out → gate appears → wrong password shows an error → sign in with password → set/change password → sign out → password login again. Magic link must remain a working fallback for an account without a password.
- Live MCP check: with the app open, call `log_meal` and confirm it appears within ~15s and after **Refresh from cloud**; reload and confirm it is still there. Test near local midnight in EAT.
- Live Supabase, magic-link, queue, conflict, and AI testing require a project URL, anon key, deployed functions, and an Anthropic secret. Without them the app must remain fully usable in local mode.
- Supabase's built-in email sender is rate-limited. Configure custom SMTP before sharing magic-link sign-in.
