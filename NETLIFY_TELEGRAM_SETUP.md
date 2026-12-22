# Kost TinTin — Telegram webhook on Netlify

## Function URL

After deploying the branch, the function URL is:

`https://<site-or-preview-domain>/.netlify/functions/telegram-webhook`

A browser GET request should return:

`{"ok":true,"service":"Kost TinTin Telegram webhook"}`

That GET response only confirms the function is deployed. Telegram webhook configuration and secret environment variables are separate steps.

## Required server-side environment variables

Add these in Netlify Project configuration → Environment variables. Do not commit their values to GitHub or place them in browser JavaScript.

- `SUPABASE_URL` — URL of the Kost TinTin Supabase project in Sydney.
- `SUPABASE_SECRET_KEY` — current server-only Supabase Secret API key (starts with `sb_secret_`). Use this preferred option.
- `SUPABASE_SERVICE_ROLE_KEY` — legacy JWT service_role key, supported only as a fallback if the new Secret API key is unavailable.
- `TELEGRAM_BOT_TOKEN` — token from BotFather.
- `TELEGRAM_WEBHOOK_SECRET` — random webhook secret consisting only of letters, numbers, underscores, and hyphens, 1–256 characters.
- `GEMINI_API_KEY` — Gemini API key (needed for free-form AI answers; command replies can run without it).

Optional:
- `GEMINI_DEFAULT_MODEL` (defaults to `gemini-2.5-flash`)
- `KOST_OFFICIAL_PHONE`
- `KOST_OFFICIAL_PHONE_LABEL`
- `KOST_OFFICIAL_ADDRESS`
- `KOST_SURVEY_HOURS`

After changing environment variables, redeploy the site/function so the function receives the new values. For the first test, use Deploy Preview context if configuring only the preview.

## Configure Telegram only after endpoint test

Use Telegram Bot API `setWebhook` with:
- `url`: exact function URL above.
- `secret_token`: the same value as `TELEGRAM_WEBHOOK_SECRET`.

Keep the token and secret private. Do not paste them in chat or commit them to this repository.

## Data migration prerequisite

This function expects the relevant Supabase tables to exist. However, the room, facility, announcement, knowledge-base, site-setting, and real tenant data still need to be migrated from the local MySQL database. Until then, the bot will explicitly state that some data has not yet been migrated.

Do not migrate demonstration users, sample verification codes, credentials, or secrets from the old MySQL seed data. Generate fresh one-time verification codes for real residents.

## Security notes

- The Supabase Secret API key is read only from the server environment and must never be sent to the browser. The function sends a current `sb_secret_` key only in the `apikey` header; legacy JWT `service_role` keys also use the Bearer header.
- The function requires Telegram's webhook secret header.
- Tenant-only knowledge is queried only after checking the Telegram user's verified status.
- Tenant verification codes are single-use in this branch.
- Replace any Wi-Fi password, Telegram webhook secret, or other credential that appeared in the old SQL seed file before real deployment.
