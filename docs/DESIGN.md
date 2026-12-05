# Design

## Principles
- **Phone first.** Every role uses the same phone-sized frame (max 480 px wide), bottom tab bar, header with name, role and Log out. Works on iPhone Safari (16 px inputs, safe-area padding, `100dvh`).
- **One clear action per card.** Big boxed buttons, one primary action (green for "yes / confirm / pay", marigold for "hear / play").
- **No clutter.** Empty states say what to do next. Admin tools are hidden. No demo data is pre-filled.
- **Same words everywhere.** Status labels come from one table (`STATUS_LABEL` / `STATUS_KEY` in `src/components/ui.tsx`).

## Visual language (Rajasthani touch, kept light)
| Token | Value | Use |
|---|---|---|
| Indigo | `#1D1B3A` | Text, selected chips |
| Marigold | `#E8871E` | Mic, play button, highlights |
| Terracotta | `#B5523B` | Native name, active tab, badges |
| Sand | `#FBF4E6` | App background |
| Success | `#1F8A5B` | Confirm / OK / Paid |
| Ledger red | `#C2412D` | Warnings, Log out, struck items |

- Header: faint bandhani dot pattern and a thin leheriya stripe under it.
- Section titles carry a small marigold star.
- Fonts: Fraunces (display), Manrope (body), Tiro Devanagari Hindi (native script).
- Buttons: 12 px radius, 1.5 px border, 2 px bottom shadow ("boxed").
- Branding lives in `brand.config.ts` (name, logo, colours, voice).

## Screens
**Login:** language, text size, "Who are you?" (Shopkeeper / Owner), login or sign up, OTP, optional demo accounts.

**One mic:** both apps have a single mic strip above the tabs, the same on every tab. There are no other mic buttons; typing in the Munshi tab connects Munshi by itself.

**Malik:** Munshi (chat on top, order list below it with a small "+ Pick an item" link, and one bottom bar: photo, type box and the mic) · Orders (stats incl. Paid to shops, At shop / Due / Paid with OK / Cancel and Pay buttons, today's summary: text shows in about 2 s, then the voice plays with a Stop button) · Shops (My shops, pay a shop, Find shops by area, name, phone number or item; a number that matches a shop sends the link request straight to that shopkeeper) · Khata (entries and proof) · Me (profile, company).

**Shopkeeper:** Inbox (payments to check: Received / Not received, link requests, orders waiting, recent orders) · Khata · My items (own price list) · My shop (UPI QR, linked maliks, shop details, map pin).


## Order list states shown to the malik
Malik → Shopkeeper → Saved (`HaanSteps`). Struck rows = shopkeeper can't supply; `~~60~~ 40` = shopkeeper changed quantity; dashed rows = special requests with the shop's answer.
