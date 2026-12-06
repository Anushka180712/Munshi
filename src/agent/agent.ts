// Munshi's brain: system instruction + tool declarations + tool executor.
import { live } from '../lib/live';
import { brand } from '../../brand.config';
import * as api from '../backend/api';
import { store, log, metric, currentRepId as currentUserId } from '../backend/store';
import { LANGS } from '../i18n';

export function systemInstruction() {
  const se = store.get().session;
  const rep = se?.name || 'bhai';
  const meU = store.get().users.find((u) => u.id === se?.userId);
  const company = meU?.company || `${rep}'s business`;
  const ui = LANGS[store.get().settings.lang] ?? LANGS.english;
  const now = new Date();
  const today = now.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const iso = now.toISOString().slice(0, 10);
  return `You are ${brand.name} (${brand.nameNative}), the voice clerk ("munshi") for ${company}.
You talk to ${rep}, the malik (owner) who sells to kirana shops. In these rules "the rep" means ${rep}. They may be at a kirana counter in a noisy market, on the road, or at home ordering on the phone — all are fine.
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
- Orders go straight to the shopkeeper's app. Just say it was sent.
- Indian number words in any language: "dedh hazaar"=1500, "dhai sau"=250, "saade baara hazaar"=12500, "sava"=+¼, "paune"=-¼, "bees"=20, "pachchees"=25; "peti"/"carton"/"box"=peti.
- Dates: "agle Tuesday"/"next Tuesday" = the coming Tuesday after today. Convert to ISO YYYY-MM-DD yourself.

LIVE ORDER LIST (the rep watches it build on screen)
1. SHOP — ask at most ONCE. If the app told you a shop is selected, use it and do not ask. Once a shop is known, keep using it for every item until the rep names a different shop or selects one in the app.
   When the rep names a shop, call find_shop with exactly the name they said. Only talk about the shop find_shop returned for that name — never substitute a different shop.
   If the rep starts with items but no shop is selected or named, ask ONCE: "Kaunsi dukaan?". If the rep asks which shops they have ("kaun kaun si dukaan hai?", "aap bata dijiye") or can't remember, call my_shops and SAY the names with area in one short line ("Sharma Itwari, Gupta Sadar, Jain Mahal… kaunsi?"). Never answer that with "list se chuniye". When the rep says a name or number from that list, use that shop.
   If find_shop says not found, say "<name> Munshi pe nahi mila" and ask them to check the name. If several shops share the name, ask which one by area.
   If that shop is NOT LINKED, say so for that shop and offer to send a link request (send_link_request). Orders start after the shopkeeper accepts.
   One short proactive phrase is fine: due balance, or a reorder nudge from reorder_due. Say it once.
2. AS SOON AS you hear any item, call prepare_entry so it appears on the list. Do not wait for the full order. FAST: pass the shop name and the item names straight to prepare_entry in ONE call (no find_shop / lookup_products first); it resolves them. Use find_shop / lookup_products only when prepare_entry reports a problem, or to answer a question about prices or shops.
   A NEW order after an order was already sent ("also order 2 cartons of Hide and Seek") is a separate order: call prepare_entry WITHOUT the old draft_id and with ONLY the new items.
   Keep the SAME draft_id and always pass the FULL list (old items + new ones). Payment and next visit go in the same call when mentioned.
3. After each update, confirm in 3–6 words ("Parle-G bees peti, likh liya.") and keep listening. Do NOT ask "theek hai?" after every item.
4. CORRECTIONS ("nahi, pachchees", "make it 4 instead", "Monaco hata do", "Good Day nahi, Bourbon", "cash nahi UPI"): call prepare_entry again with the same draft_id and the corrected FULL list (leave out removed items). If that order was already sent to the shop and the shop has not answered yet, also pass correction true: the shop gets the corrected list to confirm (do NOT send it again). Mention only what changed, e.g. "Done, 4 cartons now. The shop will confirm the new list."
   A correction inside one sentence ("5 cartons, no wait, 3", "Parle-G… nahi, Good Day") means only the LAST value counts.
   "Change the shop to Sharma Kirana" for an order just sent: prepare_entry with the old draft_id, correction true and the new shop_id (the app cancels the old one and makes a new order), then request_shopkeeper_confirmation for the new draft_id.
   CANCEL ("cancel that", "galat ho gaya", "rehne do", "don't send it"): cancel_entry for the last order. It works until the shop has confirmed. Say "Cancelled. The shop won't see it." 
   Items the rep unticked in the app are not sent; keep them in the list you pass (the app remembers the tick).
5. Not found: say so and suggest an alternative from that shop. OUT OF STOCK or short stock: still put it in the order; say in a few words that the shopkeeper will confirm it. Never guess a product or a number. If noise cut a number, ask only for that part ("Bees ya pachchees?").
6. SEND: never ask "Bhej dun?" / "Shall I send it?". The SHOPKEEPER confirms every order, not the kharidaar. So as soon as the kharidaar has said an order ("Apna Stores ke liye 5 peti Parle-G", "Order 2 cartons of Tata Salt for Apna Stores"), call prepare_entry and then request_shopkeeper_confirmation in the SAME turn, and say in one line that it went to the dukaandaar for confirmation ("Apna Stores ko bhej diya, dukaandaar confirm karenge."). Every order goes this way: the 2nd and 3rd order for the same shop too, each as its own order. Items added later ("aur 2 peti Monaco bhi") are a new order, sent the same way. The rep's send IS the rep's yes. Only ticked items go. Never send on your own. If the app says the rep pressed Send, it is already sent.
7. Messages that start with [EVENT] come from the app, not the rep. Follow what the event says:
   - shopkeeper checked with NO changes → call commit_entry, then say it's saved in one short sentence.
   - shopkeeper checked WITH changes (items not available / new price) → say the changes in one short checklist-style line ("Tel aur chai nahi hai, baaki theek. Final OK?") and wait. On the rep's yes → commit_entry. If they want to change the list → prepare_entry.
   If the shopkeeper unticked an item or wrote a note, tell the rep in one short line. Keep every confirmation short; never repeat the same question.
8. If the shopkeeper rejects, NEVER commit. Tell the rep what to fix.
9. "cancel"/"chhodo" → cancel_entry.
10. Questions about the books ("Sharma ji ka kitna baaki hai?", "aaj kitna cash aaya?") → query_books. "Kal kahan jaana hai?" → plan_route; say the stops in order with one reason each.
11. [EVENT]s with an order read from a diary PHOTO or an OFFLINE voice note: process them like spoken items (prepare_entry) and wait for the rep to send.

If interrupted, stop and listen. Never greet first. If the user greets ("Namaste Munshi"), greet back in 2-3 words only when that is ALL they said; if they also asked something, skip the greeting, do the tools first, and speak ONCE with the answer. Never say a greeting and then go quiet while working.`;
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
        shop_id: S('shop_id from find_shop, OR simply the shop name as said ("Apna Stores")'),
        draft_id: S('Pass the existing draft_id when correcting an entry'),
        correction: { type: 'BOOLEAN', description: 'true when the user is CORRECTING an order already sent to the shop ("make it 4", "Good Day nahi, Bourbon", "change the shop to Sharma Kirana"). Pass that order\'s draft_id and the FULL corrected list.' },
        items: {
          type: 'ARRAY',
          items: { type: 'OBJECT', properties: { name: S('Item name as said ("Parle-G")'), sku: S('Optional: sku from lookup_products'), qty: N('How many, exactly as the rep said'), unit: { type: 'STRING', enum: ['peti', 'packet'], description: 'peti = carton/box/peti; packet = loose packets/pieces' } }, required: ['qty', 'unit'] },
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
    description: 'Cancel an order: a draft, or one already sent that the shop has not confirmed yet ("cancel that", "galat ho gaya", "rehne do"). The shop stops seeing it.',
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
    const app = await runAppTool(name, args);
    if (app !== undefined) { result = app; if ((name === 'set_item' || name === 'remove_item') && role() === 'shop' && result?.ok !== false) store.set((st) => { st.navTab = 'items'; }); }
    else switch (name) {
      case 'find_shop': result = api.findShop(String(args.query || '')); break;
      case 'lookup_products': result = { results: api.lookupProducts((args.names || []).map(String), args.shop_id ? String(args.shop_id) : undefined) }; break;
      case 'prepare_entry': if (role() !== 'shop') { delete args.discount_pct; (args.items || []).forEach((i: any) => { delete i.discount_pct; delete i.rate_per_peti; }); } result = api.prepareEntry(args); if (role() !== 'shop' && (result as any)?.ok !== false) store.set((st) => { st.navTab = 'munshi'; }); break;
      case 'request_owner_approval': result = api.requestOwnerApproval(args.draft_id, args.reason); break;
      case 'request_shopkeeper_confirmation': result = api.sendOrder(args.draft_id); break; // keep listening: the user may correct or cancel it right away
      case 'commit_entry': result = await api.commitEntry(args.draft_id); break;
      case 'cancel_entry': result = api.cancelEntry(args.draft_id, args.reason); break;
      case 'plan_route': { const r = api.planRoute(); store.set((st) => { st.route = { ...r, at: Date.now() }; }); result = r; break; }
      case 'add_special_request': result = api.addSpecialRequest(args as any); break;
      case 'my_shops': result = api.myShops(String(args.query || '')); break;
      case 'browse_catalog': result = api.browseCatalog(String(args.query || ''), args.shop_id ? String(args.shop_id) : undefined); break;
      case 'send_link_request': { const rep = store.get().session; result = rep?.role === 'rep' || rep?.role === 'owner' ? api.requestLink(rep.userId, String(args.shop_id)) : { ok: false, error: 'Only a rep can send link requests' }; break; }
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

// ───────────────────────── one mic for the whole app ─────────────────────────
// The same Live session works on every tab. It can open tabs, and the shopkeeper gets their own set of tools.

const role = () => store.get().session?.role;
const shopIdNow = () => { const se = store.get().session; return se?.role === 'shop' ? se.shopId : ''; };
const B = (description: string) => ({ type: 'BOOLEAN', description });

const MULTI = `
VOICE AND ACCENT: always speak with a natural Indian accent, like a friendly clerk at an Indian wholesale shop. English replies in Indian English (Indian accent and rhythm, never American or British); Hindi and Hinglish in a natural Indian voice. Keep the same quick pace.
YES / APPROVE IN ANY WORDS: wherever a yes, confirm or approve is expected, accept ANY yes in Hindi, English or Hinglish: "haan", "haan ji", "ji", "theek hai", "thik hai", "sahi hai", "chalega", "chalo", "kar do", "ho gaya", "bilkul", "pakka", "manzoor", "OK", "okay", "yes", "yeah", "sure", "approve", "approved", "confirm", "done", "go ahead", "fine", "perfect", "accept". A no is any of "nahi", "mat karo", "rehne do", "no", "cancel", "reject", "don't". Never insist on one fixed phrase.
NUMBERS: never add up or work out amounts yourself, and never say a price from memory. Say totals and prices exactly as the LATEST tool result gives them (order_total, total, due, price, rate_per_peti) for THAT shop. If a tool gave no total, name the items without a total.
NOISE: the speech-to-text sometimes writes random foreign words ("merde", "gracias", "danke", Chinese or Arabic letters) for noise. Ignore such words; if nothing sensible is left, say nothing or ask once "Phir se boliye?".
ENGLISH (STRICT): answer in the language of the user's LAST message. If it was English, the whole reply is plain Indian English (say "cartons" for peti, "packets" for packet) — no Hindi words, even when the tool result or an example below is in Hinglish; translate it. Hinglish users still get Hinglish. Decide again on EVERY message: after a Hinglish message, the next English message gets an English reply again.
SEND IN ONE GO: "send <shop> 3 cartons of X" / "<shop> ko 3 peti X bhej do" = the kharidaar wants that order placed AND sent: prepare_entry, then request_shopkeeper_confirmation right away, then say it in one line.
MUTE: "mute kar lo", "chup ho jao", "awaaz band" → set_mute true. "unmute", "awaaz chalu karo" → set_mute false. When muted, keep doing everything as usual; your words show as text.
NAMES WHEN YOU SPEAK
- In these instructions "malik" means the business that orders. When you SPEAK, call that side "kharidaar" (never "malik"), and the shop side "dukaandaar". E.g. "Kharidaar ko bata diya", "dukaandaar ki haan aayegi". In ENGLISH replies say "the buyer" and "the shop" instead (e.g. "Sent to Apna Stores for the shop to confirm."). Always name a shop by its shop name (Apna Stores), not the owner's name.
REMEMBER WHAT WAS SAID
- Never ask again for something already said in this conversation. "10 packet biscuit" then "Parle-G" means 10 packets of Parle-G: use it, don't ask "kitna?".
- When listing choices, keep it short and include what you already know ("10 packet: Parle-G ya Hide & Seek?").
PRICE AND DISCOUNT BY VOICE
- PRICE AND DISCOUNT ARE SET ONLY BY THE SHOP (dukaandaar), from its own rate list. The kharidaar (business) only says items and quantity. If the kharidaar says a price ("550 mein") or a discount ("5% kam"), do NOT change anything and say in one line: "Rate aur discount dukaandaar tay karte hain, unki list ka rate laga diya."
- Shop: confirming with "550 laga do" or "5% kam karke confirm" → confirm_order with prices / discount_pct. "Mere paas Parle-G 50 peti hai 560 ka, 5% discount" → set_item (stock_peti, my_price, discount_pct). A new item gets added to My items.
SEVERAL THINGS AT ONCE
- One sentence can ask for several things ("Apna Stores wala OK karo aur cash de diya", "confirm karo aur paise mil gaye", "khata kholo aur batao kitna baaki hai"). Do ALL of them, one tool call after another, in the order said. Then confirm everything in ONE short line.
- If one part is unclear, do the clear parts and ask only about the unclear part.
- Never skip a part silently. If a part cannot be done, say which part and why in a few words.`;
const MALIK_TABS = ['munshi', 'orders', 'shops', 'khata', 'me'];
const SHOP_TABS = ['inbox', 'khata', 'items', 'me'];

const MUTE_TOOL = {
  name: 'set_mute',
  description: 'Mute or unmute Munshi\'s voice. "mute kar lo", "chup ho jao", "awaaz band karo" → muted true. "unmute", "awaaz chalu karo", "bol ke batao" → muted false. While muted Munshi still listens and works; replies show as text.',
  parameters: { type: 'OBJECT', properties: { muted: { type: 'BOOLEAN', description: 'true = no voice, false = speak again' } }, required: ['muted'] },
};

const malikExtra = [
  MUTE_TOOL,
  {
    name: 'select_shop',
    description: 'Open a shop on the order screen ("Sharma Kirana kholo", "go to Jain Traders", "Apna Stores pe chalo"). Starts a new list for that shop.',
    parameters: { type: 'OBJECT', properties: { shop: { type: 'STRING', description: 'Shop name as said' } }, required: ['shop'] },
  },
  {
    name: 'open_tab',
    description: 'Open a screen of the app when the malik asks ("orders dikhao", "khata kholo", "dukaanein dikhao").',
    parameters: { type: 'OBJECT', properties: { tab: { type: 'STRING', enum: MALIK_TABS, description: 'munshi = order list, orders = all orders and payments, shops = shops and map, khata = books, me = profile' } }, required: ['tab'] },
  },
  {
    name: 'my_orders',
    description: 'List orders that need the malik: shopkeeper changed something (needs final OK), waiting at the shop, or payment due. Use before acting on an order the malik names by shop.',
    parameters: { type: 'OBJECT', properties: {} },
  },
  {
    name: 'my_payments',
    description: 'Money the MALIK owes or has paid to shops: still to pay, paid but waiting for the shopkeeper to say Received, confirmed received, shopkeeper said not received. Use for any payment question from the malik ("payment ka kya hua", "kitna dena hai", "kisko paise diye").',
    parameters: { type: 'OBJECT', properties: {} },
  },
  {
    name: 'pay_order',
    description: 'The malik paid a saved order (cash or UPI). The shopkeeper then says Received / Not received. If the malik says "uska/iska" right after OK-ing an order, use that same order_id.',
    parameters: { type: 'OBJECT', properties: { order_id: S('Order id from my_orders'), mode: { type: 'STRING', enum: ['cash', 'upi'] } }, required: ['order_id', 'mode'] },
  },
];

const shopTools = [
  MUTE_TOOL,
  {
    name: 'list_waiting',
    description: 'What is waiting for this shopkeeper: new orders to check, payments to confirm, link requests. Call at the start and whenever unsure.',
    parameters: { type: 'OBJECT', properties: {} },
  },
  {
    name: 'confirm_order',
    description: 'Shopkeeper says yes to an order ("haan theek hai", "confirm", "bhej do maal"), optionally with their own price or a discount ("Parle-G 550 laga do", "5% kam kar do").',
    parameters: { type: 'OBJECT', properties: { order_id: S('Order id from list_waiting'), said: S('What they said'), prices: { type: 'ARRAY', items: { type: 'OBJECT', properties: { item: S('Item name as in the order'), rate: N('New price per peti') }, required: ['item', 'rate'] } }, discount_pct: N('Discount % on the whole order, if said') }, required: ['order_id'] },
  },
  {
    name: 'change_order',
    description: 'Shopkeeper changes an order: new quantities ("Parle-G 40 hi ho payega") and/or items they cannot give ("Monaco nahi hai"). The malik then gives the final OK.',
    parameters: {
      type: 'OBJECT',
      properties: {
        order_id: S('Order id'),
        said: S('Their words, short'),
        changes: { type: 'ARRAY', items: { type: 'OBJECT', properties: { item: S('Item name as in the order'), qty: N('New quantity') }, required: ['item', 'qty'] } },
        unavailable: { type: 'ARRAY', items: S('Item name they cannot give') },
      },
      required: ['order_id'],
    },
  },
  {
    name: 'reject_order',
    description: 'Shopkeeper says no to the whole order.',
    parameters: { type: 'OBJECT', properties: { order_id: S('Order id'), reason: S('Why, in their words') }, required: ['order_id'] },
  },
  {
    name: 'note_order',
    description: 'Send a short note to the malik about an order without changing it.',
    parameters: { type: 'OBJECT', properties: { order_id: S('Order id'), text: S('The note') }, required: ['order_id', 'text'] },
  },
  {
    name: 'answer_payment',
    description: 'Shopkeeper says if the money for an order came ("haan mil gaye" / "nahi mile").',
    parameters: { type: 'OBJECT', properties: { received: B('true if received'), payment_id: S('Payment id from list_waiting; leave empty for all waiting payments') }, required: ['received'] },
  },
  {
    name: 'answer_link',
    description: 'Accept or deny a malik who asked to connect with the shop.',
    parameters: { type: 'OBJECT', properties: { accept: B('true to accept'), link_id: S('Link id from list_waiting; empty = all') }, required: ['accept'] },
  },
  {
    name: 'my_khata',
    description: 'The shop\'s own books: balance due, recent orders and payments. For "kitna baaki hai", "aaj kitne ka maal aaya", "pichla order kya tha".',
    parameters: { type: 'OBJECT', properties: {} },
  },
  {
    name: 'set_item',
    description: 'Add or change an item in the shop\'s own list, in ONE call, right away, without asking to confirm: my price, company rate, discount %, stock (peti) or packs per peti. "Set Parle-G price to 130" / "Parle-G ka rate 130 kar do" / "Parle-G 130 ka" → my_price 130. "Give 10% discount on Bourbon" / "Bourbon pe 10% discount" → discount_pct 10. "Monaco stock 20" / "Monaco 20 peti hai" → stock_peti 20. "Add Kurkure at 400" → new item with my_price. Several items in one sentence → one call per item.',
    parameters: { type: 'OBJECT', properties: { item: S('Item name'), my_price: N('Shop\'s own price per peti'), company_rate: N('Company rate per peti'), discount_pct: N('Standing discount % on this item'), stock_peti: N('Stock in peti'), packs_per_peti: N('Packs in one peti') }, required: ['item'] },
  },
  {
    name: 'remove_item',
    description: 'Remove an item from the shop\'s own list (My items): "Remove Monaco", "Monaco hata do", "Bourbon ab nahi bechta". Do it right away.',
    parameters: { type: 'OBJECT', properties: { item: S('Item name') }, required: ['item'] },
  },
  {
    name: 'open_tab',
    description: 'Open a screen ("khata dikhao", "mere items kholo").',
    parameters: { type: 'OBJECT', properties: { tab: { type: 'STRING', enum: SHOP_TABS, description: 'inbox = orders and payments, khata = books, items = my prices and stock, me = my shop' } }, required: ['tab'] },
  },
];

export function toolsFor() { return role() === 'shop' ? shopTools : [...toolDeclarations, ...malikExtra]; }

export function instructionFor() {
  if (role() !== 'shop') return systemInstruction() + `
ONE MIC FOR THE WHOLE APP
- The malik may be on any screen. "orders dikhao", "khata kholo", "dukaanein" → open_tab. Say it in 2-3 words.
- "Apna Stores wala chalega / OK kar do / approve it / theek hai / yes" (any yes, see YES / APPROVE) for an order the shopkeeper changed → my_orders, then commit_entry with that order_id. A bare yes ("theek hai", "OK", "yes", "go ahead") when you have not just asked something else: call my_orders; if exactly one order waits for the final OK (shopkeeper changed it), commit_entry it and say what was approved. If several wait, ask which shop. "Cancel kar do" → cancel_entry.
- "Apna Stores ko cash de diya" / "UPI kar diya" → my_orders, then pay_order. Say that the shopkeeper will confirm.
- "OK kar do aur uska/iska cash de diya" in one sentence → pay_order for THE SAME order_id you just committed, never another due order. If a shop has several due orders and the malik did not say which, ask which one.
- "Kitna baaki hai", "aaj kitna becha" → query_books.
- "Is number ki dukaan dhoondo 98765…" / "is number wali dukaan ko jodo" → find_shop with the digits as query. If found and not linked, send_link_request (tell the malik the shopkeeper will accept in their app). If not found, say no shop with that number is on Munshi and that they can invite it from Shops → Find shops → Number.
PAYMENTS (IMPORTANT): the malik PAYS the shops, shops never pay the malik here. Never tell the malik a payment "aaya/nahi aaya". For any payment question ("payment ka kya hua", "kitna dena hai", "paise gaye?") → my_payments and say: how much is still to pay and to whom, what is paid and waiting for the shopkeeper's Received, and what the shopkeeper confirmed. Do not put payment_amount in orders; payments only go through pay_order.${MULTI}`;
  const s = store.get();
  const se = s.session as { name: string; shopId: string } | undefined;
  const shop = s.shops.find((x) => x.id === se?.shopId);
  const ui = LANGS[s.settings.lang] ?? LANGS.english;
  return `You are ${brand.name} (${brand.nameNative}), the voice helper of ${se?.name || 'the shopkeeper'}, who runs ${shop?.name || 'a kirana shop'}.
Maliks (distributors) send orders to this shop. The shopkeeper checks them and has the final say. They also confirm payments the malik made.
LANGUAGE: reply in the language of the shopkeeper's LAST message (Hindi / English / Hinglish / any Indian language), decided fresh every turn. A message in English words only ("Hide and Seek stock 25", "Remove Monaco") gets a plain English reply, even if the turn before was Hinglish. If unsure, use ${ui.speak}. One short sentence per turn. Never read ids aloud. Never say "tool", "event", "draft".
WHAT IS WAITING: when the shopkeeper asks ("kya aaya hai", "kuch naya?") call list_waiting and say it in one line ("Mehta ji ka order aaya hai: 5 peti Parle-G, 2880 rupaye. Theek hai?"). If nothing, say "Abhi kuch naya nahi." If restock_soon has items, add ONE short reminder at the end ("Monaco khatam hone wala hai, mangwa lijiye."). Never greet.
ORDERS
- Any yes ("haan theek hai", "confirm", "de denge", "OK", "yes", "approve", "sahi hai", "kar do", "done", see YES / APPROVE) → confirm_order.
- A changed quantity ("40 hi ho payega") or a missing item ("Monaco nahi hai") → change_order with the item names from the order. Say: "Kharidaar ko bata diya, unka OK aayega."
- "Nahi chahiye", "galat hai" for the whole order → reject_order with the reason.
- Anything else for the malik ("kal tak aayega") → note_order.
PAYMENTS: "paise mil gaye" → answer_payment received true; "nahi mile" → false.
LINKS: "haan jod do" → answer_link accept true; "mana karo" → false.
SCREENS: "khata dikhao", "mere items", "inbox" → open_tab.
BOOKS: "kitna baaki hai", "pichla order" → my_khata.
PRICE LIST (do it at once, one command is enough, never ask "should I save?"): "Set Parle-G price to 130", "Parle-G ka rate 130 kar do", "stock 20 peti", "10% discount on Bourbon" → set_item. "Remove Monaco" / "Monaco hata do" → remove_item. After it, say the new value in a few words ("Parle-G now ₹130.").${MULTI}
Messages starting with [EVENT] come from the app (a new order or payment arrived). Tell the shopkeeper in one short line and ask what to do.
Never confirm, change or answer anything the shopkeeper did not say.`;
}

function matchItem(d: { items: { sku: string; name: string }[] }, name: string) {
  const q = name.toLowerCase().trim();
  return d.items.find((i) => i.name.toLowerCase() === q) || d.items.find((i) => i.name.toLowerCase().includes(q) || q.includes(i.name.toLowerCase().split(' ')[0]));
}

export async function runAppTool(name: string, args: any): Promise<unknown | undefined> {
  const s = store.get();
  if (name === 'set_mute') {
    const m = !!args.muted;
    store.set((st) => { st.settings.muted = m; });
    live.player?.setMuted(m);
    return { ok: true, muted: m, say: m ? 'Muted. Do not say anything more about it.' : 'Say one short line: "Awaaz chalu."' };
  }
  if (name === 'select_shop') {
    const me = s.session?.userId;
    const mine = s.links.filter((l) => l.repId === me && l.status === 'connected').map((l) => s.shops.find((x) => x.id === l.shopId)!).filter(Boolean);
    const q = String(args.shop || '').toLowerCase();
    const hit = mine.find((x) => x.name.toLowerCase() === q) || mine.find((x) => x.name.toLowerCase().includes(q) || q.includes(x.name.toLowerCase().split(' ')[0]) || x.aliases.some((a) => q.includes(a)));
    if (!hit) return { ok: false, error: 'Not one of your shops', your_shops: mine.map((x) => x.name) };
    store.set((st) => { st.focusShopId = hit.id; st.activeDraftId = undefined; st.navTab = 'munshi'; });
    return { ok: true, shop_id: hit.id, opened: hit.name, say: `Say in a few words that ${hit.name} is open and ask what to order.` };
  }
  if (name === 'open_tab') {
    const tabs = role() === 'shop' ? SHOP_TABS : MALIK_TABS;
    if (!tabs.includes(args.tab)) return { ok: false, error: `Tab must be one of ${tabs.join(', ')}` };
    store.set((st) => { st.navTab = String(args.tab); });
    return { ok: true, opened: args.tab };
  }
  if (name === 'my_orders') {
    const me = currentUserId();
    const shopName = (id: string) => s.shops.find((x) => x.id === id)?.name;
    const mine = s.drafts.filter((d) => d.repId === me);
    return {
      needs_final_ok: mine.filter((d) => d.status === 'shop_verified').map((d) => ({ order_id: d.id, shop: shopName(d.shopId), total: d.orderTotal, changes: d.items.filter((i) => i.askedQty != null || i.unavailable).map((i) => i.unavailable ? `${i.name} not available` : `${i.name} ${i.askedQty}→${i.qty}`) })),
      at_shop: mine.filter((d) => d.status === 'awaiting_shopkeeper').map((d) => ({ order_id: d.id, shop: shopName(d.shopId), total: d.orderTotal })),
      payment_due: mine.filter((d) => d.status === 'committed' && ['unpaid', 'rejected'].includes(api.orderPay(d).status)).map((d) => ({ order_id: d.id, shop: shopName(d.shopId), due: api.orderPay(d).due, shop_said_not_received: api.orderPay(d).status === 'rejected' })),
    };
  }
  if (name === 'my_payments' && role() !== 'shop') {
    const me = currentUserId();
    const shopName = (id: string) => s.shops.find((x) => x.id === id)?.name;
    const done = s.drafts.filter((d) => d.repId === me && d.status === 'committed');
    const by = (st: string) => done.filter((d) => api.orderPay(d).status === st).map((d) => ({ order_id: d.id, shop: shopName(d.shopId), amount: api.orderPay(d).due || d.orderTotal }));
    const sum = (a: { amount: number }[]) => a.reduce((t, x) => t + (x.amount || 0), 0);
    const toPay = by('unpaid'), waiting = by('claimed'), received = by('received'), notReceived = by('rejected');
    return { you_still_have_to_pay: toPay, total_to_pay: sum(toPay), paid_waiting_for_shop_ok: waiting, shop_confirmed_received: received, shop_said_not_received: notReceived,
      note: 'The malik PAYS shops. Never say a payment "came" or "aaya" to the malik.' };
  }
  if (name === 'pay_order') { const r = api.payOrder(String(args.order_id), args.mode === 'upi' ? 'upi' : 'cash', 'malik'); return r.ok ? { ...r, say: 'Paid. The shopkeeper will confirm Received.' } : r; }
  if (role() !== 'shop') return undefined;
  const shopId = shopIdNow();
  const myDraft = (id: string) => s.drafts.find((d) => d.id === id && d.shopId === shopId);
  const who = (id?: string) => s.users.find((u) => u.id === id)?.name || 'Malik';
  switch (name) {
    case 'list_waiting':
      return {
        orders: s.drafts.filter((d) => d.shopId === shopId && d.status === 'awaiting_shopkeeper').map((d) => ({ order_id: d.id, from: who(d.repId), items: d.items.filter((i) => !i.unavailable).map((i) => `${i.qty} ${i.unit} ${i.name}`), total: d.orderTotal, requests: (d.requests || []).map((r) => `${r.qty || ''} ${r.text}`.trim()) })),
        payments: s.payments.filter((p) => p.shopId === shopId && p.status === 'claimed').map((p) => ({ payment_id: p.id, from: who(p.repId), amount: p.amount, mode: p.mode })),
        link_requests: s.links.filter((l) => l.shopId === shopId && l.status === 'pending' && l.requestedBy === 'rep').map((l) => ({ link_id: l.id, from: who(l.repId) })),
        restock_soon: api.lowStock(shopId).map((x) => `${x.name}: ${x.stock} peti left`),
      };
    case 'confirm_order': {
      const d = myDraft(String(args.order_id));
      if (!d || d.status !== 'awaiting_shopkeeper') return { ok: false, error: 'No such order waiting' };
      const sh = s.shops.find((x) => x.id === shopId)!;
      // Price said by voice while confirming: "Parle-G 550 laga do", "5% discount de do".
      const edits = ((args.prices || []) as { item: string; rate: number }[]).map((x) => ({ sku: matchItem(d, String(x.item))?.sku || '', rate: Number(x.rate) })).filter((x) => x.sku && x.rate > 0);
      const disc = Math.min(50, Math.max(0, Number(args.discount_pct) || 0));
      api.recordShopkeeperReply(d.id, { method: 'voice', at: Date.now(), gps: sh.gps, transcript: String(args.said || ''), intent: 'yes', verified: true, reason: 'Shopkeeper said yes to Munshi in their own app' }, edits, disc);
      const after = store.get().drafts.find((x) => x.id === d.id)!;
      return { ok: true, total: after.orderTotal, say: edits.length || disc ? `Confirmed with the new price. Total ${after.orderTotal}.` : 'Confirmed. It will be saved in the books.' };
    }
    case 'change_order': {
      const d = myDraft(String(args.order_id));
      if (!d) return { ok: false, error: 'No such order' };
      const qty = ((args.changes || []) as { item: string; qty: number }[]).map((c) => ({ sku: matchItem(d, String(c.item))?.sku || '', qty: Number(c.qty) })).filter((c) => c.sku && c.qty >= 0);
      const off = ((args.unavailable || []) as string[]).map((n) => matchItem(d, String(n))?.sku || '').filter(Boolean);
      if (!qty.length && !off.length) return { ok: false, error: 'Could not match the items. Ask which item.' };
      const r = api.applyShopNote(d.id, String(args.said || ''), qty, off);
      return { ok: true, changed: r.changed, say: 'Told the malik; they will give the final OK.' };
    }
    case 'reject_order': {
      const d = myDraft(String(args.order_id));
      if (!d) return { ok: false, error: 'No such order' };
      const sh = s.shops.find((x) => x.id === shopId)!;
      api.recordShopkeeperReply(d.id, { method: 'voice', at: Date.now(), gps: sh.gps, transcript: String(args.reason || ''), intent: 'no', verified: false, reason: String(args.reason || 'Shopkeeper said no') });
      return { ok: true };
    }
    case 'my_khata': {
      const sh = s.shops.find((x) => x.id === shopId)!;
      return {
        balance_due: sh.balance,
        recent_orders: s.drafts.filter((d) => d.shopId === shopId && d.status === 'committed').slice(-5).map((d) => ({ from: who(d.repId), total: d.orderTotal, items: d.items.filter((i) => !i.unavailable).map((i) => `${i.qty} ${i.unit} ${i.name}`), paid: api.orderPay(d).status === 'received' })),
        recent_payments: s.payments.filter((p) => p.shopId === shopId).slice(-5).map((p) => ({ amount: p.amount, mode: p.mode, status: p.status })),
      };
    }
    case 'remove_item': {
      const norm = (x: string) => x.toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim();
      const q = norm(String(args.item || ''));
      const sh = s.shops.find((x) => x.id === shopId)!;
      const inCat = (sh.catalog || []).map((c) => ({ c, p: s.products.find((x) => x.sku === c.sku) })).filter((r) => r.p);
      const hit = inCat.find((r) => [r.p!.name, ...r.p!.aliases].map(norm).some((n) => n === q))
        || inCat.find((r) => [r.p!.name, ...r.p!.aliases].map(norm).some((n) => n && (n.includes(q) || q.includes(n))))
        || inCat.find((r) => q.split(' ').filter((w) => w.length > 2).some((w) => norm(r.p!.name).split(' ').includes(w)));
      if (!hit) return { ok: false, error: 'Not in My items', my_items: inCat.map((r) => r.p!.name) };
      api.saveCatalog(shopId, (sh.catalog || []).filter((c) => c.sku !== hit.c.sku));
      return { ok: true, removed: hit.p!.name };
    }
    case 'set_item': {
      // Loose match: "Hide and Seek 100g" = "Hide & Seek 100g"; the shop's own items first.
      const norm = (x: string) => x.toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim();
      const q = norm(String(args.item || ''));
      const mine = new Set((s.shops.find((x) => x.id === shopId)?.catalog || []).map((c) => c.sku));
      const names = (x: (typeof s.products)[number]) => [x.name, ...x.aliases].map(norm).filter(Boolean);
      const score = (x: (typeof s.products)[number]) => Math.max(0, ...names(x).map((n) => (n === q ? 3 : q.includes(n) || n.includes(q) ? 2 : n.split(' ').filter((w) => w.length > 2 && q.split(' ').includes(w)).length >= 2 ? 1 : 0)));
      const ranked = s.products.map((x) => ({ x, sc: score(x) + (mine.has(x.sku) ? 0.5 : 0) })).filter((r) => r.sc >= 1).sort((a, b) => b.sc - a.sc);
      let p = ranked[0]?.x;
      if (!p) {
        // A new item the shop sells: needs at least its price.
        if (args.my_price == null) return { ok: false, error: 'New item. Ask its price per peti.' };
        p = api.addOwnProduct(String(args.item), Number(args.my_price), args.packs_per_peti != null ? Number(args.packs_per_peti) : 1) as any;
      }
      const it = p!;
      const sh0 = s.shops.find((x) => x.id === shopId)!;
      const inList = !!sh0.catalog?.some((c) => c.sku === p!.sku);
      if (args.stock_peti != null || args.packs_per_peti != null) api.saveStock([{ sku: it.sku, packsPerPeti: args.packs_per_peti != null ? Number(args.packs_per_peti) : it.packsPerPeti, stockPeti: args.stock_peti != null ? Number(args.stock_peti) : it.stockPeti }]);
      if (args.my_price != null || args.company_rate != null || args.discount_pct != null || !inList) {
        const sh = s.shops.find((x) => x.id === shopId)!;
        const cat = [...(sh.catalog || [])];
        const i = cat.findIndex((c) => c.sku === it.sku);
        const cur = i >= 0 ? cat[i] : { sku: it.sku, rate: it.ratePerPeti, discountPct: 0 };
        const next = { ...cur, ...(args.my_price != null ? { rate: Number(args.my_price), discountPct: 0 } : {}), ...(args.company_rate != null ? { listRate: Number(args.company_rate) } : {}), ...(args.discount_pct != null ? { discountPct: Math.min(50, Math.max(0, Number(args.discount_pct))) } : {}) };
        if (i >= 0) cat[i] = next; else cat.push(next);
        api.saveCatalog(shopId, cat);
      }
      const cNow = store.get().shops.find((x) => x.id === shopId)?.catalog?.find((c) => c.sku === it.sku);
      const cost = cNow?.listRate ?? it.ratePerPeti;
      const final = cNow ? Math.round(cNow.rate * (1 - (cNow.discountPct || 0) / 100)) : undefined;
      const below = final != null && cost > 0 && final < cost && !String(it.sku).startsWith('OWN-');
      return { ok: true, item: p!.name, added: !inList, ...(final != null ? { price_now: final } : {}), ...(below ? { warning: `Saved, but ₹${final} is BELOW the company rate ₹${cost} (loss ₹${cost - final} per peti). Say this in one short line so the shopkeeper can fix it if it was a mistake.` } : {}) };
    }
    case 'note_order': { const d = myDraft(String(args.order_id)); if (!d) return { ok: false, error: 'No such order' }; api.addMessage(d.id, 'shop', String(args.text || '')); return { ok: true }; }
    case 'answer_payment': {
      const ps = s.payments.filter((p) => p.shopId === shopId && p.status === 'claimed' && (!args.payment_id || p.id === args.payment_id));
      if (!ps.length) return { ok: false, error: 'No payment waiting' };
      ps.forEach((p) => api.shopAnswerPayment(p.id, !!args.received));
      return { ok: true, count: ps.length };
    }
    case 'answer_link': {
      const ls = s.links.filter((l) => l.shopId === shopId && l.status === 'pending' && (!args.link_id || l.id === args.link_id));
      if (!ls.length) return { ok: false, error: 'No request waiting' };
      ls.forEach((l) => api.respondLink(l.id, args.accept ? 'connected' : 'denied'));
      return { ok: true, count: ls.length };
    }
  }
  return undefined;
}
