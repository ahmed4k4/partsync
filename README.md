# PartSync

PartSync is an AI-assisted PC builder. It helps you choose components for a custom computer, checks that the parts work together, confirms the power supply can handle the system, and balances performance against cost.

## Live Demo

Try PartSync here: [https://part-sync-five.vercel.app/](https://part-sync-five.vercel.app/)

## Design

The UI and component designs for PartSync are in Figma:
[PartSync Figma file](https://www.figma.com/design/6zySdUWiG8AosVzqsIBjFO/Partsync?node-id=0-1&t=7uPAgI4aKY2ALhNp-1)

## Features

- **Guided builds:** Enter a budget and a use case (gaming, streaming, editing, workstation, or general) and get a complete parts list.
- **Plain-language explanations:** Every part comes with a short reason for why it was chosen.
- **Compatibility checks:** Flags mismatched CPU sockets, RAM types, and case or cooler clearance, and suggests compatible replacements.
- **Power balance:** Estimates total system draw and recommends a power supply with safety headroom.
- **Value comparison:** Compares alternative parts by price and expected performance.
- **Budget control:** Suggests cheaper options when a build is over budget, and upgrades when there is room to spare.
- **Saved builds:** Save, rename, duplicate, compare, and export your parts lists.

## Who It Is For

- **First-time builders** who want a working PC without learning the jargon.
- **Gamers and creators** who know their use case and budget and want the best performance per dollar.
- **Value shoppers** who want to avoid overpaying.

## Getting Started

### Prerequisites

- Node.js 22 or later
- pnpm
- Git
- A Supabase project (for the browser and server settings below)
- A Gemini API key (for AI features)

### Installation

```bash
# Clone the repository
git clone https://github.com/assemkaram/partsync.git
cd partsync

# Install workspace dependencies
pnpm install
```

### Environment Setup

Create the two environment files from their templates and fill in your values:

```bash
cp client/.env.example client/.env.local
cp server/.env.example server/.env
```

- `client/.env.local` holds public browser settings only (`VITE_*` variables). Leave `VITE_API_BASE_URL` blank for local development.
- `server/.env` holds server secrets. Never copy these values into the client or commit them.

### Running Locally

```bash
# Start the client and the API together
pnpm dev
```

The two processes run independently:

| Service | URL |
| --- | --- |
| Client | http://localhost:5173 |
| API | http://localhost:3001 |
| Health check | http://localhost:3001/api/health |

To run one side alone:

```bash
pnpm dev:client   # frontend only
pnpm dev:server   # backend only
```

You can also start either side from its own directory with `pnpm dev`.

### Available Commands

| Command | Where | Description |
| --- | --- | --- |
| `pnpm install` | Root | Install all workspace dependencies |
| `pnpm dev` | Root | Start the client and the API together |
| `pnpm dev:client` | Root | Start only the client |
| `pnpm dev:server` | Root | Start only the API |
| `pnpm start` | `server/` | Start the API in production mode |

## Repository Layout

```
partsync/
├── client/
│   ├── public/                 # Static catalogue, images, fonts and browser assets
│   ├── src/                    # React application, UI, state, services and domain logic
│   ├── index.html
│   ├── vite.config.js          # Proxies /api to the Node backend in development
│   ├── package.json            # Frontend dependencies and Vite/Vitest commands
│   ├── .env.example            # Public VITE_* variables only
│   └── vercel.json             # Static SPA fallback for frontend hosting
├── server/
│   ├── api/                    # Web Request/Response handlers for auth and AI
│   ├── lib/geminiProxy.js      # Gemini transport shared by API routes
│   ├── supabase/functions/     # Supabase Edge Functions (Deno)
│   ├── supabase/migrations/    # Database schema and RLS migrations
│   ├── scripts/                # QA, catalogue and maintenance tools
│   ├── test/                   # Node backend tests
│   ├── index.js                # Standalone Node HTTP API server
│   ├── package.json            # Backend-only runtime scripts
│   └── .env.example            # Server secrets; never expose to Vite
├── docs/                       # Technical documentation
├── dev.js                      # Starts client and server together
├── package.json                # Workspace-level commands
├── pnpm-workspace.yaml
└── pnpm-lock.yaml
```

## Architecture

### Client

The client is a standalone React 18 and Vite single-page app. All UI pages, components, browser state, compatibility calculations, catalogue presentation, and user interactions live under `client/src`. Static catalogue JSON and browser assets live under `client/public`.

The client calls only the `/api` contract for backend features. `client/src/lib/apiBase.js` builds API URLs from `VITE_API_BASE_URL`. When that setting is empty, the browser calls same-origin `/api`. In local development, Vite proxies `/api` to `http://127.0.0.1:3001`.

### Server

`server/index.js` is an independent Node.js 22+ HTTP service. It routes:

- `GET /api/health`: process health and release metadata
- `/api/auth/signup`, `/api/auth/login`, `/api/auth/health`: username and password account API
- `/api/ai/*`: model configuration, usage quota checks, and the Gemini REST and SSE proxy

The server uses Node's built-in `http` module and Web Request/Response handlers. No Express dependency is required. The AI handler streams upstream response bodies, so streaming generation is not buffered.

The backend checks the browser `Origin` against `CLIENT_ORIGIN` and `CLIENT_ORIGINS`, and returns a matching CORS origin only for allowed client domains. It does not use a wildcard CORS policy.

### Environment Separation

**`client/.env.local`**

- `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`: public browser settings, protected by Row Level Security (RLS)
- `VITE_API_BASE_URL`: blank in local development; set only when the API is hosted on another origin
- `VITE_APP_URL`: optional canonical share URL

**`server/.env`**

- `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`
- `GEMINI_API_KEY` and optional `GEMINI_API_KEY_FALLBACK`
- `AI_RATE_LIMIT_SALT`, `CLIENT_ORIGIN`, optional `CLIENT_ORIGINS`, `PORT`, `HOST`, `NODE_ENV`

Node accepts the legacy `SUPABASE_ANON_KEY` and `SUPABASE_SERVICE_ROLE_KEY` only as migration fallbacks. New deployments use `sb_publishable_...` and `sb_secret_...` keys. Supabase Edge Functions receive the managed `SUPABASE_SECRET_KEYS` JSON map.

> Never send a secret key or Gemini key to the browser.

## Deployment

**Frontend (`client/`):** Deploy to a static host such as Vercel, Netlify, or Cloudflare Pages. Set `VITE_API_BASE_URL` to the backend's public URL at build time.

**Backend (`server/`):** Deploy to a Node.js 22+ host such as Render, Railway, or a VPS. Start it with `pnpm start`.

**CORS:** Set `CLIENT_ORIGIN` on the backend to the exact frontend origin. For several hostnames, use `CLIENT_ORIGINS` with comma-separated origins.

**Database:** Point the browser and server environments at the same Supabase project, and apply the migrations in `server/supabase/migrations/`.

## Database and Edge Functions

Supabase Edge Functions are separate Deno functions. They are not part of the Vite client or the Node API process. They live in `server/supabase/functions/`, and schema migrations live in `server/supabase/migrations/`. Run Supabase CLI commands from the `server/` directory.

## Usage

1. Open PartSync in your browser.
2. Enter your budget and choose a primary use case, or describe your goals in plain language.
3. Review the generated build, including the total cost, estimated power draw, and compatibility status.
4. Replace any part you want to change. The totals and checks update automatically.
5. Save the build or export the parts list.

## User Stories

**US-01: Plain-language start.** As a first-time builder, I want to describe my goals in plain language so that I do not need to know component names.
- The system converts a free-text description into a budget and use case. If either is unclear, it asks one clarifying question.

**US-02: Budget and use case.** As a gamer, I want to enter a budget and a use case so that the build matches what I need.
- Both fields are required. The generated build matches the use case and stays within budget.

**US-03: Brand preference.** As a builder, I want to set an Intel or AMD preference so that the build respects my platform choice.
- Every generated CPU and motherboard matches the selected brand.

**US-04: Part reasons.** As a builder, I want to see why each part was chosen so that I learn while I build.
- Each component has a one-sentence reason visible on the page.

**US-05: Part replacement.** As a builder, I want to replace any part so that I can customize the build.
- Totals, power estimate, and compatibility status update in the same view.

**US-06: Compatibility warnings.** As a builder, I want incompatible parts flagged so that I do not buy something that will not work.
- Mismatched sockets are marked incompatible, both parts are named, and at least one compatible replacement is offered.

**US-07: Power sufficiency.** As a builder, I want to know the power supply is sufficient so that the PC does not crash under load.
- The summary shows estimated draw and PSU wattage. If the PSU is below draw plus 20 percent headroom, the build is flagged and a larger PSU is suggested with its added cost.

**US-08: Value comparison.** As a value shopper, I want to compare alternatives so that I get more performance for my money.
- For any part, at least two alternatives are shown side by side with price and value score.

**US-09: Over-budget options.** As a budget-limited builder, I want a cheaper version when my build is over budget so that I can stay within my limit.
- A lower-cost build within budget is proposed, with the performance trade-off stated.

**US-10: Upgrade suggestions.** As a builder with spare budget, I want upgrade suggestions so that I can improve the build.
- At least one upgrade is suggested with its cost difference and performance effect.

**US-11: Pre-purchase summary.** As a builder, I want a summary before buying so that I can review the whole build.
- One screen shows total cost, estimated wattage, budget status, and overall compatibility.

**US-12: Save and manage builds.** As a builder, I want to save and manage my builds so that I can return to them and compare options.
- Saved builds can be opened, renamed, duplicated, and deleted. The list shows name, date, and total cost.

**US-13: Build comparison.** As a builder, I want to compare two saved builds so that I can choose the better value.
- Cost, power, and expected performance differences are shown for the two builds.

**US-14: Export.** As a builder, I want to export my parts list so that I can order the parts or share it.
- The list can be downloaded or copied, and includes part names, prices, and the build total.

**US-15: Clear error messages.** As a user, I want clear messages when something is missing or wrong so that I know how to fix it.
- An empty or invalid budget shows a specific message next to the field. A failed AI request shows a retry option without losing saved builds.

The full set of requirements and scenarios is in [docs/PartSync_Requirements.docx](docs/PartSync_Requirements.docx).

## Requirements Overview

- **Inputs:** budget (currency) and primary use case; optional CPU brand preference (Intel or AMD).
- **Outputs:** a complete build (CPU, GPU, motherboard, RAM, storage, PSU, case) within budget, or a clear note on the overage.
- **Checks:** CPU and motherboard socket match, RAM generation, GPU and cooler fit, and PSU headroom of at least 20 percent over estimated draw.
- **Non-functional goals:** fast generation, clearly labeled estimates, WCAG 2.1 AA accessibility, responsive layout, and no account required for basic use.

## Scope

**Included in this version:** guided build generation, manual part selection, compatibility checking, power balance estimation, value comparison, build saving, and export.

**Not included:** placing orders or payments, live retailer price tracking, and troubleshooting built machines.

## Assumptions

- Parts, prices, and performance data come from a catalogue maintained by the project.
- The AI selects parts only from that catalogue.
- Power and performance figures are estimates and are labeled as such.

## Roadmap

- [ ] Finalize the parts catalogue and data sources
- [ ] Build the guided build generator
- [ ] Implement compatibility and power checks
- [ ] Add value comparison and budget suggestions
- [ ] Add build saving, comparison, and export
- [ ] Accessibility and responsive design review

## Screens

### Home

![Home page](docs/screens/Home%20page.png)

### Sign in

![Sign in page](docs/screens/Sign%20in%20page.png)

### Builder

![Builder page](docs/screens/Builder%20page.png)

### Search

![Search page](docs/screens/Search%20page.png)

### Smart Builder

![Smart Builder page](docs/screens/Samrt-Bulider%20page.png)

### AI Advisor

![AI Advisor page](docs/screens/AI-Advisor%20page.png)

### Prebuilt

![Prebuilt page](docs/screens/Prebulid%20page.png)

### Community

![Community page](docs/screens/Commuinty%20page.png)

### Dashboard

![Dashboard page](docs/screens/Dashboard%20page.png)

## Team

1. Assem Karam Kamel
2. Omar Mohamad Adly Mohamad
3. Omar Mohamed Ahmed Ibrahim Omar
4. Abdelmaged Ahmed Abdelmaged Hekal
5. Ahmed Adel Fekry AbdelQader

## PartSync - PCBuilder

DEPI Graduation Project - Round 5
