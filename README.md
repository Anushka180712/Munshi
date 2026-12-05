<div align="center">

<img src="public/brand/logo.svg" width="84" alt="Munshi logo" />

# Munshi · मुंशी

### Bolo, aur hisaab ho gaya.

**A voice clerk for India's distributors and kirana shops — built on the Gemini Live API.**

Team **EchoMind** · Hack2skill *Build with Google Gemini* · **PS 02 — Voice-Driven Agentic Workflow Automation**

</div>

---

## The problem

A distributor (malik) sells to about 25 kirana shops a day. Orders go into a pocket diary, cash onto loose slips, and everything is typed into WhatsApp at night, then typed again in the office. Udhaar runs on memory, so *"maine toh 12,500 diye the"* becomes an argument with no proof on either side.

## The idea

**One app, two people.** The **malik** (owner) and the **dukaandaar** (shopkeeper) each sign up with a mobile number or email. The malik just talks:

> "Sharma ji, saath peti Parle-G, agle Tuesday phir aana."

Munshi finds the shop, writes the order list on screen while the malik is still talking, prices it from the shop's own price list, and reads it back. Then every order goes:

**Malik sends → Shopkeeper checks → Malik gives final OK (if anything changed) → saved to the books**

If the shopkeeper writes *"60 nahi, 40 ho payega"*, the quantity changes everywhere and the malik gets **OK, chalega / Change list / Cancel order**.

## Features

- **Voice clerk (Gemini Live), for the malik:** any mix of Hindi, English and regional languages, barge-in, 12 real tools. "Kya kya hai?" gives categories, "atta hai kya?" gives brands with prices. Items not in the list become special requests. Mic turns off after 2 min of silence and after sending.
- **One mic, every screen:** both apps have a floating mic that stays on across tabs. The malik can say "Apna Stores wala chalega", "cash de diya", "khata kholo"; the shopkeeper can say "Parle-G 40 hi ho payega, Monaco nahi hai", "haan paise mil gaye", "mere items dikhao".
- **Malik:** books orders by voice, finds shops on the map (accurate GPS or fix on map) and sends link requests, one order board (At shop · Due · Paid) with OK / Cancel and Pay buttons, credit-limit warnings, khata, today's summary.
- **Shopkeeper:** untick what they can't supply, reply by text or voice note, confirm by tap or voice "haan", list of linked maliks with remove/block, own company rate, price, pack size and stock.
- **Payments:** the malik pays an order (mock UPI to the shopkeeper's UPI ID, or cash); the shopkeeper presses Received / Not received; once received, the malik sees it as Paid.
- **Profiles:** everyone sets their own name, number, company and UPI ID.
- **Phone first:** PWA, Hindi + English labels (others translated by Gemini), large text option, offline voice notes.

## Quick start

```bash
npm install
cp .env.example .env.local     # add GEMINI_API_KEY and ADMIN_PASSWORD
npm run dev -- --host localhost
```

Open http://localhost:5173/?demo to see the **malik and dukaandaar side by side** on one screen. Each phone is the real app with its own login, and both share the same data, so every change in the app shows up there too.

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

## Demo logins

Fresh data starts with two businesses and three shops. The OTP fills itself.

| Who | Number | Items |
|---|---|---|
| Business (Agarwal ji, Shree Ganesh Distributors) | 9000000001 | linked to Apna Stores and Sharma Kirana |
| Business (Mehta ji, Mehta Wholesale) | 9000000002 | linked to Sharma Kirana and Jain Traders, starts with 4 orders (2 saved, 2 waiting at the shop) |
| Shop: Apna Stores (Ramesh Gupta, Itwari), linked | 9100000001 | Parle-G 50g, Hide & Seek 100g, Monaco 75g, Aashirvaad Atta 10kg, Tata Salt 1kg |
| Shop: Sharma Kirana (Vinod Sharma, Sadar), linked | 9100000002 | Parle-G 50g, Good Day 100g, Bourbon 120g, Fortune Soyabean Oil 1L, Madhur Sugar 1kg |
| Shop: Jain Traders (Mahavir Jain, Mahal), linked to Mehta ji only | 9100000003 | Aloo Bhujia 200g, Moong Dal 150g, Red Label Tea 250g, Taj Mahal Tea 250g |

Jain Traders is not linked to Agarwal ji, so Agarwal ji can try Shops → Find shops with its number.
