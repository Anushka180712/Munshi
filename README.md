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

**One app, three people.** The **sales rep**, the **dukaandaar** (shopkeeper) and the **malik** (owner) each sign up and log in with their mobile number or email + OTP. Each sees only their own data. A separate **Admin** switch (one password, kept on the server) sees everything.

The rep — at the counter, on the road or at home — just **talks**:

> “Sharma ji, bees peti Parle-G, saade baara hazaar cash mila, agle Tuesday phir aana.”

Munshi understands any mix of languages, finds the shop, and **writes a ticked order list on screen while the rep is still talking**, priced from **the shopkeeper's own price list**. The rep can also pick items and tap *Add*, change quantities, or untick. Then the **Do-taraf haan** (two-sided yes):

1. the **rep** says *“bhej do”* (or *send*, *confirm*, in any language) or taps **Send**, **and**
2. the **shopkeeper** gets the ticked list live in **their own Munshi app**, **unticks what they can't supply** (the rep sees it struck off at once), can add a typed or **voice note**, change a rate or give a discount, and then confirms — a tap, or a voice *haan* matched to a one-time voice sample. The shopkeeper has the final say.

Only then are the order, payment, next visit and receipt written to the books — on every phone at once.

---

## Features

### 👥 One app, role-based
- **First page**: pick your language, set the **text size slider**, then *Sales rep · Dukaandaar · Malik*. **Sign up / Log in** with mobile number or email + OTP (in the prototype the OTP is shown on screen and filled in automatically, so it never blocks anyone).
- **Sales rep**: Munshi voice screen with the live order list · Shops (my shops + find shops) · Orders · Me.
- **Dukaandaar**: Inbox (link requests, live order being written, orders to confirm) · Khata · My items · My shop (pin location on the map, voice setup).
- **Malik (owner)**: adds reps to the team by mobile number (the rep accepts in their app), then sees only their own team: each rep's shops, orders, sales, cash and the dues of every shop they serve, who sold what, credit approvals and books.
- **Admin** (switch on the first page, password from the server env `ADMIN_PASSWORD`): everything above plus the live agent console, latency, all accounts / shops / links, voice lab.
- **Installable PWA** — “Add to Home screen”, opens full-screen like a native app, even with no signal. No Play Store needed.
- **Live sync between phones** with Firebase Firestore (free plan): the shopkeeper's confirm on their phone reaches Munshi on the rep's phone in about a second.

### 🏪 Shops & links
- The dukaandaar **pins their shop on the map** (tap the map or *Use my location*). Their phone number is their unique id.
- **Find shops** on a free map (OpenStreetMap): search an **area**, a shop **name**, or an **item** you want to sell; or tap **Near me**. Linked shops are green, requests orange.
- **Link request** → the dukaandaar sees who is asking (name, phone, whose team) and where it was sent from on a small map, then taps **Accept · Deny · Block**. Orders flow only after both sides said yes. The rep can **remove** a shop from their list.
- Shop not on Munshi yet? **Invite by number**. 12 sample shops around Nagpur come pre-loaded; Admin can drop sample shops around any location.

### 🎙️ Conversation
- **Real-time voice** with Gemini Live native audio — sub-second replies, natural voice, **barge-in** (talk over Munshi and it stops).
- **Corrections** mid-flow — *“nahi nahi, bees nahi pachchees peti”* updates the same entry and highlights what changed.
- **Order from anywhere** — no need to stand at the counter.
- **Speak any mix** (Hindi + English, Marathi + Hindi, Tamil + English…): Munshi understands it and answers in the same mix. The app itself shows in the language picked on the first page: English, हिन्दी, मराठी, தமிழ், বাংলা, ગુજરાતી, తెలుగు (extra languages translated once by Gemini and cached).
- **Live order list**: items appear ticked as you say them; untick, +/−, or pick from the price list and tap *Add*.
- **Type or photograph** a diary page / bill instead of speaking (Gemini Vision).

### 🤖 Agentic workflow (10 tools, real function calling)
`find_shop` → `lookup_products` → `prepare_entry` (again and again as the list grows) → `request_owner_approval` → `request_shopkeeper_confirmation` → `commit_entry` (+ `send_link_request`, `query_books`, `plan_route`, `cancel_entry`)
- **Shopkeeper's price list** (rate + discount per item) is used automatically; the shopkeeper can still change it when confirming, and Munshi tells the rep the final total.
- **Reorder nudges** from order history — *“Parle-G 7 din pehle 18 peti li thi (~2.6/din), ab tak khatam ho gaya hoga. 19 peti suggest karo.”*
- **Tomorrow's route**: *“Kal kahan jaana hai?”* → nearest-first plan from the godown (booked visits, udhaar, reorders, pending confirmations) with a mini map and a Gemini briefing.
- **Answers from the books** — *“Gupta ji ka kitna baaki hai?”*, *“aaj kitna cash aaya?”*.
- **Commits four backend actions** after verification: order book, ledger payment, visit calendar, receipt (with **UPI link + QR**, no gateway, no fees).

### 🛡️ Trust & human approval
- **Do-taraf haan**: the backend **blocks** `commit_entry` until the shopkeeper's yes is verified.
- **On-device voice match** + time and location stamp on every yes.
- **Malik's approval** when an order would cross a shop's credit limit.
- **Dispute proof**: play back the shopkeeper's own recorded *haan*.

### ✅ Both sides confirm, in short checklists
1. **Rep** builds the list (voice, typing, picker or a diary photo — all give the same tick list), unticks anything wrong, then says *“haan, confirm bhej do”* or taps Send. Only ticked items go.
2. **Shopkeeper** unticks what isn't available — by tap, by typing *“Bourbon nahi hai”*, or by a voice note — and confirms. The rep sees the strikes at once.
3. If the shopkeeper changed anything, the **rep gives the final OK** (tap or *“haan”*). No changes → saved straight away.
4. The mic stays on until the rep turns it off; if the connection drops, Munshi reconnects into the same conversation by itself.

### 💳 Payments, both sides
- The **rep** shows the UPI QR from their phone (*Collect*) and taps **Money received** — or confirms a payment the shopkeeper reported.
- The **shopkeeper** taps **I paid** (amount + UPI/cash); it shows as *waiting for rep* until the rep confirms. Every payment lands in the khata.

### 📒 Shopkeeper's khata
- Total due, orders and payments at a glance.
- Full history of **orders, payments and pending confirmations** with **filters** (All / Orders / Payments / Pending) and search; every entry links its receipt.
- **My items**: choose what you stock, set your rate and discount per item.

### 🌧️ Noisy counters & weak networks
- **Automatic noise detection** from the mic (no button): Munshi shows the level, turns on a **noise gate** between words (so background clatter isn't transcribed as random words), uses calmer turn-taking, and double-checks numbers when it's loud.
- **Voice reliability lab** — enrolled shopkeeper vs 8 impostor voices at 5 noise levels, adjustable threshold; when a voice reply is too noisy (SNR < 12 dB) Munshi asks for a tap instead.
- **Offline mode** — no signal? Entries are saved on the phone as voice notes and **auto-synced** when the signal returns.
- **Auto-retry** of confirmations when the shopkeeper's phone comes back online.

### 📊 Malik & Admin
- **Team sales** (per rep: shops, orders, sales, cash, waiting) and *who sold what*.
- Admin only: **live agent console** (every tool call, args, result, ms), **latency** (voice→voice p50/p90, tools, delivery, shopkeeper turnaround), **books**, **approvals**, **route**, **8 PM spoken summary**.

### ♿ Easy & accessible
- Big mic button, bottom navigation, **text size slider** on the first page, **Space** toggles the mic, screen-reader labels and live regions, visible focus, respects *reduced motion*.

---

## Architecture

```mermaid
flowchart LR
  subgraph Phone["📱 Rep's phone (Munshi PWA)"]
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

  subgraph Backend["🗂️ Books · Firebase Firestore (live sync)"]
    SHOPS["Shops · connections · price lists"]
    LEDGER["Ledger · orders · visits · receipts"]
    AUDIT["Audit trail · metrics · events"]
  end

  subgraph Shop["📲 Shopkeeper's Munshi app"]
    WA["Inbox → final price → Confirm / voice haan"]
    VM["On-device voice match<br/>+ time & location stamp"]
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
  participant S as Shopkeeper app
  Rep->>M: "Sharma ji, bees peti Parle-G, 12,500 cash…"
  M->>B: find_shop · lookup_products · prepare_entry
  M-->>Rep: read-back "…Theek hai?"
  Rep->>M: "Nahi, pachchees peti" (barge-in)
  M->>B: prepare_entry (v2)
  Rep->>M: "Haan"
  M->>S: request_shopkeeper_confirmation (in-app)
  S-->>S: final price · voice match · time stamp
  S->>M: verified yes (synced via Firestore)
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
src/backend/sync.ts    ← Firestore live sync between phones
api/gemini.ts          ← vision, reply-intent, summary, TTS (server)
src/agent/agent.ts     ← Munshi's instructions + tool declarations + router
src/backend/           ← mock books: shops, products, ledger, WhatsApp, guards
src/lib/live.ts        ← Gemini Live client (WebSocket, audio in/out, barge-in)
src/lib/speaker.ts     ← on-device voiceprint, noise mixer, SNR estimate
src/lib/offline.ts     ← offline voice-note queue + auto-sync
src/i18n.ts, strings.ts ← languages + app labels
src/lib/langdetect.ts  ← spoken-language detection
src/components/        ← login, rep app, shopkeeper app, owner console, voice lab, demo view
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
3. **Environment Variables** → `GEMINI_API_KEY` = your key, and `VITE_FIREBASE_CONFIG` = your Firebase web config as one line of JSON (for sync between phones). `ADMIN_PASSWORD` = your own admin password. Optional: `DEMO_PASSCODE` to keep strangers off your free quota.
4. **Deploy**.

The key lives only in Vercel's settings. `.env.local` is git-ignored.

## Demo script (2 minutes)

Open `/?demo` for the side-by-side view (rep phone · shopkeeper phone · admin view), or use two real phones.

1. First page: pick a language, slide the text size. **Rep** Ramesh logs in (90000 00001, OTP fills itself).
2. **Shops → Find shops** → search *Sitabuldi* → Deshmukh Kirana → **Send link request**. **Dukaandaar** (93730 11457) → **Accept**.
3. Rep → Munshi: *“Deshmukh ji ka order: bees peti Parle-G… aur teen peti Krackjack”* → the list fills while talking. Interrupt: *“nahi, pachchees”*. Pick one more item by hand → **Add**.
4. *“Bhej do.”* → the dukaandaar sees the ticked list, **unticks Krackjack**, says a **voice note** *“Krackjack kal aayega”* → the rep sees it struck off and the note.
5. Dukaandaar **Confirm** (or voice *haan*) → saved to the books, receipt + UPI QR in the khata.
6. **Malik** (90000 00009) → team sales: who sold what. **Admin** switch → agent console, latency, people & shops.

## Voice lab — honest numbers

The prototype voiceprint is MFCC-based with spectral-subtraction denoising, scored against a background model calibrated on 14 voices × 3 Hinglish phrases. Offline equal-error rate ≈ **12 % clean, ≈ 23 % at 10 dB SNR**, worse below. That's why voice is the **second** factor: the yes must come from the shopkeeper's registered WhatsApp number, it's GPS-checked, and when a reply is too noisy (SNR < 12 dB) Munshi asks for a tap instead. Production path: replace `embed()` in `src/lib/speaker.ts` with a neural speaker embedding (ECAPA-TDNN) — same interface.

## Roadmap

WhatsApp Cloud API webhooks · Google Sheets / Firestore books · neural speaker embeddings · real map routing · demand forecasting per shop.

---

<div align="center">Made with ❤️ in India by team <b>EchoMind</b></div>
