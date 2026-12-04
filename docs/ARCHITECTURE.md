# Architecture

Munshi is a single-page web app (PWA) with three small serverless functions. There is no custom backend server: the "books" live in the browser and are synced between phones.

## Big picture

```mermaid
flowchart LR
  subgraph Phone["Phone / browser (React PWA)"]
    UI["Role apps<br/>Rep · Shopkeeper · Malik · Admin"]
    LIVE["src/lib/live.ts<br/>Gemini Live WebSocket"]
    AGENT["src/agent/agent.ts<br/>tool router"]
    API["src/backend/api.ts<br/>business rules + guards"]
    STORE["src/backend/store.ts<br/>state + localStorage"]
    SYNC["src/backend/sync.ts"]
  end
  subgraph Server["Serverless /api (Vercel, or Vite dev middleware)"]
    SES["/api/session<br/>ephemeral Live token"]
    GEM["/api/gemini<br/>text, vision, TTS tasks"]
    ADM["/api/admin<br/>admin password check"]
  end
  subgraph Google["Google Gemini API"]
    GL["Gemini Live"]
    GF["Gemini Flash / Flash-Lite / TTS"]
  end
  UI --> API --> STORE --> SYNC
  UI --> LIVE <--> GL
  LIVE --> AGENT --> API
  LIVE -. token .-> SES --> GL
  UI --> GEM --> GF
  UI --> ADM
  SYNC <--> FS[("Firestore<br/>(if configured)")]
  SYNC <--> DEV[("/__sync dev server<br/>.munshi-sync.json")]
```

## Layers

| Layer | Files | Job |
|---|---|---|
| UI | `src/App.tsx`, `src/components/*` | Login, one app per role, bottom tabs, map, order list, payments |
| Voice | `src/lib/live.ts`, `src/lib/audio.ts` | Mic 16 kHz PCM in, 24 kHz audio out, barge-in, auto-reconnect, idle mute |
| Agent | `src/agent/agent.ts` | System instructions, tool declarations, routes tool calls to `api.ts` |
| Business logic | `src/backend/api.ts`, `src/backend/orderList.ts` | Shops, links, drafts, approval flow, payments, ledger, guards |
| State | `src/backend/store.ts`, `src/backend/seed.ts` | Types, initial state, product price list, persistence |
| Sync | `src/backend/sync.ts`, `vite.config.ts` (`localSync`) | Shares data between phones/browsers |
| Server | `api/session.ts`, `api/gemini.ts`, `api/admin.ts` | Anything that needs the API key or a secret |
| On-device ML | `src/lib/speaker.ts`, `src/lib/ubm.ts`, `src/lib/langdetect.ts` | Voiceprint check, language detection |
| Offline | `src/lib/offline.ts`, `public/sw.js` | Voice notes queued without signal, app shell cache |

## Order flow (rep → malik → shopkeeper → rep)

```mermaid
sequenceDiagram
  actor Rep
  participant M as Munshi (Gemini Live)
  participant K as Malik
  participant S as Shopkeeper
  Rep->>M: "Sharma ji, 60 peti Parle-G"
  M->>M: find_shop · lookup_products · prepare_entry
  M-->>Rep: reads back the list
  Rep->>M: "bhej do"
  M->>K: request_shopkeeper_confirmation → api.sendOrder (status owner_approval)
  K->>S: Approve → awaiting_shopkeeper
  S->>Rep: untick / note "60 nahi, 40 ho payega" → shop_verified
  Rep->>S: "OK, chalega" → committed (order, ledger, visit, receipt)
  Rep->>S: Pay (UPI / cash) → shop: Received / Not received
  S-->>K: Received → Paid
```

If the shopkeeper confirms with no change, the status goes `confirmed` and is committed automatically.

## Sync model

- Each key in `SHARED_KEYS` is shared; `LOCAL_KEYS` (session, settings, live, transcript, GPS…) stay on the device.
- Every record gets `updatedAt` via `stamp()`. Merging is by `id`, newest wins (`mergeValue`).
- **Firestore** is used when `VITE_FIREBASE_CONFIG` is set.
- **Dev fallback:** with no Firebase config, the Vite plugin `localSync()` serves `GET /__sync?since=` and `POST /__sync`, saving to `.munshi-sync.json`. Clients poll every 1.5 s, so two browsers on one laptop see the same data.
- Without either, data stays in that browser's localStorage only.

## Serverless functions

All three are Web `Request → Response` handlers. On Vercel they run as functions; in `npm run dev` a Vite middleware calls the same files, so local and deployed behaviour match.
