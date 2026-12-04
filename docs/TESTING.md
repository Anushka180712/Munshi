# Testing and QA

## Automatic checks

```bash
npm run build   # tsc --noEmit (strict types) + vite build
```

This must pass before every commit.

## End-to-end with Playwright

The full flow was tested with Playwright using **three separate browser contexts** (each has its own localStorage, like three phones) against `npm run dev`, which shares data through `/__sync`. A test script is not committed; the steps it covered are:

1. Sign up a malik, a shopkeeper (with area) and a rep.
2. Rep sends a join request to the malik → malik accepts → rep shows "joined since".
3. Rep sends a link request to the shop → shop accepts → rep appears in the shop's My reps.
4. Rep builds an order of 60 and sends it → it appears in the malik's **Approve** list.
5. Malik approves → shopkeeper sees it → writes "60 nahi, 40 hi ho payega".
6. Order becomes `shop_verified` with 60 struck and 40 shown → rep presses **OK, chalega** → committed.
7. Rep presses Pay (mock UPI) → shopkeeper sees **Received / Not received** → Not received → rep sees it and pays cash → shopkeeper presses Received → Paid on all three phones.
8. Shopkeeper sets a UPI ID → the rep's pay sheet uses it.

Tips:
- Restart clean: stop vite, delete `.munshi-sync.json`, start vite.
- Use exact role/name selectors; text like "Find shops" can appear twice.
- Wait about 2 s after an action for sync before checking another context.

## Gemini checks (typed in the rep chat)

| Say | Expect |
|---|---|
| "kya kya hai" | Categories only, no brand list |
| "atta hai kya" | Atta brands with prices |
| "meri dukaanein" | Linked shops by name |
| "10 kilo chocolate chahiye 6 din mein" | Added as a special request, not refused |
| "bhej do" with no malik | Tells the rep to join a malik first |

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
