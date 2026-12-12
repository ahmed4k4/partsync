# PartSync: run it locally

Everything is already in this folder, including the environment files with the real keys. Nothing needs to be filled in to run it.

## Read this first: the env files are dotfiles

The two files the app reads are dotfiles, and **Windows hides dotfiles by default**. In File Explorer they will not appear at all. To see them, turn on **View > Show > Hidden items**, or open the folder in VS Code, where they show up normally.

- `client/.env.local`
- `server/.env`

Neither of these is committed to git: `.gitignore` ignores `.env`, `.env.*` and `ENV-FOR-VERCEL.txt`, so `git add -A` will not stage them.

## Two env versions, and which one you use when

| File | What it is for | Committed? |
| --- | --- | --- |
| `client/.env.local` + `server/.env` | The local setup. This is what `pnpm dev` reads on your machine. | No, ignored by git |
| `ENV-FOR-VERCEL.txt` (at the root) | The same values as plain `KEY=VALUE` lines, only for pasting into Vercel's environment settings when you deploy yourself. The app never reads this file. | No, ignored by git |

### What goes where

`client/.env.local` holds the browser-side settings. Only these are visible to visitors, so they must never contain a secret:

- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_PUBLISHABLE_KEY`
- `VITE_APP_URL` (canonical share URL)
- `VITE_API_BASE_URL` (blank locally; set it only when the API lives on another origin)

`server/.env` holds the server-side settings and the secrets:

- `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`
- `GEMINI_API_KEY`
- `AI_RATE_LIMIT_SALT`
- `NODE_ENV=production` (copied from the deployed project)
- `PORT=3001`, `HOST=0.0.0.0`, `CLIENT_ORIGIN=http://localhost:5173` (local only)

### Deploying to Vercel yourself

`ENV-FOR-VERCEL.txt` has the nine variables the deployed project uses: `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, `VITE_APP_URL`, `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`, `GEMINI_API_KEY`, `AI_RATE_LIMIT_SALT`, `NODE_ENV`.

Paste them into **Vercel > your project > Settings > Environment Variables** (the "paste .env" box accepts the whole file at once), for Production, Preview and Development. Do not commit that file, do not put it in `public/`, and do not add it to the build. `CLIENT_ORIGIN`, `PORT` and `HOST` are local-only and are not needed on Vercel: there the app is same-origin behind the `/api` rewrites in `vercel.json`.

## What you need

- Node.js 22 or newer
- pnpm (the repo's `pnpm dev` script uses it)

To get pnpm with only Node installed:

```bash
corepack enable
```

or, if that fails on Windows without admin rights:

```bash
npm install -g pnpm
```

## Run it

From the folder that contains this file:

```bash
pnpm install
pnpm dev
```

Then open:

| Service | URL |
| --- | --- |
| App | http://localhost:5173 |
| API | http://localhost:3001 |
| API health | http://localhost:3001/api/health |

`pnpm dev` starts the client and the API together and stops both when you press Ctrl+C.

To run one side alone:

```bash
pnpm dev:client   # client only, port 5173
pnpm dev:server   # API only, port 3001
```

## Production build

```bash
pnpm build                        # builds client/dist
pnpm --dir client preview         # serves that build on http://localhost:4173
```

## Database

The app is already pointed at the live Supabase project `pmpvuybmslsjgobfqctj`, so sign-in and saved builds work as they do on the deployed site. `server/supabase/migrations/` holds the schema (`001` to `012`) and `server/supabase/functions/` holds the Deno edge functions, in case you ever stand up a fresh project.

## These are live keys

The env files and `ENV-FOR-VERCEL.txt` hold real keys for your Supabase project and your Gemini API key. Keep them out of git and out of anything public, and delete this archive when you are done with it. `.gitignore` covers them so a `git add -A` will not pick them up, but that is not a reason to leave them lying around in a shared folder.

## Folder layout

Unchanged from the repo: `client/` (React + Vite), `server/` (Node 22 API), `api/index.js` (Vercel serverless entry), `docs/`, plus `package.json`, `pnpm-lock.yaml`, `pnpm-workspace.yaml`, `dev.js` and `vercel.json` at the root. The only additions are `client/.env.local`, `server/.env`, `ENV-FOR-VERCEL.txt` and this file; `.gitignore` was extended so the keys and build output stay out of git.

## Verified on 12 December 2026

- Fresh extract of this zip: `pnpm install` -> 537 packages, lockfile up to date
- `pnpm build` -> built successfully, `client/dist` produced
- `pnpm dev` -> client on 5173, API on 3001
- `GET /api/health` -> `{"ok":true,"service":"partsync-api","release":"1.2.1"}`
- `GET /api/auth/health` -> `{"ok":true,"signupReady":true,"loginReady":true,"projectRef":"pmpvuybmslsjgobfqctj"}`
- `GET /api/ai/config` -> `{"ok":true,"gemini":true}`
- The app loaded in a browser and the search page returned 6061 parts from the catalogue data.
