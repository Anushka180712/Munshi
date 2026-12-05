# Setup and implementation

## Needs

- Node.js 20+ and npm
- A free Gemini API key from https://aistudio.google.com/apikey
- Chrome, Brave or Safari (mic access needs `localhost` or HTTPS)

## Run locally

```bash
npm install
cp .env.example .env.local      # paste GEMINI_API_KEY and ADMIN_PASSWORD
npm run dev -- --host localhost # http://localhost:5173
```

`npm run dev` starts Vite plus two dev-only helpers from `vite.config.ts`: the `/api/*` middleware (runs the serverless files locally) and the `/__sync` shared-data server. Open two browsers (or a normal and a private window) to play malik and shopkeeper side by side.

## Environment variables

| Name | Where | Needed | Purpose |
|---|---|---|---|
| `GEMINI_API_KEY` | server | yes | Gemini key. Never commit it. |
| `ADMIN_PASSWORD` | server | for Admin | Password for the Admin switch |
| `DEMO_PASSCODE` | server | no | Asks for a passcode before a voice session, to protect free quota |
| `LIVE_MODEL` | server | no | Live model override |
| `TEXT_MODELS`, `TTS_MODELS` | server | no | Comma-separated model lists. Leave empty to use the defaults. |
| `VITE_FIREBASE_CONFIG` | client | no | Firebase web config JSON on one line, for sync between real phones |
| `VITE_WORKSPACE` | client | no | Separate data space name in Firestore |

`VITE_*` values are bundled into the browser, so only put public config there.

## Scripts

| Command | Does |
|---|---|
| `npm run dev` | Dev server with API middleware and local sync |
| `npm run build` | `tsc --noEmit` type check, then production build to `dist/` |
| `npm run preview` | Serves `dist/` (no `/api`, no `/__sync`) |

## Deploy on Vercel (free)

1. Import the GitHub repo in Vercel.
2. Add `GEMINI_API_KEY`, `ADMIN_PASSWORD` and, for multi-phone sync, `VITE_FIREBASE_CONFIG` under Environment Variables.
3. Deploy. `vercel.json` sets the Vite build; files in `api/` become serverless functions.

The dev `/__sync` server does not exist on Vercel, so real phones need Firebase to see each other's data.

## Project layout

```
api/                  serverless: session.ts (Live token), gemini.ts (text/vision/TTS), admin.ts
brand.config.ts       name, logo, colours, fonts, voice
public/               icons, manifest, sw.js (service worker)
src/App.tsx           routes by role
src/agent/agent.ts    instructions, tools, router
src/backend/          store, seed price list, api (rules), orderList, sync
src/components/       Shell (login, header), Apps (malik/shopkeeper), ShopApp, Console, OrderList, RepScreens, RepVoice, MapView, VoiceLab, ui
src/lib/              live, audio, speaker, ubm, langdetect, offline
src/strings.ts        English + Hindi labels
docs/                 these documents
```
