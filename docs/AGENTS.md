# Munshi agent

The agent is Gemini Live plus a tool router (`src/agent/agent.ts`). The model talks to the malik; every action goes through a declared tool that calls `src/backend/api.ts`.

## Instructions (summary)

Built per session from the logged-in malik, their company and their linked shops. (The prompt calls the speaker "the rep" internally; it is the malik.) Key rules:

- Speak short, in the malik's language. If interrupted, stop and listen.
- "Kya kya hai?" → list **categories** only (biscuits, namkeen, atta…). "Atta hai kya?" → list brands with prices.
- Ask for the quantity when it is missing. Peti and packet are both understood.
- Never refuse an item that is not in the list: add it as a special request for the shopkeeper.
- Credit limit is a heads-up only.
- Orders go straight to the shopkeeper.
- Read the list back before sending. Send only on a clear "bhej do" / "send" / "confirm".

## Tools

| Tool | Calls | What it does |
|---|---|---|
| `find_shop` | `api.findShop` | Finds a linked shop by name, owner or area; uses the phone's GPS to break ties |
| `my_shops` | `api.myShops` | Speaks the malik's linked shops |
| `lookup_products` | `api.lookupProducts` | Matches spoken item names to SKUs |
| `browse_catalog` | `api.browseCatalog` | Empty query → categories; with a query → brands and prices |
| `prepare_entry` | `api.prepareEntry` | Builds or updates the draft (items, payment, next visit); returns totals and an over-credit warning |
| `add_special_request` | `api.addSpecialRequest` | Adds an item that is not in the price list |
| `request_shopkeeper_confirmation` | `api.sendOrder` | Sends the order straight to the shopkeeper's app, then mutes the mic soon after |
| `commit_entry` | `api.commitEntry` | Saves to the books, only after the two-sided yes |
| `cancel_entry` | `api.cancelEntry` | Cancels the current draft |
| `query_books` | `api.queryBooks` | Balance, last order, dues for a shop |
| `plan_route` | `api.planRoute` | Orders the day's shops by distance and due visits |
| `send_link_request` | `api.requestLink` | Asks a shop to connect with the malik |

## One mic for the whole app

A floating mic (`src/components/LiveMic.tsx`) sits on every screen of both apps. The same Gemini Live session keeps running when the tab changes. `instructionFor()` and `toolsFor()` in `agent.ts` pick the instructions and tools by role.

Extra malik tools: `open_tab` (munshi, orders, shops, khata, me), `my_orders` (needs final OK, at shop, payment due), `my_payments` (still to pay, paid and waiting for the shop's Received, confirmed), `pay_order` (cash or UPI). The malik pays shops, so Munshi never tells the malik a payment "came". "Chalega" on a changed order calls `commit_entry`; "cancel" calls `cancel_entry`.

Shopkeeper tools:

| Tool | What it does |
|---|---|
| `list_waiting` | New orders, payments to confirm, link requests |
| `confirm_order` | Yes to an order as it is |
| `change_order` | New quantities and items they cannot give ("Parle-G 40 hi ho payega, Monaco nahi hai"); the malik then gives the final OK |
| `reject_order` | No to the whole order, with a reason |
| `note_order` | A note to the malik without changing the order |
| `answer_payment` | Money received or not |
| `answer_link` | Accept or deny a malik's link request |
| `open_tab` | inbox, khata, items, me |
| `my_khata` | Total due and recent khata lines |
| `set_item` | Add an item, or change its stock, own price, company rate or discount % |

### Price and discount by voice

The business can agree a price or a % discount while ordering (`prepare_entry` takes `rate_per_peti` and `discount_pct`). The shop can confirm with its own price or a discount (`confirm_order` takes `prices` and `discount_pct`); a changed price goes back to the business for the final OK. Munshi never re-asks something already said ("10 packet biscuit" then "Parle-G" is 10 packets of Parle-G).

### Several things at once

Both mics accept one sentence with several asks ("confirm kar do aur paise mil gaye", "Parle-G ka rate 560 aur stock 50 peti", "OK kar do aur uska cash de diya"). Munshi runs one tool after another in the order said, answers in one line, asks only about the unclear part, and never skips a part silently. "Uska/iska" after an OK pays that same order.

When a new order, payment or link request reaches the shopkeeper while the mic is on, the app tells Munshi, and Munshi says it.

## Events back to the agent

When something happens on another phone (shop confirmed, shop changed quantity, payment received), `api.ts` adds a `repEvents` entry. The malik's phone reads it and Munshi says it, for example "Shop ne 40 bola, chalega?".

## Adding a tool

1. Add the declaration to `toolDeclarations` in `agent.ts` (name, description, parameters).
2. Add a `case` in the router that calls a function in `api.ts`. Keep the business rule in `api.ts`, not in the agent.
3. Mention when to use it in the instructions, in one line.
4. Test it with a typed message in the Munshi chat, then by voice.
