# Testing and QA

## Automatic checks

```bash
npm run build   # tsc --noEmit (strict types) + vite build
```

This must pass before every commit.

## End-to-end with Playwright

The full flow is tested with Playwright on the **demo page** (`/?demo`), where each phone frame keeps its own login and both share data, plus `/__sync` from `npm run dev`. A test script is not committed; the steps it covers are:

1. Malik and shopkeeper accounts exist and the shop is linked to the malik (link request → Accept).
2. Malik picks the shop in the Munshi tab, adds an item, presses **Send** → the order appears in the shopkeeper's Inbox (no approval step).
3. Shopkeeper presses **Confirm** → order is saved on both phones.
4. Or the shopkeeper writes "60 nahi, 40 hi ho payega" → the malik sees 60 struck, 40 shown, and presses **OK, chalega** (Orders tab or Munshi tab) → saved.
5. Malik presses **Paid cash** or **Pay** (mock UPI) in Orders → Due → shopkeeper sees **Received / Not received** → Received → the malik's order moves to **Paid**.
6. Shopkeeper sets a UPI ID → the malik's pay sheet uses it.
7. One mic (typed into the live session): shopkeeper "Parle-G 40 peti hi ho payega, Monaco nahi hai" → order changed to 40 and Monaco struck; "khata dikhao" → Khata tab. Malik on the Orders tab: "Apna Stores wala chalega" → saved; "Apna Stores ko cash de diya" → payment waiting for the shop; "khata kholo" → Khata tab. All passed.

Steps 2, 3 and 5 passed 3 runs in a row after the rep role was removed; steps 4, 6 and 7 were tested on their own earlier.

Tips:
- Restart clean: stop vite, delete `.munshi-sync.json`, start vite.
- Use exact role/name selectors; text like "Find shops" can appear twice.
- Wait about 2 s after an action for sync before checking another context.

## Gemini checks (typed in the Munshi chat)

| Say | Expect |
|---|---|
| "kya kya hai" | Categories only, no brand list |
| "atta hai kya" | Atta brands with prices |
| "meri dukaanein" | Linked shops by name |
| "10 kilo chocolate chahiye 6 din mein" | Added as a special request, not refused |

## Manual checklist (on a real phone)

- [ ] Mic starts, Munshi greets, barge-in stops playback
- [ ] Mic turns off after 2 min of silence and soon after sending
- [ ] GPS accuracy shown; "Fix on map" works
- [ ] Map tiles and area suggestions load
- [ ] "Open UPI app" opens a UPI app
- [ ] Voice "haan" confirmation and voice notes
- [ ] Hindi labels, text size slider
- [ ] Two real phones sync (needs Firebase)
- [ ] Layout fits a 390 px screen, no zoom on input focus

## Before the demo

Fresh data, both test accounts ready, earphones for barge-in, and a stable Wi-Fi or hotspot.
