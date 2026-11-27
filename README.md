# SALGES Mobile POS

Next.js app for SALGES Mobile POS (offline-capable).

## Setup
```bash
npm install
npm run dev
```

App runs on [http://localhost:3001](http://localhost:3001). Copy `.env.example` to `.env.local`, set Supabase keys, and set `POS_SESSION_SECRET` to a long random value in production.

## Verification
```bash
npm run typecheck
npm run lint
npm test
```

## Session/auth (P0)
- Signed `seller_session` cookie issued by server action; `proxy.ts` validates signature/expiry. Protected pages redirect to `/login?next=...`; protected API routes return `401 {"error":"Unauthorized","code":"INVALID_SESSION"}`.
- `/api/sales/sync` and other write-sensitive routes require a valid session and use server session identity (not client-supplied seller impersonation). Offline sync treats `401 INVALID_SESSION` as auth failure and prompts reconnect.
- `/api/telegram/alert` accepts `TELEGRAM_ALERT_WEBHOOK_SECRET` (`x-telegram-alert-secret`) or a valid seller session.
- `/settings` is accessible without session in development for PDA/device setup; protected by default in production. Override with `REQUIRE_SETTINGS_SESSION=true|false` after reviewing exposure.

## Auth policy decisions
- Set a strong production `POS_SESSION_SECRET`; never commit `.env.local`.
- Legacy/weak seed passwords in `authenticateSeller` are disabled by default. Set `ALLOW_LEGACY_SEED_PASSWORDS=true` only for controlled migration/testing where policy allows it.
- External integrations calling protected `/api/*` routes must use an explicit reviewed auth mechanism (webhook secret, signed token, or session).

## Testing notes
- Minimal Node contract tests live in `tests/` (`node --test`). Broader offline queue/idempotency/conflict and service-worker integration coverage is still needed.

## Deploy
Set production env vars (`NEXT_PUBLIC_SUPABASE_*`, `NEXT_PUBLIC_APP_URL`, `POS_SESSION_SECRET`, and any webhook/image-host vars). Run `npm run typecheck && npm run lint && npm run build`.
