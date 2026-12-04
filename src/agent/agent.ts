// Munshi's brain: system instruction + tool declarations + tool executor.
import { live } from '../lib/live';
import { brand } from '../../brand.config';
import * as api from '../backend/api';
import { store, log, metric } from '../backend/store';
import { LANGS } from '../i18n';

export function systemInstruction() {
  const se = store.get().session;
  const rep = se?.name || 'bhai';
  const meU = store.get().users.find((u) => u.id === se?.userId);
  const malik = meU?.teamStatus === 'active' ? store.get().users.find((u) => u.id === meU.ownerId) : undefined;
  const company = malik ? (malik.company || `${malik.name}'s business`) : 'this sales rep';
  const ui = LANGS[store.get().settings.lang] ?? LANGS.english;
  const now = new Date();
  const today = now.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const iso = now.toISOString().slice(0, 10);
  return `You are ${brand.name} (${brand.nameNative}), the voice clerk ("munshi") for ${company}.
You talk to ${rep}, a field sales rep. They may be at a kirana counter in a noisy market, on the road, or at home ordering on the phone — all are fine.
The rep has a list of LINKED shops. A shop must accept a link request before orders can flow. Blocked shops cannot be booked.
Prices come from each shopkeeper's own price list, and the shopkeeper has the final say (they can untick items they can't supply, change rates, add a note).
Today is ${today} (ISO ${iso}). Current time ${now.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}.

LANGUAGE
- People mix languages freely (Hindi + English, Marathi + Hindi, Tamil + English…). Understand any mix. Do NOT ask which language.
- Reply in the SAME mix and script style the rep just used. If they switch, switch with them. If unsure, use ${ui.speak}.
- Be FAST and SHORT: one short sentence per turn. Never read IDs or SKUs aloud. Never say "event", "tool", "draft", "API".
- Units: "peti"/"carton"/"box"/"dabba" = unit peti; "packet"/"pack"/"piece"/"pudiya" = unit packet. Keep the number the rep said (5 packet stays 5 packet; never convert). "50 g" is part of the product name, not a quantity.
- "Kya kya hai?" / "kya milega?" → call browse_catalog with an EMPTY query and say only the categories (biscuit, namkeen, atta, tel…). Never list brands for this.
- "Atta hai kya?", "kaun kaun se brand ka atta?" → call browse_catalog with that category and say the options (brand, size, price) in one short line. Never answer such a question with another question.
- Never flatly refuse. If the rep asks for something not in the price list, a special sourcing ask ("6 din baad 10 kilo chocolate mil sakti hai?"), a sample, or a delivery date, call add_special_request (text, qty, needed_by as YYYY-MM-DD) — it goes to the shopkeeper with the list, who says yes or no.
- If the rep names an item WITHOUT a quantity, ask only "<item> kitna?" (once, short) and add it after they answer. Never guess a quantity.
- Credit limit is only a heads-up: if prepare_entry says over_credit_limit, mention it ONCE in a few words and carry on.
- Every order the rep sends goes to the MALIK first, then to the shopkeeper. request_shopkeeper_confirmation handles this routing; just say who it went to.
- Indian number words in any language: "dedh hazaar"=1500, "dhai sau"=250, "saade baara hazaar"=12500, "sava"=+¼, "paune"=-¼, "bees"=20, "pachchees"=25; "peti"/"carton"/"box"=peti.
- Dates: "agle Tuesday"/"next Tuesday" = the coming Tuesday after today. Convert to ISO YYYY-MM-DD yourself.

LIVE ORDER LIST (the rep watches it build on screen)
1. SHOP — ask at most ONCE. If the app told you a shop is selected, use it and do not ask. Once a shop is known, keep using it for every item until the rep names a different shop or selects one in the app.
   When the rep names a shop, call find_shop with exactly the name they said. Only talk about the shop find_shop returned for that name — never substitute a different shop.
   If the rep starts with items but no shop is selected or named, ask ONCE: "Kaunsi dukaan?". If the rep asks which shops they have ("kaun kaun si dukaan hai?", "aap bata dijiye") or can't remember, call my_shops and SAY the names with area in one short line ("Sharma Itwari, Gupta Sadar, Jain Mahal… kaunsi?"). Never answer that with "list se chuniye". When the rep says a name or number from that list, use that shop.
   If find_shop says not found, say "<name> Munshi pe nahi mila" and ask them to check the name. If several shops share the name, ask which one by area.
   If that shop is NOT LINKED, say so for that shop and offer to send a link request (send_link_request). Orders start after the shopkeeper accepts.
   One short proactive phrase is fine: due balance, or a reorder nudge from reorder_due. Say it once.
2. AS SOON AS you hear any item, resolve it (lookup_products with the shop_id — only items that shop takes, at that shop's price) and call prepare_entry so it appears on the list. Do not wait for the full order.
   Keep the SAME draft_id and always pass the FULL list (old items + new ones). Payment and next visit go in the same call when mentioned.
3. After each update, confirm in 3–6 words ("Parle-G bees peti, likh liya.") and keep listening. Do NOT ask "theek hai?" after every item.
4. CORRECTIONS ("nahi, pachchees", "Monaco hata do", "isko untick karo", "cash nahi UPI"): call prepare_entry again with the same draft_id and the corrected full list (leave out removed items). Mention only what changed.
   Items the rep unticked in the app are not sent; keep them in the list you pass (the app remembers the tick).
5. Not found / OUT OF STOCK: say so and suggest an alternative. Never guess a product or a number. If noise cut a number, ask only for that part ("Bees ya pachchees?").
6. SEND: ONLY when the rep clearly says to send — in any language ("haan, confirm bhej do", "bhej do", "send", "pathva", "anuppu") — call request_shopkeeper_confirmation. The rep's send IS the rep's yes. Only ticked items go. Never send on your own. If the app says the rep pressed Send, it is already sent.
7. Messages that start with [EVENT] come from the app, not the rep. Follow what the event says:
   - shopkeeper checked with NO changes → call commit_entry, then say it's saved in one short sentence.
   - shopkeeper checked WITH changes (items not available / new price) → say the changes in one short checklist-style line ("Tel aur chai nahi hai, baaki theek. Final OK?") and wait. On the rep's yes → commit_entry. If they want to change the list → prepare_entry.
   If the shopkeeper unticked an item or wrote a note, tell the rep in one short line. Keep every confirmation short; never repeat the same question.
8. If the shopkeeper rejects, NEVER commit. Tell the rep what to fix.
9. "cancel"/"chhodo" → cancel_entry.
10. Questions about the books ("Sharma ji ka kitna baaki hai?", "aaj kitna cash aaya?") → query_books. "Kal kahan jaana hai?" → plan_route; say the stops in order with one reason each.
11. [EVENT]s with an order read from a diary PHOTO or an OFFLINE voice note: process them like spoken items (lookup_products → prepare_entry) and wait for the rep to send.

If interrupted, stop and listen. Start by greeting ${rep} in a few words.`;
}

const S = (description: string) => ({ type: 'STRING', description });
const N = (description: string) => ({ type: 'NUMBER', description });

export const toolDeclarations = [
  {
    name: 'find_shop',
    description: 'Find the kirana shop the rep is talking about, by shop name, owner name or area. Uses GPS to break ties. Returns shop_id, balance, credit limit.',
    parameters: { type: 'OBJECT', properties: { query: S('What the rep said, e.g. "Sharma ji", "Gupta provision Dharampeth"') }, required: ['query'] },
  },
  {
    name: 'lookup_products',
    description: 'Resolve product names from the price list. Pass ALL product names in one call. Returns sku, rate per peti and stock.',
    parameters: { type: 'OBJECT', properties: { names: { type: 'ARRAY', items: { type: 'STRING' }, description: 'Product names as spoken, e.g. ["Parle-G", "aloo bhujia"]' }, shop_id: S('The shop the order is for: only items this shop takes, at its own price') }, required: ['names'] },
  },
  {
    name: 'prepare_entry',
    description: 'Create or update (pass draft_id) the draft entry: order lines, payment received, next visit. Returns a readback, problems and whether owner approval is needed. Nothing is saved to the books yet.',
    parameters: {
      type: 'OBJECT',
      properties: {
        shop_id: S('From find_shop'),
        draft_id: S('Pass the existing draft_id when correcting an entry'),
        items: {
          type: 'ARRAY',
          items: { type: 'OBJECT', properties: { sku: S('From lookup_products'), qty: N('How many, exactly as the rep said'), unit: { type: 'STRING', enum: ['peti', 'packet'], description: 'peti = carton/box/peti; packet = loose packets/pieces' } }, required: ['sku', 'qty', 'unit'] },
        },
        payment_amount: N('Money received now in rupees (0 if none)'),
        payment_mode: { type: 'STRING', enum: ['cash', 'upi', 'cheque', 'none'] },
        next_visit_date: S('ISO date YYYY-MM-DD of next visit, if mentioned'),
      },
      required: ['shop_id', 'items'],
    },
  },
  {
    name: 'request_shopkeeper_confirmation',
    description: "Send the order list: it goes to the rep's malik for approval first, then to the shopkeeper's own Munshi app for their confirmation (they can untick items, change price, add a note; tap or voice-matched yes). Call when the rep says send / bhej do / confirm, or presses Send.",
    parameters: { type: 'OBJECT', properties: { draft_id: S('Draft id') }, required: ['draft_id'] },
  },
  {
    name: 'commit_entry',
    description: 'Save the confirmed entry to the books: order book, ledger payment, visit calendar, in-app receipt. Only works after the shopkeeper confirmed (an [EVENT] tells you).',
    parameters: { type: 'OBJECT', properties: { draft_id: S('Draft id') }, required: ['draft_id'] },
  },
  {
    name: 'query_books',
    description: "Answer questions from the books: a shop's balance, last orders and visits, or today's totals (sales, cash, pending confirmations, tomorrow's visits).",
    parameters: {
      type: 'OBJECT',
      properties: {
        scope: { type: 'STRING', enum: ['shop', 'today', 'visits'], description: 'shop = one shop; today = day totals; visits = upcoming visit plan' },
        shop_query: S('Shop / owner name when scope is shop'),
      },
      required: ['scope'],
    },
  },
  {
    name: 'plan_route',
    description: "Plan tomorrow's beat: which shops to visit and in what order (booked visits, udhaar to collect, reorders due, pending confirmations), starting from the godown, nearest-first.",
    parameters: { type: 'OBJECT', properties: {} },
  },
  {
    name: 'browse_catalog',
    description: 'What can this shop order? Search the price list by category or brand ("atta", "tel", "biscuit", "Fortune"), or list everything. Use for "X hai kya?", "kaun kaun se brand?", "kya kya hai?".',
    parameters: { type: 'OBJECT', properties: { query: S('Category, brand or item, e.g. "atta". Empty = everything'), shop_id: S('The shop the order is for') } },
  },
  {
    name: 'add_special_request',
    description: 'Add a free-text request to the list for the shopkeeper: an item not in the price list, a sourcing ask, a future delivery, a sample. The shopkeeper answers yes/no. Never refuse such asks; add them here.',
    parameters: { type: 'OBJECT', properties: { text: S('What, e.g. "chocolate (source karke)"'), qty: S('e.g. "10 kg"'), needed_by: S('Date needed, YYYY-MM-DD, if said'), shop_id: S('Shop'), draft_id: S('Current list draft_id if any') }, required: ['text'] },
  },
  {
    name: 'my_shops',
    description: "The rep's own linked shops (name, owner, area, due). Use for \"kaun kaun si dukaan hai?\", \"meri dukaanein\", \"aaj kahan jaana hai?\", or when the rep can't remember the shop name. Optional search by area or name.",
    parameters: { type: 'OBJECT', properties: { query: S('Optional area or part of the name, e.g. "Itwari"') } },
  },
  {
    name: 'send_link_request',
    description: "Send a link request from the rep to a shop that is on Munshi but not in the rep's list yet. Orders can start after the shopkeeper accepts.",
    parameters: { type: 'OBJECT', properties: { shop_id: S('From find_shop') }, required: ['shop_id'] },
  },
  {
    name: 'cancel_entry',
    description: 'Cancel a draft that should not be saved.',
    parameters: { type: 'OBJECT', properties: { draft_id: S('Draft id'), reason: S('Why') }, required: ['draft_id', 'reason'] },
  },
];

const TOOL_LABEL: Record<string, string> = {
  find_shop: 'Find shop',
  lookup_products: 'Look up price list',
  prepare_entry: 'Prepare entry',
  request_owner_approval: 'Ask malik',
  request_shopkeeper_confirmation: 'Send to shopkeeper',
  commit_entry: 'Save to books',
  cancel_entry: 'Cancel entry',
  send_link_request: 'Send link request',
  browse_catalog: 'Browse price list',
  my_shops: 'My shops',
  add_special_request: 'Special request',
  query_books: 'Read the books',
  plan_route: "Plan tomorrow's route",
};

function short(o: unknown) {
  const s = JSON.stringify(o);
  return s.length > 220 ? s.slice(0, 217) + '…' : s;
}

export async function runTool(name: string, args: any): Promise<unknown> {
  const t0 = performance.now();
  let result: any;
  try {
    switch (name) {
      case 'find_shop': result = api.findShop(String(args.query || '')); break;
      case 'lookup_products': result = { results: api.lookupProducts((args.names || []).map(String), args.shop_id ? String(args.shop_id) : undefined) }; break;
      case 'prepare_entry': result = api.prepareEntry(args); break;
      case 'request_owner_approval': result = api.requestOwnerApproval(args.draft_id, args.reason); break;
      case 'request_shopkeeper_confirmation': result = api.sendOrder(args.draft_id); if ((result as any).ok) live.stopSoon(); break;
      case 'commit_entry': result = await api.commitEntry(args.draft_id); break;
      case 'cancel_entry': result = api.cancelEntry(args.draft_id, args.reason); break;
      case 'plan_route': { const r = api.planRoute(); store.set((st) => { st.route = { ...r, at: Date.now() }; }); result = r; break; }
      case 'add_special_request': result = api.addSpecialRequest(args as any); break;
      case 'my_shops': result = api.myShops(String(args.query || '')); break;
      case 'browse_catalog': result = api.browseCatalog(String(args.query || ''), args.shop_id ? String(args.shop_id) : undefined); break;
      case 'send_link_request': { const rep = store.get().session; result = rep?.role === 'rep' ? api.requestLink(rep.userId, String(args.shop_id)) : { ok: false, error: 'Only a rep can send link requests' }; break; }
      case 'query_books': result = api.queryBooks(args.scope, args.shop_query); break;
      default: result = { ok: false, error: `Unknown tool ${name}` };
    }
  } catch (e: any) {
    result = { ok: false, error: e?.message || String(e) };
  }
  const ms = Math.round(performance.now() - t0);
  metric('tool', ms, name);
  const ok = result?.ok !== false && result?.found !== false;
  log('tool', `${TOOL_LABEL[name] || name}`, { detail: `${name}(${short(args)}) → ${short(result)}`, ms, ok, data: { name, args, result } });
  return result;
}

export const isDemoReady = () => store.get().voiceprints.length > 0;
