<div align="center">

<img src="public/brand/logo.svg" width="84" alt="Munshi logo" />

# Munshi · मुंशी

### Bolo, aur hisaab ho gaya.

**A voice clerk for India's field sales reps — built on the Gemini Live API.**

Team **EchoMind** · Hack2skill *Build with Google Gemini* · **PS 02 — Voice-Driven Agentic Workflow Automation**

</div>

---

## The problem

A distributor's sales rep visits ~25 kirana shops a day. Orders go into a pocket diary, cash onto loose slips, and everything is typed into WhatsApp at night — then re-typed in the office next morning. Udhaar runs on memory, so *“maine toh 12,500 diye the”* becomes an argument with no proof on either side.

## The idea

The rep just **talks**, the way they already talk at the counter:

> “Sharma ji, bees peti Parle-G, saade baara hazaar cash mila, agle Tuesday phir aana.”

Munshi understands the Hinglish, finds the right shop, prices the order, reads it back, takes corrections mid-sentence — and then asks for the **Do-taraf haan** (two-sided yes):

1. the **rep** says *haan* to the read-back, **and**
2. the **shopkeeper** confirms from **their own registered WhatsApp** — a tap, or a voice reply matched to a one-time voice sample — stamped with **GPS distance and time**.

Only then are the order, payment, next visit and receipt written to the books. At 8 PM the owner gets a spoken summary.

---

## Features

### 🎙️ Conversation
- **Real-time voice** with Gemini Live native audio — sub-second replies, natural voice.
- **Barge-in**: talk over Munshi and it stops instantly and listens.
- **Corrections** mid-flow — *“nahi nahi, bees nahi pachchees peti”* updates the same entry and highlights what changed.
- **8 languages**: Hinglish, हिन्दी, मराठी, English, தமிழ், বাংলা, ગુજરાતી, తెలుగు — Munshi speaks it and the rep app is labelled in it. Indian number words (*dedh hazaar, saade baara, pachchees*) and units (*peti*) understood.
- **Type or photograph** instead of speaking: snap a **diary page or bill** and Gemini Vision turns it into the same entry.

### 🤖 Agentic workflow (9 tools, real function calling)
`find_shop` → `lookup_products` → `prepare_entry` → `request_owner_approval` → `request_shopkeeper_confirmation` → `commit_entry` (+ `query_books`, `plan_route`, `cancel_entry`)
- **GPS-aware shop matching** — two “Sharma ji”s? Munshi picks the one you're standing in, or asks.
- **Reorder nudges**: from each shop's order history Munshi estimates when stock runs out — *“Parle-G 7 din pehle 18 peti li thi (~2.6/din), ab tak khatam ho gaya hoga. 19 peti suggest karo.”* Shown as a tip on arrival and spoken in the conversation.
- **Tomorrow's route**: *“Kal kahan jaana hai?”* → Munshi plans the beat from the godown, nearest-first, prioritising booked visits, udhaar to collect, reorders due and pending confirmations — with a mini map and a Gemini-written briefing.
- **Proactive**: mentions the due balance when you arrive.
- **Answers questions from the books** — *“Gupta ji ka kitna baaki hai?”*, *“aaj kitna cash aaya?”*.
- **Commits four backend actions** after verification: order book, ledger payment, visit calendar, WhatsApp receipt.
- **UPI payment link + QR on the receipt** for any balance due — a standard `upi://pay` link, works with every UPI app, no payment gateway or fees.

### 🛡️ Trust & human approval
- **Do-taraf haan**: nothing is saved on the rep's word alone. The backend **blocks** `commit_entry` until the shopkeeper's yes is verified.
- **On-device voice match** against a one-time sample + **GPS distance** check + time stamp.
- **Owner approval** when an order would cross a shop's credit limit.
- **Dispute proof**: play back the shopkeeper's own recorded *haan* from the books.

### 🌧️ Built for noisy counters & weak networks (judges' feedback)
- **Noisy counter mode** — mixes real market noise (traffic, crowd babble, steel clanks) into the live mic so you can see Munshi still understand, or ask only for the missing part instead of guessing.
- **Voice reliability lab** — scores the enrolled shopkeeper vs 8 impostor voices at 5 noise levels, with an adjustable threshold and the policy at each level.
- **Noise-aware policy** — Munshi estimates the SNR of a voice reply; when it's too noisy to trust, it asks for a **tap from the registered number** instead.
- **Offline mode** — no signal? The mic still works: each entry is saved on the phone as a voice note with location and time, then **auto-synced** when the signal returns (Gemini transcribes and extracts it, and Munshi walks the rep through confirming it).
- **WhatsApp network simulator** (4G / 3G / 2G / no signal) with measured delivery time, **auto-retry** when signal returns, and a voice fallback on the rep's phone.

### 📊 Owner dashboard & transparency
- **Live agent console**: every tool call with arguments, result and milliseconds; guards, barge-ins and exceptions highlighted.
- **Latency view**: voice→voice p50/p90, tool time, WhatsApp delivery, shopkeeper turnaround.
- **Books**: entries, ledger (khata), visit plan, udhaar vs credit limit per shop.
- **8 PM spoken summary** in Hinglish, written and voiced by Gemini.

### ♿ Easy & accessible
- One big button. **Space** toggles the mic. **A+** big-text mode.
- Screen-reader labels, live regions for Munshi's replies, visible keyboard focus, respects *reduced motion*.
- Works on a phone (tabbed layout) and on a laptop (three-screen demo). Open the shopkeeper phone on a second device with `?view=shop`.

---

## Architecture

```mermaid
flowchart LR
  subgraph Phone["📱 Rep's phone (browser PWA)"]
    MIC["Mic 16 kHz PCM<br/>+ noisy-counter mixer"] --> WS
    WS["Gemini Live WebSocket<br/>(ephemeral token)"] --> SPK["Speaker 24 kHz<br/>barge-in aware"]
    WS <--> AG["Agent tool router<br/>9 function declarations"]
    CAM["Camera: diary / bill photo"]
    OFF["Offline queue<br/>voice notes + GPS"]
  end

  subgraph Server["☁️ Vercel serverless (free)"]
    TOK["/api/session<br/>mint single-use token"]
    GEM["/api/gemini<br/>vision · reply-intent · offline sync ·<br/>route briefing · summary · TTS"]
  end

  subgraph Google["Google Gemini API"]
    LIVE["Gemini Live<br/>native audio + tools"]
    FLASH["Gemini Flash / Flash-Lite<br/>vision + audio understanding"]
    TTS["Gemini TTS"]
  end

  subgraph Backend["🗂️ Books (mock backend)"]
    SHOPS["Shops · price list"]
    LEDGER["Ledger · orders · visits"]
    AUDIT["Audit trail · metrics"]
  end

  subgraph Shop["📲 Shopkeeper's WhatsApp"]
    WA["Order card → Confirm / voice haan"]
    VM["On-device voice match<br/>+ GPS + time stamp"]
  end

  TOK -. key stays here .-> LIVE
  WS <==> LIVE
  CAM --> GEM --> FLASH
  OFF -- signal back --> GEM
  GEM --> TTS
  AG --> Backend
  AG -- request_shopkeeper_confirmation --> WA
  WA --> VM -- verified yes --> AG
  AG -- commit_entry (guarded) --> LEDGER
  Backend --> OWNER["👤 Owner dashboard<br/>approvals · 8 PM summary"]
```

### The Do-taraf haan sequence

```mermaid
sequenceDiagram
  actor Rep
  participant M as Munshi (Gemini Live)
  participant B as Books
  participant S as Shopkeeper WhatsApp
  Rep->>M: "Sharma ji, bees peti Parle-G, 12,500 cash…"
  M->>B: find_shop · lookup_products · prepare_entry
  M-->>Rep: read-back "…Theek hai?"
  Rep->>M: "Nahi, pachchees peti" (barge-in)
  M->>B: prepare_entry (v2)
  Rep->>M: "Haan"
  M->>S: request_shopkeeper_confirmation
  S-->>S: voice match + GPS + time
  S->>M: verified yes
  M->>B: commit_entry → order · ledger · visit · receipt
  M-->>Rep: "Ho gaya. Receipt bhej di."
```

### Gemini usage

| Model | Used for |
|---|---|
| **Gemini Live** (`gemini-3.8-live`, native audio) | Real-time voice, interruption, transcription, function calling for all tools |
| **Ephemeral tokens** | Browser never sees the API key; single-use, 2-minute start window |
| **Gemini Flash-Lite / Flash** | Reads diary/bill photos; understands the shopkeeper's voice reply (yes / no / unclear); transcribes offline voice notes; writes the route briefing |
| **Gemini Flash + Gemini TTS** | Writes and speaks the 8 PM owner summary |

All model names are environment variables, with automatic fallback to the next model when one is busy or out of free quota.

### Project layout

```
brand.config.ts        ← name, logo, colours, fonts, voice, UPI ID (change branding here only)
api/session.ts         ← mints the Gemini Live token (server)
api/gemini.ts          ← vision, reply-intent, summary, TTS (server)
src/agent/agent.ts     ← Munshi's instructions + tool declarations + router
src/backend/           ← mock books: shops, products, ledger, WhatsApp, guards
src/lib/live.ts        ← Gemini Live client (WebSocket, audio in/out, barge-in)
src/lib/speaker.ts     ← on-device voiceprint, noise mixer, SNR estimate
src/lib/offline.ts     ← offline voice-note queue + auto-sync
src/i18n.ts            ← languages
src/components/        ← rep phone, shopkeeper phone, console, voice lab
```

---

## Change the branding

Everything lives in **[`brand.config.ts`](brand.config.ts)**: product name, native name, tagline, team, company, rep/owner names, logo, every colour, fonts and Munshi's voice. To swap the logo, drop a file into `public/brand/` and update `logo:`. Nothing else needs to change.

## Run locally

```bash
npm install
cp .env.example .env.local     # paste your key from https://aistudio.google.com/apikey
npm run dev                    # http://localhost:5173
```

Use Chrome, allow the microphone, and wear earphones for the cleanest barge-in.

## Deploy free on Vercel

1. **vercel.com** → *Sign up with GitHub*.
2. *Add New → Project* → import this repo.
3. **Environment Variables** → `GEMINI_API_KEY` = your key. Optional: `DEMO_PASSCODE` to keep strangers off your free quota.
4. **Deploy**.

The key lives only in Vercel's settings. `.env.local` is git-ignored.

## Demo script (pick what fits in 2 minutes)

1. **Shopkeeper phone** → *Record voice sample* (one time).
2. **Mic** → *“Sharma ji, bees peti Parle-G, saade baara hazaar cash mila, agle Tuesday phir aana.”*
3. Interrupt the read-back → *“Nahi nahi, pachchees peti.”*
4. *“Haan, theek hai.”* → WhatsApp lands on the shopkeeper phone.
5. Shopkeeper → *Reply “haan” by voice* → voice match + GPS stamp → Munshi saves four things.
6. Turn on **🔊 Noisy counter**, ask *“Gupta ji ka kitna baaki hai?”*.
7. Location → Gupta Provision: *“das peti Bourbon aur do peti Monaco”* → out of stock + credit limit → **Owner** tab → Approve.
8. Set network to **No signal** → record an entry (saved on phone) → switch back → it syncs and Munshi picks it up.
9. Ask *“Kal kahan jaana hai?”* → route; show the UPI QR on the receipt.
10. **Owner → Play today's summary**, then show **Latency** and **Voice lab**.

## Voice lab — honest numbers

The prototype voiceprint is MFCC-based with spectral-subtraction denoising, scored against a background model calibrated on 14 voices × 3 Hinglish phrases. Offline equal-error rate ≈ **12 % clean, ≈ 23 % at 10 dB SNR**, worse below. That's why voice is the **second** factor: the yes must come from the shopkeeper's registered WhatsApp number, it's GPS-checked, and when a reply is too noisy (SNR < 12 dB) Munshi asks for a tap instead. Production path: replace `embed()` in `src/lib/speaker.ts` with a neural speaker embedding (ECAPA-TDNN) — same interface.

## Roadmap

WhatsApp Cloud API webhooks · Google Sheets / Firestore books · neural speaker embeddings · real map routing · demand forecasting per shop.

---

<div align="center">Made with ❤️ in India by team <b>EchoMind</b></div>
