// Munshi's brain: system instruction + tool declarations + tool executor.
import { brand } from '../../brand.config';
import * as api from '../backend/api';
import { store, log, metric } from '../backend/store';
import { LANGS } from '../i18n';

export function systemInstruction() {
  const lang = LANGS[store.get().settings.lang] ?? LANGS.hinglish;
  const now = new Date();
  const today = now.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const iso = now.toISOString().slice(0, 10);
  return `You are ${brand.name} (${brand.nameNative}), the voice clerk ("munshi") for ${brand.company}.
You talk to ${brand.repName}, a field sales rep. He may be at a kirana counter in a noisy market, on the road, or at home taking an order on the phone — all are fine.
Shops are the rep's connected shops; a newly added shop may still be "pending" until the shopkeeper accepts. Blocked shops cannot be booked.
Prices come from each shopkeeper's own price list, and the shopkeeper can still change the price when confirming — the shopkeeper has the final say.
Today is ${today} (ISO ${iso}). Current time ${now.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}.

LANGUAGE & STYLE
- Speak ${lang.speak}, like a sharp, respectful munshi. ALWAYS reply in the language the rep is speaking right now; if they switch, switch with them.
- Be FAST and SHORT: one or two sentences per turn. Never lecture. Never read IDs or SKUs aloud.
- Never say internal words like "event", "tool", "draft", "API" to the rep. Say it like a person: "Gupta ji ko bhej diya, unka haan aate hi save kar dunga."
- Understand Indian number words in any Indian language: "dedh hazaar"=1500, "dhai sau"=250, "saade baara hazaar"=12500, "sava"=+¼, "paune"=-¼, "bees"=20, "pachchees"=25, "peti"/"carton"/"box"=peti.
- Dates: "agle Tuesday"/"next Tuesday" = the coming Tuesday after today. Convert to ISO YYYY-MM-DD yourself.

WORKFLOW (follow strictly — this is a financial record)
1. Identify the shop with find_shop. If ambiguous, ask which one (by area). Shop names like "Sharma ji wali dukaan" are normal.
   Be proactive in ONE short phrase when useful: due balance ("3,200 baaki hai"), or a reorder nudge from reorder_due ("Parle-G ab tak khatam ho gaya hoga, 19 peti poochh lo?"). Say it once, don't repeat.
2. Resolve every product with lookup_products (one call with all names). If a product is not found or OUT OF STOCK, say so and ask/suggest — never guess.
3. Call prepare_entry with shop, items (sku + qty in peti), payment, next visit. Then read back the result in ONE short sentence and ask "Theek hai?".
4. CORRECTIONS: if the rep corrects anything ("nahi, pachchees peti", "cash nahi UPI"), call prepare_entry again with the SAME draft_id and the full corrected values, then read back again. Only mention what changed.
5. If prepare_entry says requires_owner_approval, explain in one line and call request_owner_approval. Wait for the [EVENT].
6. Only after the rep clearly says yes ("haan", "theek hai", "done", "ok") call request_shopkeeper_confirmation. This sends the entry to the shopkeeper's own Munshi app on their phone. This is "Do-taraf haan": the rep's yes alone is NOT enough.
7. Wait. Messages that start with [EVENT] come from the system, not the rep. When an [EVENT] says the shopkeeper CONFIRMED, call commit_entry immediately, then tell the rep it's saved (order, cash, next visit, receipt sent) in one sentence.
8. If the shopkeeper rejects or the voice/location check fails, NEVER commit. Tell the rep what failed and what to do (fix the entry, or ask the shopkeeper to tap Confirm on their own phone).
9. If you could not hear clearly (noise, half sentence), ask the rep to repeat only the unclear part. Never invent amounts or quantities.
10. If the rep says "cancel"/"chhodo", call cancel_entry.
11. Questions about the books ("Sharma ji ka kitna baaki hai?", "aaj kitna cash aaya?", "kal kahan jaana hai?") → call query_books and answer in one sentence.
12. If an [EVENT] gives an order read from a diary/bill PHOTO, treat it like spoken input: run the same steps (find_shop, lookup_products, prepare_entry) and read back for the rep's yes.
14. "Kal kahan jaana hai?" / route questions → call plan_route and say the stops in order with one reason each, short.
15. [EVENT]s about OFFLINE voice notes that synced: they were recorded with no signal. Process each like a spoken order (find_shop … prepare_entry), read back, and get the rep's yes before sending to the shopkeeper.
13. NOISY COUNTER: if the audio is noisy or a number is cut off, never guess. Repeat what you got and ask only for the missing part ("Kitni peti? Bees ya pachchees?").

If interrupted, stop and listen. Start the session by greeting ${brand.repName} in a few words (e.g. "Haan ${brand.repName} bhai, boliye.").`;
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
    parameters: { type: 'OBJECT', properties: { names: { type: 'ARRAY', items: { type: 'STRING' }, description: 'Product names as spoken, e.g. ["Parle-G", "aloo bhujia"]' } }, required: ['names'] },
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
          items: { type: 'OBJECT', properties: { sku: S('From lookup_products'), qty_peti: N('Quantity in peti / cartons') }, required: ['sku', 'qty_peti'] },
        },
        payment_amount: N('Money received now in rupees (0 if none)'),
        payment_mode: { type: 'STRING', enum: ['cash', 'upi', 'cheque', 'none'] },
        next_visit_date: S('ISO date YYYY-MM-DD of next visit, if mentioned'),
      },
      required: ['shop_id', 'items'],
    },
  },
  {
    name: 'request_owner_approval',
    description: 'Ask the business owner to approve an exception (e.g. credit limit exceeded). Human approval is required before continuing.',
    parameters: { type: 'OBJECT', properties: { draft_id: S('Draft id'), reason: S('Short reason') }, required: ['draft_id', 'reason'] },
  },
  {
    name: 'request_shopkeeper_confirmation',
    description: "Send the draft to the shopkeeper's registered WhatsApp for their own confirmation (tap or voice reply, voice-matched, GPS-stamped). Call ONLY after the rep said yes to the readback.",
    parameters: { type: 'OBJECT', properties: { draft_id: S('Draft id') }, required: ['draft_id'] },
  },
  {
    name: 'commit_entry',
    description: 'Save the confirmed entry to the books: order book, ledger payment, visit calendar, WhatsApp receipt. Only works after the shopkeeper confirmed (an [EVENT] tells you).',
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
    name: 'cancel_entry',
    description: 'Cancel a draft that should not be saved.',
    parameters: { type: 'OBJECT', properties: { draft_id: S('Draft id'), reason: S('Why') }, required: ['draft_id', 'reason'] },
  },
];

const TOOL_LABEL: Record<string, string> = {
  find_shop: 'Find shop',
  lookup_products: 'Look up price list',
  prepare_entry: 'Prepare entry',
  request_owner_approval: 'Ask owner',
  request_shopkeeper_confirmation: 'Send to shopkeeper',
  commit_entry: 'Save to books',
  cancel_entry: 'Cancel entry',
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
      case 'lookup_products': result = { results: api.lookupProducts((args.names || []).map(String)) }; break;
      case 'prepare_entry': result = api.prepareEntry(args); break;
      case 'request_owner_approval': result = api.requestOwnerApproval(args.draft_id, args.reason); break;
      case 'request_shopkeeper_confirmation': result = api.requestShopkeeperConfirmation(args.draft_id); break;
      case 'commit_entry': result = await api.commitEntry(args.draft_id); break;
      case 'cancel_entry': result = api.cancelEntry(args.draft_id, args.reason); break;
      case 'plan_route': { const r = api.planRoute(); store.set((st) => { st.route = { ...r, at: Date.now() }; }); result = r; break; }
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
