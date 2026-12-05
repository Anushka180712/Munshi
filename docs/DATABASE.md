# Data model

Munshi keeps one `State` object (`src/backend/store.ts`). It is saved to localStorage under `munshi-state-v8` and the shared part is synced (see [ARCHITECTURE.md](ARCHITECTURE.md#sync-model)). Older keys (`v0`–`v7`) are deleted on load.

There is no SQL database. In production the same collections map one-to-one to Firestore documents.

## Shared collections

| Key | What it holds | Key fields |
|---|---|---|
| `users` | Everyone who signed up | `id`, `role` (owner / shop / admin; `rep` is legacy), `name`, `phone` or `email`, `shopId` (shopkeeper), `company` (malik), `upiId` |
| `shops` | Kirana shops | `id`, `name`, `owner`, `area`, `phone`, `gps`, `pinned`, `balance` (udhaar), `creditLimit`, `aliases`, `catalog[]` (shop's own rate + discount per SKU) |
| `links` | Malik ↔ shop connection | `repId` (the malik's user id; the field name is historical), `shopId`, `status` (pending / connected / denied / blocked / removed), `requestedBy`, `from` (where the request was sent from) |
| `products` | Price list | `sku`, `name`, `brand`, `category`, `aliases`, `packsPerPeti`, `ratePerPeti`, `stockPeti` |
| `drafts` | Orders in progress | see below |
| `orders` | Committed orders | `draftId`, `shopId`, `items`, `total` |
| `ledger` | Khata entries | `shopId`, `type` (sale / payment), `amount`, `mode`, `balanceAfter`, `ref` |
| `payments` | Payments for orders | `shopId`, `amount`, `mode`, `status` (claimed / received / rejected), `by` (malik), `repId`, `draftId` |
| `visits` | Next visit bookings | `shopId`, `date`, `label` |
| `receipts` | Receipt text + UPI link | `shopId`, `text`, `upi` |
| `voiceprints` | Shopkeeper voice sample (numbers only, no audio) | `shopId`, `vector`, `enrolledAt` |
| `voiceNotes` | Short voice notes in order chats | `mime`, `b64` |
| `repEvents` | Messages Munshi speaks to the malik ("shop ne confirm kiya") | `repId`, `text` |
| `timeline`, `metrics` | Audit trail and latency numbers | `kind`, `ms`, `label` |
| `offlineQueue` | Voice notes recorded without signal | `status` (queued → synced) |
| `route`, `ownerSummary`, `waRetries` | Last route plan, daily summary, retry counters | |

## Draft (order) lifecycle

```
draft ─malik sends─▶ awaiting_shopkeeper
                              │
                 ┌────────────┼─────────────┐
                 ▼            ▼             ▼
             confirmed   shop_verified    disputed
                 │       (qty changed)
                 │            │ malik "OK" (or Cancel → cancelled)
                 └──▶ committed ◀┘
```

`owner_approval` still exists in the code for old rep-sent orders but is no longer used.

Important `Draft` fields: `items[]` (`qty`, `unit` peti/packet, `rate`, `off` = malik unticked, `unavailable` = shop unticked, `askedQty` = original qty when the shop changed it), `requests[]` (special requests not in the price list), `messages[]` (rep / shop / malik chat), `ownerApproval`, `confirmation` (tap / voice / note, GPS, speaker score), `orderTotal`, `prevBalance`, `newBalance`.

## Payment state per order

`orderPay(draft)` in `api.ts` returns `{ due, status }`:
- `unpaid`: no payment with this `draftId`
- `claimed`: the malik pressed Pay (UPI) or Paid cash; waiting for the shopkeeper
- `rejected`: the shopkeeper pressed Not received; the malik can pay again
- `received`: the shopkeeper pressed Received; written to the ledger and shown as Paid to the malik

## Device-only keys

`session`, `settings` (language, text size, noise), `live` (mic state), `transcript`, `activeDraftId`, `focusShopId`, `noise`, `syncStatus`, `myGps`.

## Fresh start

Initial state has no users, shops or links, only the product price list. To wipe everything in dev: stop the dev server, delete `.munshi-sync.json`, start again, and clear the site's localStorage.
