# partsync Client

A React + Vite + JavaScript/JSX frontend.

## Running

From the project root: `pnpm dev:client`.
From this folder: `pnpm dev`.

The frontend runs at `http://localhost:5173` and uses a Vite proxy to forward `/api` requests to the Node API on port 3001.

Copy `.env.example` to `.env.local` and enter only the Supabase URL and the Publishable key. See `../docs/ENV_SETUP_AR.md`. Do not put server secrets in this folder.
