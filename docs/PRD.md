# Munshi — Product Requirements (PRD)

**Team:** EchoMind · **Event:** Hack2skill "Build with Google Gemini" · **Problem statement:** PS 02, voice-driven agentic workflow automation
**Status:** working prototype · **Demo due:** 6 Dec 2026

## 1. Problem
A distributor's field sales rep visits 20–30 kirana shops a day. Orders go into a pocket diary, cash onto slips, and everything is re-typed into WhatsApp at night and again in the office. Udhaar (credit) runs on memory, so disputes like "maine toh 12,500 diye the" have no proof on either side. The owner (malik) only sees the day's business the next morning.

## 2. Goal
Let the rep **speak** the order in any Indian language mix, and have it reach the books only after **every party agrees**: rep → malik → shopkeeper → rep's final OK. Payments are tracked per order until both sides mark them done.

## 3. Users
| Role | Who | Main job in Munshi |
|---|---|---|
| Sales rep | Field rep of a distributor | Talk to Munshi, build the order list, send it, pay for orders |
| Malik (owner) | Distributor / business owner | Approve every order, manage the team, see dues and the day's summary |
| Dukaandaar (shopkeeper) | Kirana shop owner | Accept link requests, check and correct orders, pay |

## 4. Core flows (all implemented)
1. **Sign up / log in** per role with mobile or email + OTP (prototype: OTP shown on screen and auto-filled).
2. **Team:** malik invites reps (several at once) or a rep finds a malik and sends a join request. A rep belongs to only one malik. "Joined" date is shown.
3. **Shop link:** rep finds a shop (by area, name or item, on a map) and sends a link request. The shopkeeper sees who is asking (name, phone, company, location) and accepts, denies or blocks. The shopkeeper sees a list of linked reps.
4. **Voice order:** rep talks; Munshi asks for the shop once, fills a ticked list live (peti or packet units, prices from that shop's own list), asks for missing quantities, answers "kya kya hai?" with categories and "atta hai kya?" with brands + prices, and turns anything outside the price list into a **special request**.
5. **Send:** only on an explicit "bhej do / confirm / send" or the Send button. The list goes to the **malik first**. The mic switches off after sending.
6. **Malik approval:** aggregated list of all team orders (to approve, at shop, payment due, paid). Malik can untick items, approve one or many, or reject.
7. **Shopkeeper check:** untick unavailable items, change price, answer special requests, or reply by text/voice ("60 nahi, 40 ho payega"), which changes the order itself.
8. **Rep final OK:** if the shopkeeper changed anything, the rep sees "60 → 40" and chooses OK / change list / cancel order. Then the entry is saved to the books with a receipt.
9. **Payment:** the rep or malik pays an order with "Pay ₹X" (UPI screen to the shopkeeper's UPI ID; demo pay in the prototype) or "Paid cash". The shopkeeper answers **Received / Not received**. Once received, the order shows Paid for the malik and the rep.
10. **Daily summary:** malik can hear today's summary in voice (Gemini text + Gemini TTS).

## 5. Non-goals (prototype)
- Real SMS OTP, real UPI settlement or payment-gateway webhooks.
- GST invoices, inventory across multiple warehouses.
- Native iOS/Android apps (Munshi is an installable PWA).

## 6. Requirements
- **Languages:** understand any mix (Hindi, English, Marathi, Tamil, Bengali, Gujarati, Telugu); UI language picker and text-size slider on the first page.
- **Noise:** usable at a busy counter (noise gate, barge-in, repeat-back of numbers in noisy places).
- **Continuity:** mic stays on with auto-reconnect; turns off after 2 minutes of silence or after sending.
- **Trust:** nothing reaches the books without the two-sided yes; every change is visible to all three roles.
- **Cost:** free tiers only (Gemini API free tier, OpenStreetMap, Firebase Spark when used, Vercel Hobby).

## 7. Success measures for the demo
- One spoken order goes rep → malik → shopkeeper → saved in under 2 minutes.
- Zero typing needed by the rep for a normal order.
- Shopkeeper counter-offer (qty change) is reflected for all three in real time.
