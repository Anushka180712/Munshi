<div align="center">

<img src="public/brand/logo.svg" width="84" alt="Munshi logo" />

# Munshi · मुंशी

### Bolo, aur hisaab ho gaya.

**A voice clerk for India's field sales reps — built on the Gemini Live API.**

Team **EchoMind** · Hack2skill *Build with Google Gemini* · **PS 02 — Voice-Driven Agentic Workflow Automation**

</div>

---

## The problem

A distributor's sales rep visits about 25 kirana shops a day. Orders go into a pocket diary, cash onto loose slips, and everything is typed into WhatsApp at night, then typed again in the office. Udhaar runs on memory, so *"maine toh 12,500 diye the"* becomes an argument with no proof on either side.

## The idea

**One app, three people.** The **rep**, the **dukaandaar** (shopkeeper) and the **malik** (owner) each sign up with a mobile number or email. The rep just talks:

> "Sharma ji, saath peti Parle-G, agle Tuesday phir aana."

Munshi finds the shop, writes the order list on screen while the rep is still talking, prices it from the shop's own price list, and reads it back. Then every order goes:

**Rep → Malik approves → Shopkeeper checks → Rep gives final OK → saved to the books**

If the shopkeeper writes *"60 nahi, 40 ho payega"*, the quantity changes everywhere and the rep gets **OK, chalega / Change list / Cancel order**.

## Features

- **Voice clerk (Gemini Live):** any mix of Hindi, English and regional languages, barge-in, 12 real tools. "Kya kya hai?" gives categories, "atta hai kya?" gives brands with prices. Items not in the list become special requests. Mic turns off after 2 min of silence and after sending.
- **Speak everywhere:** the malik and shopkeeper have a mic bar too: "Apna Stores wala approve karo", "haan, paise mil gaye".
- **Malik:** one aggregated order board (Approve · At shop · Due · Paid) with bulk approve, credit-limit warnings, team invites and join requests, khata, today's summary.
- **Shopkeeper:** untick what they can't supply, reply by text or voice note, confirm by tap or voice "haan", list of linked reps with remove/block.
- **Rep:** find shops on the map with accurate GPS (or fix on map), link requests, orders split into In progress / Payment due / Paid.
- **Payments:** the rep or malik pays an order (mock UPI to the shopkeeper's UPI ID, or cash); the shopkeeper presses Received / Not received; once received, the malik and rep see it as Paid.
- **Profiles:** everyone sets their own name, number, company and UPI ID. A rep works under one malik.
- **Phone first:** PWA, Hindi + English labels (others translated by Gemini), large text option, offline voice notes.

## Quick start

```bash
npm install
cp .env.example .env.local     # add GEMINI_API_KEY and ADMIN_PASSWORD
npm run dev -- --host localhost
```

Open http://localhost:5173/?demo to see the **rep, malik and dukaandaar side by side** on one screen. Each phone is the real app with its own login, and all three share the same data, so every change in the app shows up there too.

## Documentation

| Doc | About |
|---|---|
| [PRD](docs/PRD.md) | Problem, users, flows, requirements |
| [Design](docs/DESIGN.md) | Look and feel, screens per role |
| [Architecture](docs/ARCHITECTURE.md) | Layers, order flow, sync |
| [Database](docs/DATABASE.md) | Data model and order states |
| [AI](docs/AI.md) | Gemini Live, text tasks, model fallback, voice match |
| [Agents](docs/AGENTS.md) | Munshi's instructions and tools |
| [Setup](docs/SETUP.md) | Run, env vars, deploy on Vercel |
| [Feature development](docs/FEATURE_DEVELOPMENT.md) | Where code goes, rules |
| [Security](docs/SECURITY.md) | Login, key handling, prototype limits |
| [Integrations](docs/INTEGRATIONS.md) | Gemini, Firebase, maps, UPI, MCP note |
| [Testing](docs/TESTING.md) | Build, end-to-end flow, manual checklist |
| [Debugging](docs/DEBUGGING.md) | Common problems and fixes |

## Built with

Gemini Live API · Gemini Flash / Flash-Lite / TTS · React + Vite + TypeScript · Leaflet + OpenStreetMap · Firebase Firestore (optional) · Vercel

---

<div align="center">Made in India by team <b>EchoMind</b></div>
