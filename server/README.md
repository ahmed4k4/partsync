# partsync API Server

A standalone Node.js 22+ service. Private keys are managed only inside `server/.env` or in the server hosting settings.

## Running and testing

From the project root: `pnpm dev:server` and `pnpm test:server`.
From this folder: `pnpm dev`, `pnpm start`, or `pnpm test`.

## Routes

- `GET /api/health`
- `GET /api/auth/health`
- `POST /api/auth/signup`
- `POST /api/auth/login`
- `/api/ai/*`

## Environment

The server reads `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`, `GEMINI_API_KEY`, `GEMINI_API_KEY_FALLBACK` (optional), `AI_RATE_LIMIT_SALT`, `CLIENT_ORIGIN`, `PORT`, `HOST`, and `NODE_ENV`. It temporarily accepts the older Supabase variable names as a fallback.

Never put any secret value in the client or inside the Git repository. See `docs/ENV_SETUP_AR.md`.

## Supabase

- SQL migrations: `server/supabase/migrations/`
- Edge Function in use: `server/supabase/functions/retailer-sync/`
- Project checks: `server/scripts/`
