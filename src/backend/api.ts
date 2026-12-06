// Backend operations (books live in the synced store). Each one is what a production API would do,
// with the same guards a production system needs (no commit without a verified two-sided yes).
import { store, log, metric, inr, notifyRep, currentRepId, linkOf, type Draft, type LineItem, type SpecialReq, type Confirmation, type State } from './store';
import type { Link, Shop } from './seed';
import { LOCATIONS, NETWORKS, DEPOT } from './seed';
import { brand } from '../../brand.config';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const rand = (a: number, b: number) => a + Math.random() * (b - a);

export function distanceM(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const R = 6371000, toR = Math.PI / 180;
  const dLat = (b.lat - a.lat) * toR, dLng = (b.lng - a.lng) * toR;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * toR) * Math.cos(b.lat * toR) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(h)));
}

export const here = () => LOCATIONS[store.get().settings.location];

// Generic shop words ("Traders", "Kirana", "General Store"…) say nothing about WHICH shop it is,
// so they are dropped before matching: "Ramesh Traders" must not match "Jain Traders".
const GENERIC = /\b(ji|wali|wala|ki|ka|ke|ko|bhi|order|dukaan|dukan|shop|shops|store|stores|the|bhai|traders?|trading|kirana|general|provisions?|mart|super|supermarket|bazaar|bazar|bhandar|daily|needs|enterprises?|agency|agencies|center|centre|and|co)\b/g;
const norm = (s: string) => {
  const base = s.toLowerCase().replace(/[^a-z0-9\s]/g, ' ');
  const n = base.replace(GENERIC, ' ').replace(/\s+/g, ' ').trim();
  return n || base.replace(/\s+/g, ' ').trim();
};

function trigrams(s: string) {
  const t = `  ${s} `;
  const set = new Set<string>();
  for (let i = 0; i < t.length - 2; i++) set.add(t.slice(i, i + 3));
  return set;
}
function sim(a: string, b: string) {
  const A = trigrams(norm(a)), B = trigrams(norm(b));
  if (!A.size || !B.size) return 0;
  let n = 0;
  A.forEach((x) => B.has(x) && n++);
  return (2 * n) / (A.size + B.size);
}
const bestSim = (q: string, names: string[]) => Math.max(...names.map((n) => sim(q, n)));

export function formatDate(iso: string) {
  const d = new Date(iso + 'T10:00:00');
  return d.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
}

// ───────────────────────── find_shop ─────────────────────────
const digits = (x?: string) => (x || '').replace(/\D/g, '').slice(-10);
/** Shops whose own number, or their shopkeeper's login number, matches. Partial numbers (4+ digits) match anywhere. */
export function shopsByPhone(num: string) {
  const s = store.get();
  const q = (num || '').replace(/\D/g, '');
  const want = q.length > 10 ? q.slice(-10) : q;
  if (want.length < 4) return [];
  const nums = (sh: Shop) => [digits(sh.phone), ...s.users.filter((u) => u.role === 'shop' && u.shopId === sh.id).map((u) => digits(u.phone))];
  return s.shops.filter((sh) => nums(sh).some((n) => n && (want.length === 10 ? n === want : n.includes(want))));
}

export function findShop(query: string) {
  const s = store.get();
  if ((query.match(/\d/g) || []).length >= 10) {
    const hit = shopsByPhone(query);
    const rep0 = currentRepId();
    if (!hit.length) return { found: false, by_phone: true, message: `No shop with number ${digits(query)} on Munshi. Say so and offer to invite it from Shops → Find shops → Number.` };
    const sh = hit[0];
    return { found: true, by_phone: true, shop_id: sh.id, name: sh.name, owner: sh.owner, area: sh.area, link: linkOf(rep0, sh.id)?.status || 'not_linked' };
  }
  const loc = store.get().myGps ?? here();
  const rep = currentRepId();
  const linked = (id: string) => linkOf(rep, id)?.status === 'connected';
  const ranked = s.shops
    .map((sh) => ({ sh, score: bestSim(query, [sh.name, sh.owner, ...sh.aliases, `${sh.name} ${sh.area}`]), dist: distanceM(loc, sh.gps) }))
    .filter((x) => x.score > 0.45)
    .sort((a, b) => b.score - a.score + (linked(b.sh.id) ? 0.1 : 0) - (linked(a.sh.id) ? 0.1 : 0));

  if (!ranked.length) return { found: false, message: `No shop called "${query}" on Munshi. Say so in one line and ask the rep to check the name (or pick it in the app). Do NOT suggest a different shop.` };

  const top = ranked.filter((x) => x.score >= ranked[0].score - 0.12);
  const nearby = top.find((x) => x.dist < 150);
  let pick = nearby ?? (top.length === 1 ? top[0] : null);
  let resolvedBy = nearby && top.length > 1 ? `GPS: rep is ${nearby.dist} m from ${nearby.sh.name}` : 'name match';

  if (!pick) {
    return {
      found: false,
      ambiguous: true,
      message: 'More than one shop has this name. Ask the rep which one, naming each by its area (e.g. "Itwari wala ya Sadar wala?").',
      candidates: top.map((x) => ({ shop_id: x.sh.id, name: x.sh.name, area: x.sh.area, owner: x.sh.owner, distance_m: x.dist })),
    };
  }
  const sh = pick.sh;
  const link = linkOf(rep, sh.id);
  if (link?.status === 'connected') store.set((st) => { st.focusShopId = sh.id; });
  if (link?.status === 'blocked') return { found: false, blocked: true, message: `${sh.name} has blocked this rep. Tell the rep; nothing can be booked here.` };
  if (link?.status !== 'connected')
    return {
      found: true,
      linked: false,
      shop_id: sh.id,
      name: sh.name,
      area: sh.area,
      connection: link?.status === 'pending' ? 'REQUEST SENT — waiting for the shopkeeper to accept. Orders can start once they accept.' : 'NOT LINKED — this shop is on Munshi but not in the rep\'s list. Ask the rep if you should send a link request (send_link_request).',
    };
  return {
    connection: 'connected',
    found: true,
    shop_id: sh.id,
    name: sh.name,
    owner: sh.owner,
    area: sh.area,
    distance_m: pick.dist,
    resolved_by: resolvedBy,
    outstanding_balance: sh.balance,
    credit_limit: sh.creditLimit,
    on_munshi_app: true,
    remote_order: loc && distanceM(loc, sh.gps) > 300 ? 'rep is not at the shop (remote order) — fine' : undefined,
    last_visit_days_ago: sh.history?.daysAgo,
    last_order: s.orders.filter((o) => o.shopId === sh.id).slice(-1).map((o) => o.items.map((i) => `${i.qty} peti ${i.name}`).join(', '))[0] ?? sh.history?.lastOrder,
    note: sh.history?.note,
    reorder_due: reorderSuggestions(sh.id).map((r) => r.text),
    voice_enrolled: s.voiceprints.some((v) => v.shopId === sh.id),
  };
}

// ───────────────────────── lookup_products ─────────────────────────
export function lookupProducts(names: string[], shopId?: string) {
  const s = store.get();
  const shop = s.shops.find((x) => x.id === (shopId || s.focusShopId));
  return names.map((q) => {
    const ranked = s.products.map((p) => ({ p, score: bestSim(q, [p.name, ...p.aliases]) })).sort((a, b) => b.score - a.score);
    let best = ranked[0];
    // A brand alone ("Britannia") or a near tie: prefer what this shop actually sells, and ask when two of its items fit.
    if (shop && best && best.score >= 0.42) {
      const sold = ranked.filter((r) => r.score >= 0.42 && r.score >= best.score - 0.15 && shopSells(shop, r.p.sku));
      const byBrand = s.products.filter((p) => shopSells(shop, p.sku) && p.brand && p.brand.toLowerCase() === q.toLowerCase().trim());
      if (byBrand.length > 1) return { query: q, found: false, ambiguous: true, message: `${shop.name} has several ${byBrand[0].brand} items. Ask which one, naming them.`, options: byBrand.map((p) => p.name) };
      if (byBrand.length === 1) best = { p: byBrand[0], score: 1 };
      else if (!shopSells(shop, best.p.sku) && sold.length) best = sold[0];
    }
    if (!best || best.score < 0.42) {
      return { query: q, found: false, message: 'Not in the price list. If the name was clear, offer to add it as a special request (add_special_request) instead of refusing. If it sounded garbled, ask the rep to repeat.', suggestions: ranked.slice(0, 3).map((x) => x.p.name) };
    }
    const p = best.p;
    if (shop && !shopSells(shop, p.sku)) {
      const keeps = s.products.filter((x) => shopSells(shop, x.sku)).map((x) => x.name);
      return { query: q, found: false, not_at_this_shop: true, message: `${shop.name} does not take ${p.name}. Tell the rep and offer what they do take.`, shop_takes: keeps };
    }
    const c = shop?.catalog?.find((x) => x.sku === p.sku);
    return {
      query: q,
      found: true,
      sku: p.sku,
      name: p.name,
      rate_per_peti: c ? Math.round(c.rate * (1 - (c.discountPct || 0) / 100)) : p.ratePerPeti,
      packs_per_peti: p.packsPerPeti,
      stock_peti: Math.floor(p.stockPeti),
      ...(p.stockPeti === 0 ? { warning: 'Shop shows 0 stock. It can still be ordered: the shopkeeper confirms what they can give. Mention it in a few words.' } : {}),
    };
  });
}

// ───────────────────────── prepare_entry ─────────────────────────
type PrepareArgs = {
  shop_id: string;
  items: { sku?: string; name?: string; qty_peti?: number; qty?: number; unit?: 'peti' | 'packet'; rate_per_peti?: number; discount_pct?: number }[];
  discount_pct?: number;
  payment_amount?: number;
  payment_mode?: 'cash' | 'upi' | 'cheque' | 'none';
  next_visit_date?: string;
  draft_id?: string;
  correction?: boolean;
};

export function prepareEntry(a: PrepareArgs) {
  const s = store.get();
  let shop = s.shops.find((x) => x.id === (a.shop_id || s.focusShopId));
  // Fast path: the shop and items can come as spoken names, so one call is enough (no find_shop / lookup_products first).
  if (!shop && a.shop_id) {
    const f = findShop(String(a.shop_id)) as any;
    if (!f.found || !f.shop_id) return { ok: false, ...f };
    if (f.linked === false) return { ok: false, ...f };
    shop = store.get().shops.find((x) => x.id === f.shop_id);
  }
  if (!shop) return { ok: false, error: `Unknown shop ${a.shop_id}. Call find_shop first.` };
  a = { ...a, shop_id: shop.id };
  const unresolved: unknown[] = [];
  a.items = (a.items || []).flatMap((it) => {
    if (it.sku && s.products.some((p) => p.sku === it.sku)) return [it];
    const q = String(it.name || it.sku || '').trim();
    if (!q) return [];
    const r = lookupProducts([q], shop!.id)[0] as any;
    if (r.found && r.sku) return [{ ...it, sku: r.sku }];
    unresolved.push(r);
    return [];
  });
  if (unresolved.length && !a.items.length) return { ok: false, error: 'Item not found', items: unresolved };
  const rep = currentRepId();
  const link = linkOf(rep, shop.id);
  if (rep && link?.status !== 'connected') return { ok: false, error: `${shop.name} is not linked with this rep yet (${link?.status || 'no request'}). Send a link request first; orders start after the shopkeeper accepts.` };

  const problems: string[] = [];
  const items: LineItem[] = [];
  for (const it of a.items || []) {
    const p = s.products.find((x) => x.sku === it.sku);
    if (!p) { problems.push(`Unknown sku ${it.sku}`); continue; }
    // Quantity can be in peti (cartons) or loose packets ("paanch packet").
    const unit: 'peti' | 'packet' = it.unit === 'packet' ? 'packet' : 'peti';
    const qty = Math.round(Number(it.qty ?? it.qty_peti));
    if (!(qty > 0)) { problems.push(`Quantity for ${p.name} is not clear`); continue; }
    if (!shopSells(shop, p.sku)) { problems.push(`${shop.name} does not take ${p.name}`); continue; }
    const stock = unit === 'peti' ? Math.floor(p.stockPeti) : Math.floor(p.stockPeti * p.packsPerPeti);
    // Short or out of stock: the order still goes, and the shopkeeper confirms what they can give.
    if (qty > stock) problems.push(stock <= 0 ? `${p.name}: out of stock, shopkeeper to confirm` : `${p.name}: only ${stock} ${unit} in stock, asked ${qty}, shopkeeper to confirm`);
    const q = qty;
    // Shopkeeper's own price list wins (their agreed rate and discount for this item).
    const c = shop.catalog?.find((x) => x.sku === p.sku);
    // A price agreed by voice for this order ("Parle-G 550 mein", "5% kam") beats the price list.
    const agreed = Number(it.rate_per_peti) > 0 ? Number(it.rate_per_peti) : undefined;
    const disc = Math.min(50, Math.max(0, Number(it.discount_pct ?? a.discount_pct ?? 0)));
    const petiRate = (agreed ?? (c?.rate ?? p.ratePerPeti) * (1 - (c?.discountPct ?? 0) / 100)) * (1 - disc / 100);
    const rate = unit === 'peti' ? Math.round(petiRate) : Math.round((petiRate / p.packsPerPeti) * 100) / 100;
    items.push({ sku: p.sku, name: p.name, qty: q, unit, rate, amount: Math.round(q * rate), packs: unit === 'peti' ? q * p.packsPerPeti : q });
  }
  // An order that is already sent (with the malik, with the shopkeeper, or confirmed) is never changed here:
  // anything new becomes a NEW order that needs its own send and its own confirmation.
  // Exception: a correction to an order the shop has not answered yet ("make it 4", "change the shop").
  const sent0 = a.draft_id ? s.drafts.find((d) => d.id === a.draft_id && ['owner_approval', 'awaiting_shopkeeper', 'confirmed'].includes(d.status)) : undefined;
  let correcting: Draft | undefined;
  if (sent0 && a.correction && sent0.status === 'awaiting_shopkeeper') {
    if (sent0.shopId !== shop.id) {
      // Wrong shop: cancel the sent one; the corrected list becomes a new order for the right shop.
      cancelEntry(sent0.id, `Moved to ${shop.name}`);
      a = { ...a, draft_id: undefined };
    } else correcting = sent0;
  }
  const sentBefore = sent0 && !correcting && !(a.correction && sent0.status === 'awaiting_shopkeeper') ? sent0 : undefined;
  if (sentBefore) {
    // A new order after a sent one: items repeated from the sent order (same item, same quantity) are not ordered twice.
    const fresh = items.filter((it) => !sentBefore.items.some((x) => x.sku === it.sku && x.qty === it.qty && x.unit === it.unit));
    if (fresh.length && fresh.length < items.length) items.splice(0, items.length, ...fresh);
    a = { ...a, draft_id: undefined };
  }
  const prevDraft = a.draft_id ? s.drafts.find((d) => d.id === a.draft_id) : undefined;
  // Keep the shopkeeper's ticks (items they cannot supply) when the rep edits the list.
  items.forEach((i) => { const p = prevDraft?.items.find((x) => x.sku === i.sku); if (p?.unavailable) i.unavailable = true; if (p?.off) i.off = true; });

  const orderTotal = sumItems(items);
  const pay = Math.max(0, Math.round(Number(a.payment_amount || 0)));
  const mode = pay > 0 ? a.payment_mode && a.payment_mode !== 'none' ? a.payment_mode : 'cash' : 'none';
  const newBalance = shop.balance + orderTotal - pay;

  let nextVisit: Draft['nextVisit'] = null;
  if (a.next_visit_date) {
    const d = new Date(a.next_visit_date + 'T10:00:00');
    const today = new Date(); today.setHours(0, 0, 0, 0);
    if (isNaN(+d)) problems.push(`Next visit date "${a.next_visit_date}" not understood`);
    else if (d < today) problems.push(`Next visit date ${a.next_visit_date} is in the past`);
    else nextVisit = { date: a.next_visit_date, label: formatDate(a.next_visit_date) };
  }

  const prev = a.draft_id ? s.drafts.find((d) => d.id === a.draft_id) : undefined;
  if (prev && ['committed', 'cancelled'].includes(prev.status)) return { ok: false, error: `Draft ${prev.id} is already ${prev.status}. Start a new one.` };

  const changes: string[] = [];
  if (prev) {
    const fmt = (l: LineItem[]) => l.map((x) => `${x.qty} ${x.name}`).join(', ');
    if (fmt(prev.items) !== fmt(items)) changes.push(`items: ${fmt(prev.items) || '—'} → ${fmt(items)}`);
    if (prev.payment.amount !== pay) changes.push(`payment: ${inr(prev.payment.amount)} → ${inr(pay)}`);
    if ((prev.nextVisit?.date || '') !== (nextVisit?.date || '')) changes.push(`next visit: ${prev.nextVisit?.label || '—'} → ${nextVisit?.label || '—'}`);
  }

  const overLimit = newBalance > shop.creditLimit;
  const id = prev?.id ?? store.nextId('ENT');
  const now = Date.now();
  const draft: Draft = {
    id,
    shopId: shop.id,
    items,
    orderTotal,
    payment: { amount: pay, mode: mode as Draft['payment']['mode'] },
    nextVisit,
    prevBalance: shop.balance,
    newBalance,
    notes: problems,
    version: (prev?.version ?? 0) + 1,
    changes,
    repId: prev?.repId ?? rep,
    messages: prev?.messages ?? [],
    requests: prev?.requests,
    // Any edit must be confirmed again: a corrected sent order goes back to the shop as the new version; anything else is sent again.
    status: correcting ? 'awaiting_shopkeeper' : 'draft',
    wa: correcting ? correcting.wa : undefined,
    createdAt: prev?.createdAt ?? now,
    updatedAt: now,
    // Owner approval only when the rep asks for it (request_owner_approval). Going over the limit is just a warning.
    ownerApproval: prev?.ownerApproval,
  };
  store.set((st) => {
    const i = st.drafts.findIndex((d) => d.id === id);
    if (i >= 0) st.drafts[i] = draft; else st.drafts.push(draft);
    st.activeDraftId = id;
  });

  const readback =
    `${shop.name}: ` +
    (items.length ? items.map((x) => `${x.qty} ${x.unit} ${x.name}`).join(', ') + ` = ${inr(orderTotal)}` : 'no items') +
    (pay ? `; ${inr(pay)} ${mode} received` : '; no payment') +
    `; balance ${inr(shop.balance)} → ${inr(newBalance)}` +
    (nextVisit ? `; next visit ${nextVisit.label}` : '');

  return {
    ok: true,
    draft_id: id,
    version: draft.version,
    readback,
    order_total: orderTotal,
    new_balance: newBalance,
    problems,
    ...(unresolved.length ? { not_added: unresolved } : {}),
    changes,
    over_credit_limit: overLimit,
    next_step: (overLimit && !(prev && prev.newBalance > shop.creditLimit)
      ? `Heads-up only: new balance ${inr(newBalance)} is above this shop's limit ${inr(shop.creditLimit)}. Mention it ONCE in a few words. Do NOT ask the owner unless the rep asks. ` : '') +
      (sentBefore ? `The earlier order (${sentBefore.id}) was already sent and is NOT changed. This is a NEW separate order for ${shop.name}; say so in a few words ("naya order"). ` : '') +
       (correcting ? `Corrected. The shop now sees the new list (version ${draft.version}) and must confirm it. Do NOT call request_shopkeeper_confirmation again. Say in a few words, in the user's language, what changed and that the shop will confirm.` : store.get().session?.role === 'owner' ? 'Now call request_shopkeeper_confirmation for this draft_id in the same turn (the shopkeeper confirms every order; never ask the kharidaar "Bhej dun?"), then say in one line it went to the dukaandaar for confirmation.' : 'The list is on the rep\'s screen. Say what you added in a few words. Keep listening for more items. Call request_shopkeeper_confirmation when the rep says to send or presses Send.'),
    ...(sentBefore ? { new_order: true, earlier_order_unchanged: sentBefore.id } : {}),
  };
}

// ───────────────────────── owner approval ─────────────────────────
export function requestOwnerApproval(draftId: string, reason: string) {
  const d = store.get().drafts.find((x) => x.id === draftId);
  if (!d) return { ok: false, error: 'Unknown draft' };
  const malik = d.repId ? ownerOf(d.repId) : undefined;
  if (!malik) return { ok: false, error: 'This rep has no malik yet. Tell them to join their malik\'s team in the Me tab first.' };
  store.set((s) => {
    const x = s.drafts.find((y) => y.id === draftId)!;
    x.status = 'owner_approval';
    const sh = s.shops.find((y) => y.id === x.shopId);
    x.ownerApproval = { reason: reason || (sh && x.newBalance > sh.creditLimit ? `New balance ${inr(x.newBalance)} exceeds credit limit ${inr(sh.creditLimit)}` : 'Rep asked the owner'), status: 'pending' };
  });
  log('approval', 'Owner approval requested', { detail: reason });
  return { ok: true, status: 'pending', malik: malik.name, message: 'Owner has been notified on the dashboard. Tell the rep we are waiting for the owner. You will get an [EVENT] when the owner decides.' };
}

/** Every order: rep → malik → shopkeeper. With no malik (independent rep) it goes straight to the shopkeeper. */
export function sendOrder(draftId: string) {
  const s = store.get();
  const d = s.drafts.find((x) => x.id === draftId);
  if (!d) return { ok: false, error: 'Unknown draft' };
  if (d.status === 'owner_approval') return { ok: true, status: 'with_malik', message: 'Already with the malik. Do not send again.' };
  if (d.status !== 'draft') return { ok: false, error: `This list is already ${d.status}.` };
  // The malik books orders himself: no approval step, straight to the shopkeeper.
  if (s.users.find((u) => u.id === d.repId)?.role === 'owner') {
    if (!d.items.some((i) => !i.off) && !d.payment.amount && !d.requests?.length) return { ok: false, error: 'Nothing to send: every item is unticked.' };
    store.set((st) => {
      const x = st.drafts.find((y) => y.id === draftId)!;
      x.items = x.items.filter((i) => !i.off);
      x.orderTotal = sumItems(x.items);
      x.newBalance = x.prevBalance + x.orderTotal - x.payment.amount;
    });
    return requestShopkeeperConfirmation(draftId);
  }
  const malik = d.repId ? ownerOf(d.repId) : undefined;
  if (!malik) return { ok: false, no_malik: true, error: 'Orders go to the malik first, and this rep has not joined a malik yet. Tell the rep: Me tab → My malik → send a request.' };
  if (d.ownerApproval?.status === 'approved') return requestShopkeeperConfirmation(draftId);
  if (!d.items.some((i) => !i.off) && !d.payment.amount && !d.requests?.length) return { ok: false, error: 'Nothing to send: every item is unticked.' };
  store.set((st) => {
    const x = st.drafts.find((y) => y.id === draftId)!;
    x.items = x.items.filter((i) => !i.off);
    x.orderTotal = sumItems(x.items);
    x.newBalance = x.prevBalance + x.orderTotal - x.payment.amount;
    x.status = 'owner_approval';
    const sh = st.shops.find((y) => y.id === x.shopId);
    const over = !!sh && x.newBalance > sh.creditLimit;
    x.ownerApproval = { reason: over ? `Over credit limit: balance ${inr(x.newBalance)}, limit ${inr(sh!.creditLimit)}` : 'Order review', status: 'pending' };
    x.updatedAt = Date.now();
  });
  log('approval', `Order sent to malik ${malik.name}`, { ok: true, detail: draftId });
  return { ok: true, status: 'with_malik', malik: malik.name, over_credit_limit: store.get().drafts.find((y) => y.id === draftId)?.ownerApproval?.reason.startsWith('Over') || undefined, message: `Sent to malik ${malik.name}${store.get().drafts.find((y) => y.id === draftId)?.ownerApproval?.reason.startsWith('Over') ? ' for approval, because it is above the shop\'s credit limit' : ''}. After the malik approves it goes to the shopkeeper's app automatically. Tell the rep in a few words. Do not send again.` };
}

/** Malik approves (with any items he unticked removed) → goes on to the shopkeeper. Or rejects. */
export function ownerDecide(draftId: string, approve: boolean, note?: string) {
  const d0 = store.get().drafts.find((y) => y.id === draftId);
  if (!d0 || d0.status !== 'owner_approval') return { ok: false };
  store.set((s) => {
    const x = s.drafts.find((y) => y.id === draftId)!;
    x.ownerApproval = { ...(x.ownerApproval || { reason: 'Order review' }), status: approve ? 'approved' : 'rejected', at: Date.now() };
    x.status = approve ? 'draft' : 'cancelled';
    if (note) x.messages = [...(x.messages || []), { id: store.nextId('MSG'), from: 'malik', text: note, at: Date.now() }];
  });
  log('approval', approve ? 'Malik approved the order' : 'Malik rejected the order', { ok: approve, detail: draftId });
  const sh = store.get().shops.find((x) => x.id === d0.shopId);
  if (approve) {
    const r = requestShopkeeperConfirmation(draftId);
    notifyRep(`[EVENT] The malik APPROVED the order for ${sh?.name}; it is now in the shopkeeper's app. Tell the rep in one short line. Do not send again.`, d0.repId);
    return r;
  }
  notifyRep(`[EVENT] The malik did NOT approve the order for ${sh?.name}${note ? ` (${note})` : ''}; it is cancelled. Tell the rep in one line.`, d0.repId);
  return { ok: true };
}

// ───────────────────────── Shopkeeper's Munshi app (push; WhatsApp only as backup) ─────────────────────────
export function requestShopkeeperConfirmation(draftId: string) {
  const s = store.get();
  const d = s.drafts.find((x) => x.id === draftId);
  if (!d) return { ok: false, error: 'Unknown draft' };
  if (d.status === 'owner_approval' && d.ownerApproval?.status === 'pending') {
    log('guard', 'Blocked: owner approval pending', { ok: false, detail: d.id });
    return { ok: false, blocked: true, error: 'Owner approval is still pending. Wait for it.' };
  }
  if (!d.items.some((i) => !i.off) && !d.payment.amount && !d.requests?.length) return { ok: false, error: 'Nothing to send: every item is unticked.' };
  const shop = s.shops.find((x) => x.id === d.shopId)!;
  const network = s.settings.network;
  const net = NETWORKS[network];
  const sentAt = Date.now();
  store.set((st) => {
    const x = st.drafts.find((y) => y.id === draftId)!;
    // Only the items the rep kept ticked go to the shopkeeper.
    x.items = x.items.filter((i) => !i.off);
    x.orderTotal = sumItems(x.items);
    x.newBalance = x.prevBalance + x.orderTotal - x.payment.amount;
    x.status = 'awaiting_shopkeeper';
    x.wa = { sentAt, network };
    x.confirmation = undefined;
  });
  log('whatsapp', `Sent to ${shop.owner}'s Munshi app`, { detail: `push over ${net.label}` });

  // Delivery happens asynchronously, like a real webhook.
  (async () => {
    const failed = Math.random() < net.fail;
    await sleep(failed ? 6000 : rand(net.deliverMs[0], net.deliverMs[1]));
    store.set((st) => {
      const x = st.drafts.find((y) => y.id === draftId);
      if (!x?.wa || x.wa.sentAt !== sentAt) return;
      if (failed) x.wa.failed = true; else x.wa.deliveredAt = Date.now();
    });
    if (failed) {
      log('error', "Shopkeeper's phone has no signal", { ok: false, detail: 'Will auto-retry; WhatsApp/SMS backup queued.' });
      notifyRep(`[EVENT] Could not reach ${shop.owner}'s phone for ${draftId} (no signal). It will retry automatically when their signal returns. Tell the rep briefly.`, d.repId);
    } else {
      const ms = Date.now() - sentAt;
      metric('whatsapp', ms, 'delivered');
      log('whatsapp', 'Delivered ✓✓', { ms, ok: true });
    }
  })();

  return {
    ok: true,
    status: 'sent',
    to: `${shop.owner} (Munshi app)`,
    message: `Sent to ${shop.owner}'s own Munshi app. They can untick items they cannot supply, change prices or add a note — the shopkeeper has the final say. Tell the rep briefly. Do NOT commit yet: you will receive an [EVENT] when the shopkeeper confirms or rejects.`,
  };
}

/** Called by the shopkeeper phone UI when they tap Confirm / reply by voice / reject. */
export type PriceEdit = { sku: string; rate: number };

/** Shopkeeper's final say: new rates per line and/or an order discount, applied before confirming. */
function applyShopEdits(st: State, draftId: string, edits: PriceEdit[], discountPct: number) {
  const x = st.drafts.find((y) => y.id === draftId)!;
  const changes: string[] = [];
  x.items = x.items.map((i) => {
    const e = edits.find((q) => q.sku === i.sku);
    let rate = e ? Math.max(0, Math.round(e.rate)) : i.rate;
    if (discountPct > 0) rate = Math.round(rate * (1 - discountPct / 100));
    if (rate !== i.rate) changes.push(`${i.name}: ${inr(i.rate)} → ${inr(rate)}/peti`);
    return { ...i, rate, amount: rate * i.qty };
  });
  if (!changes.length) return [];
  x.orderTotal = sumItems(x.items);
  x.newBalance = x.prevBalance + x.orderTotal - x.payment.amount;
  x.changes = [`Shopkeeper price: ${changes.join(', ')}${discountPct ? ` (incl. ${discountPct}% discount)` : ''}`];
  x.version += 1;
  return changes;
}

export function recordShopkeeperReply(draftId: string, c: Omit<Confirmation, 'distanceM'>, edits: PriceEdit[] = [], discountPct = 0) {
  const s = store.get();
  const d = s.drafts.find((x) => x.id === draftId);
  if (!d) return;
  const shop = s.shops.find((x) => x.id === d.shopId)!;
  const distance = distanceM(c.gps, shop.gps);
  const verified = c.verified;
  const reason = c.reason + (distance > 250 ? ` · replied from ${(distance / 1000).toFixed(1)} km away (own phone)` : '');
  const conf: Confirmation = { ...c, distanceM: distance, verified, reason };
  let priceChanges: string[] = [];
  store.set((st) => {
    if (verified) priceChanges = applyShopEdits(st, draftId, edits, discountPct);
    const x = st.drafts.find((y) => y.id === draftId)!;
    x.confirmation = conf;
    const changed = priceChanges.length > 0 || x.items.some((i) => i.unavailable);
    x.status = !verified ? 'disputed' : changed ? 'shop_verified' : 'confirmed';
    if (x.wa) x.wa.readAt = x.wa.readAt ?? Date.now();
  });
  if (d.wa) metric('confirm', Date.now() - d.wa.sentAt, c.method);
  log('confirm', verified ? `Shopkeeper CONFIRMED (${c.method})` : `Shopkeeper NOT verified (${c.method})`, {
    ok: verified,
    detail: reason,
    ms: d.wa ? Date.now() - d.wa.sentAt : undefined,
  });
  const meta = `method=${c.method}${c.speakerScore != null ? `, voice match ${c.speakerScore.toFixed(2)} (threshold ${c.speakerThreshold?.toFixed(2)})` : ''}, ${distance} m from shop, ${new Date(c.at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}${c.transcript ? `, said: "${c.transcript}"` : ''}`;
  const dropped = d.items.filter((i) => i.unavailable).map((i) => i.name);
  notifyRep(
      verified
        ? `[EVENT] Shopkeeper ${shop.owner} CHECKED ${draftId} (${meta}).${dropped.length ? ` Not available: ${dropped.join(', ')} (struck off; not billed).` : ''}${priceChanges.length ? ` The shopkeeper set final prices (they have the final say): ${priceChanges.join('; ')}. New total ${inr(store.get().drafts.find((y) => y.id === draftId)!.orderTotal)}. Mention this to the rep in one line.` : ''} ${dropped.length || priceChanges.length ? `Tell the rep the changes in ONE short line and ask for the final OK. When the rep says yes (or taps Final OK) call commit_entry for ${draftId}. If the rep wants to change the list, call prepare_entry again.` : `No changes: call commit_entry for ${draftId} now.`}`
        : `[EVENT] Shopkeeper confirmation for ${draftId} NOT accepted: ${reason} (${meta}). Do NOT commit. Tell the rep what happened and what to fix.`,
      d.repId
  );
  // Safety net: if Munshi is not running on the rep's phone, save it anyway (the two-sided yes is already in).
  if (verified) setTimeout(() => { if (store.get().drafts.find((y) => y.id === draftId)?.status === 'confirmed') commitEntry(draftId); }, 5000);
}

// ───────────────────────── commit_entry ─────────────────────────
export async function commitEntry(draftId: string) {
  const s = store.get();
  const d = s.drafts.find((x) => x.id === draftId);
  if (!d) return { ok: false, error: 'Unknown draft' };
  if (d.status === 'committed') return { ok: true, already: true, message: 'Already saved.' };
  if (!['confirmed', 'shop_verified'].includes(d.status) || !d.confirmation?.verified) {
    log('guard', `Commit BLOCKED for ${draftId}`, { ok: false, detail: `Status is "${d.status}". Two-sided yes (Do-taraf haan) is required before anything is saved.` });
    return { ok: false, blocked: true, error: `Cannot save: shopkeeper has not confirmed (status ${d.status}). Wait for the [EVENT].` };
  }
  const shop = s.shops.find((x) => x.id === d.shopId)!;
  const steps: { name: string; ms: number; detail: string }[] = [];
  const supplied = d.items.filter((i) => !i.unavailable && !i.off);
  const step = async (name: string, detail: string, fn: () => void) => {
    const t = performance.now();
    await sleep(rand(80, 260));
    fn();
    const ms = Math.round(performance.now() - t);
    steps.push({ name, ms, detail });
    metric('tool', ms, name);
    log('backend', name, { detail, ms, ok: true });
  };

  let bal = shop.balance;
  const ref = d.id;
  if (supplied.length)
    await step('order_book.append', `${supplied.map((i) => `${i.qty}× ${i.name}`).join(', ')} = ${inr(d.orderTotal)}`, () =>
      store.set((st) => {
        st.orders.push({ id: ref + '-O', draftId: d.id, shopId: d.shopId, items: supplied, total: d.orderTotal, at: Date.now() });
        bal += d.orderTotal;
        st.ledger.push({ id: ref + '-S', shopId: d.shopId, at: Date.now(), type: 'sale', amount: d.orderTotal, balanceAfter: bal, ref });
        supplied.forEach((i) => { const p = st.products.find((x) => x.sku === i.sku); if (p) { p.stockPeti = Math.round((p.stockPeti - (i.unit === 'packet' ? i.qty / p.packsPerPeti : i.qty)) * 100) / 100; (p as any).updatedAt = Date.now(); } });
      })
    );
  if (d.payment.amount)
    await step('ledger.record_payment', `${inr(d.payment.amount)} ${d.payment.mode} · balance now ${inr(d.newBalance)}`, () =>
      store.set((st) => {
        bal -= d.payment.amount;
        st.ledger.push({ id: ref + '-P', shopId: d.shopId, at: Date.now(), type: 'payment', amount: d.payment.amount, mode: d.payment.mode, balanceAfter: bal, ref });
      })
    );
  if (d.nextVisit)
    await step('calendar.book_visit', `${shop.name} · ${d.nextVisit.label}`, () =>
      store.set((st) => { st.visits.push({ id: ref + '-V', shopId: d.shopId, date: d.nextVisit!.date, label: d.nextVisit!.label, bookedAt: Date.now() }); })
    );
  const receiptId = 'RCPT-' + d.id.split('-')[1];
  const upiL = d.newBalance > 0 ? upiLink(d.newBalance, receiptId, d.repId) : '';
  const upi = upiL ? { amount: d.newBalance, link: upiL } : undefined;
  await step('app.send_receipt', `${receiptId} → ${shop.owner}${upi ? ` · UPI link for ${inr(upi.amount)}` : ''}`, () =>
    store.set((st) => {
      st.receipts.push({
        upi,
        id: receiptId,
        shopId: d.shopId,
        at: Date.now(),
        text: `${supplied.map((i) => `${i.qty} ${i.unit} ${i.name}`).join(', ')}${d.payment.amount ? ` · ${inr(d.payment.amount)} ${d.payment.mode} received` : ''} · Balance ${inr(d.newBalance)}${d.nextVisit ? ` · Next visit ${d.nextVisit.label}` : ''}`,
      });
    })
  );
  store.set((st) => {
    const x = st.drafts.find((y) => y.id === draftId)!;
    x.status = 'committed';
    x.committedAt = Date.now();
    x.receiptId = receiptId;
    const sh = st.shops.find((y) => y.id === d.shopId)!;
    sh.balance = d.newBalance;
  });
  return { ok: true, saved: steps.map((x) => x.name), receipt_id: receiptId, new_balance: d.newBalance, next_visit: d.nextVisit?.label };
}

export function cancelEntry(draftId: string, reason: string) {
  const d0 = store.get().drafts.find((y) => y.id === draftId);
  if (!d0) return { ok: false, error: 'No such order' };
  if (d0.status === 'committed') return { ok: false, error: 'The shop already confirmed it and it is saved in the books. It cannot be cancelled now; tell the user to ask the shop.' };
  if (d0.status === 'cancelled') return { ok: true, already: true };
  store.set((st) => {
    const x = st.drafts.find((y) => y.id === draftId);
    if (x && x.status !== 'committed') x.status = 'cancelled';
  });
  log('backend', `Entry ${draftId} cancelled`, { detail: reason });
  return { ok: true };
}

// ───────────────────────── query_books ─────────────────────────
export function queryBooks(scope: 'shop' | 'today' | 'visits', shopQuery?: string) {
  const s = store.get();
  const name = (id: string) => s.shops.find((x) => x.id === id)?.name;
  if (scope === 'shop') {
    const r = findShop(shopQuery || '');
    if (!('shop_id' in r) || !r.shop_id) return r;
    const sh = s.shops.find((x) => x.id === r.shop_id)!;
    return {
      shop: sh.name,
      owner: sh.owner,
      balance_due: sh.balance,
      credit_limit: sh.creditLimit,
      last_order: r.last_order,
      last_visit_days_ago: sh.history?.daysAgo,
      ledger_today: s.ledger.filter((l) => l.shopId === sh.id).map((l) => `${l.type} ${inr(l.amount)} → balance ${inr(l.balanceAfter)}`),
      next_visit: s.visits.filter((v) => v.shopId === sh.id).map((v) => v.label)[0] ?? null,
    };
  }
  if (scope === 'visits') return { visits: s.visits.map((v) => ({ date: v.label, shop: name(v.shopId) })) };
  const done = s.drafts.filter((d) => d.status === 'committed');
  return {
    verified_entries: done.length,
    sales_total: done.reduce((a, d) => a + d.orderTotal, 0),
    cash_collected: done.reduce((a, d) => a + d.payment.amount, 0),
    pending_shopkeeper: s.drafts.filter((d) => d.status === 'awaiting_shopkeeper').map((d) => name(d.shopId)),
    pending_owner: s.drafts.filter((d) => d.status === 'owner_approval').map((d) => name(d.shopId)),
    shops_over_80pct_credit: s.shops.filter((x) => x.balance / x.creditLimit > 0.8).map((x) => x.name),
  };
}

// ───────────────────────── WhatsApp auto-retry ─────────────────────────
/** Re-send undelivered confirmations (called when the network comes back + on a timer). */
export function retryUndelivered() {
  const s = store.get();
  if (s.settings.network === 'offline') return;
  s.drafts
    .filter((d) => d.status === 'awaiting_shopkeeper' && d.wa?.failed)
    .forEach((d) => {
      const n = (s.waRetries[d.id] || 0) + 1;
      store.set((st) => { st.waRetries[d.id] = n; });
      log('whatsapp', `Auto-retry #${n}: signal is back`, { detail: `Re-sending ${d.id} on ${NETWORKS[s.settings.network].label}` });
      requestShopkeeperConfirmation(d.id);
    });
}

// ───────────────────────── UPI (free, no gateway) ─────────────────────────
/** Who receives UPI money: the rep's malik (company), else the rep. Empty when nobody has set a UPI ID. */
export function upiPayee(repId = currentRepId()) {
  const s = store.get();
  const rep = s.users.find((u) => u.id === repId);
  const malik = rep?.teamStatus === 'active' ? s.users.find((u) => u.id === rep.ownerId) : undefined;
  if (malik?.upiId) return { id: malik.upiId, name: malik.company || malik.name };
  if (rep?.upiId) return { id: rep.upiId, name: rep.name };
  return null;
}
/** UPI QR for a person: a malik gets his own; a rep gets the malik's (or own). */
export function upiLinkFor(userId: string) {
  const u = store.get().users.find((x) => x.id === userId);
  if (u?.role === 'shop') return u.upiId ? `upi://pay?${new URLSearchParams({ pa: u.upiId, pn: u.name, cu: 'INR' })}` : '';
  if (u?.role === 'owner') return u.upiId ? `upi://pay?${new URLSearchParams({ pa: u.upiId, pn: u.company || u.name, cu: 'INR' })}` : '';
  return upiLink(0, '', userId);
}
export function upiLink(amount: number, ref: string, repId?: string) {
  const p = upiPayee(repId);
  if (!p) return '';
  const q = new URLSearchParams({ pa: p.id, pn: p.name, cu: 'INR', ...(amount > 0 ? { am: String(Math.round(amount)), tn: `${ref} balance` } : {}) });
  return `upi://pay?${q.toString()}`;
}

// ───────────────────────── reorder nudges ─────────────────────────
/** From the shop's order history: which items are about to run out (≤1 day of stock left). */
export function reorderSuggestions(shopId: string) {
  const s = store.get();
  const sh = s.shops.find((x) => x.id === shopId);
  if (!sh?.history?.items) return [];
  const orderedToday = new Set(s.orders.filter((o) => o.shopId === shopId).flatMap((o) => o.items.map((i) => i.sku)));
  return sh.history.items
    .filter((i) => !orderedToday.has(i.sku))
    .map((i) => {
      const p = s.products.find((x) => x.sku === i.sku)!;
      const perDay = i.qty / i.cycleDays;
      const daysLeft = Math.round(i.cycleDays - sh.history!.daysAgo);
      const short = p.name.replace(/ \d+g$/, '');
      return {
        sku: i.sku,
        product: p.name,
        daysLeft,
        suggestQty: Math.ceil(i.qty * 1.05),
        text:
          daysLeft <= 0
            ? `${short}: ${sh.history!.daysAgo} din pehle ${i.qty} peti li thi (~${perDay.toFixed(1)}/din) — ab tak khatam ho chuka hoga. ${Math.ceil(i.qty * 1.05)} peti suggest karo.`
            : `${short}: ~${daysLeft} din ka stock bacha hai. Aaj poochh lo.`,
      };
    })
    .filter((r) => r.daysLeft <= 1)
    .sort((a, b) => a.daysLeft - b.daysLeft);
}

// ───────────────────────── tomorrow's route ─────────────────────────
export function planRoute(): Omit<import('./store').RoutePlan, 'at' | 'narrative' | 'model'> {
  const s = store.get();
  const t = new Date(); t.setDate(t.getDate() + 1);
  const tomorrow = t.toISOString().slice(0, 10);
  const rep = currentRepId();
  const cands = s.shops.filter((sh) => !rep || linkOf(rep, sh.id)?.status === 'connected').map((sh) => {
    const reasons: string[] = [];
    let score = 0;
    if (s.visits.some((v) => v.shopId === sh.id && v.date === tomorrow)) { reasons.push('visit booked for tomorrow'); score += 5; }
    const due = sh.balance / sh.creditLimit;
    if (sh.balance >= 5000) { reasons.push(`collect ${inr(sh.balance)} udhaar${due > 0.8 ? ' (near limit)' : ''}`); score += due > 0.8 ? 4 : 2; }
    // reorder due by tomorrow
    const days = (sh.history?.daysAgo ?? 0) + 1;
    const runningOut = (sh.history?.items || []).filter((i) => i.cycleDays - days <= 1 && !s.orders.some((o) => o.shopId === sh.id && o.items.some((x) => x.sku === i.sku)));
    if (runningOut.length) { reasons.push(`reorder due: ${runningOut.map((i) => s.products.find((p) => p.sku === i.sku)!.name.replace(/ \d+g$/, '')).join(', ')}`); score += 3; }
    if (s.drafts.some((d) => d.shopId === sh.id && ['awaiting_shopkeeper', 'disputed'].includes(d.status))) { reasons.push('confirmation pending'); score += 3; }
    return { sh, reasons, score };
  }).filter((c) => c.score >= 2);
  // nearest-neighbour route from the godown
  const stops: { shopId: string; name: string; area: string; reasons: string[]; km: number }[] = [];
  let at: { lat: number; lng: number } = DEPOT;
  let total = 0;
  const left = [...cands];
  while (left.length) {
    left.sort((a, b) => distanceM(at, a.sh.gps) / (1 + a.score * 0.15) - distanceM(at, b.sh.gps) / (1 + b.score * 0.15));
    const n = left.shift()!;
    const km = distanceM(at, n.sh.gps) / 1000;
    total += km;
    stops.push({ shopId: n.sh.id, name: n.sh.name, area: n.sh.area, reasons: n.reasons, km: +km.toFixed(1) });
    at = n.sh.gps;
  }
  return { date: tomorrow, stops, totalKm: +total.toFixed(1) };
}

// ───────────────────────── offline queue ─────────────────────────
export const offlineKey = (id: string) => `munshi-offline-${id}`;

// ───────────────────────── shops, links, catalog ─────────────────────────
export const sumItems = (items: LineItem[]) => items.filter((i) => !i.unavailable && !i.off).reduce((t, x) => t + x.amount, 0);
export const normPhone = (p: string) => p.replace(/\D/g, '').slice(-10);

/** Create a shop record (shopkeeper signing up, or a rep adding a shop that is not on Munshi yet). */
export function createShop(a: { name: string; owner?: string; area?: string; phone: string; gps?: { lat: number; lng: number }; pinned?: boolean; source: 'map' | 'phone' | 'self' | 'demo'; addedBy?: string }) {
  const phone = normPhone(a.phone);
  const existing = store.get().shops.find((x) => x.phone === phone);
  if (existing) return existing;
  const shop = {
    id: store.nextId('SH'),
    name: a.name.trim(),
    owner: a.owner?.trim() || a.name.trim().split(' ')[0],
    area: a.area?.trim() || '',
    whatsapp: '',
    phone,
    gps: a.gps || here(),
    pinned: !!a.pinned,
    balance: 0,
    creditLimit: 10000,
    aliases: [a.name.toLowerCase(), (a.owner || '').toLowerCase()].filter(Boolean),
    source: a.source,
    addedBy: a.addedBy,
  };
  store.set((st) => { st.shops.push(shop); });
  log('backend', a.source === 'self' ? `Shop registered: ${shop.name}` : `Shop added: ${shop.name}`, { detail: `${a.source} · ${phone.slice(0, 2)}•••${phone.slice(-2)}`, ok: true });
  return shop;
}

/** Rep (or shopkeeper) asks to link. Orders flow only after the other side accepts. */
export function requestLink(repId: string, shopId: string, by: 'rep' | 'shop' = 'rep') {
  const s = store.get();
  const shop = s.shops.find((x) => x.id === shopId);
  if (!shop) return { ok: false, error: 'Unknown shop' };
  const cur = linkOf(repId, shopId);
  if (cur?.status === 'blocked') return { ok: false, error: `${shop.name} has blocked requests.`, status: 'blocked' as const };
  if (cur?.status === 'connected') return { ok: true, status: 'connected' as const };
  // If the other side already asked, this request completes the handshake.
  const status: Link['status'] = cur?.status === 'pending' && cur.requestedBy !== by ? 'connected' : 'pending';
  const g = s.myGps;
  const from = by === 'rep' ? (g ? { lat: g.lat, lng: g.lng } : undefined) : cur?.from;
  const link: Link = { id: `${repId}~${shopId}`, repId, shopId, status, requestedBy: status === 'connected' ? cur!.requestedBy : by, at: Date.now(), from };
  store.set((st) => {
    const i = st.links.findIndex((l) => l.id === link.id);
    if (i >= 0) st.links[i] = link; else st.links.push(link);
  });
  const rep = s.users.find((u) => u.id === repId);
  log('approval', status === 'connected' ? `${rep?.name} ↔ ${shop.name} linked` : `Link request: ${by === 'rep' ? `${rep?.name} → ${shop.name}` : `${shop.name} → ${rep?.name}`}`, { ok: true });
  return { ok: true, status };
}

export function respondLink(linkId: string, status: 'connected' | 'denied' | 'blocked') {
  const l = store.get().links.find((x) => x.id === linkId);
  if (!l) return;
  const sh = store.get().shops.find((x) => x.id === l.shopId)!;
  store.set((st) => {
    st.links.find((x) => x.id === linkId)!.status = status;
    if (status !== 'connected') st.drafts.forEach((d) => { if (d.shopId === l.shopId && d.repId === l.repId && !['committed', 'cancelled'].includes(d.status)) d.status = 'cancelled'; });
  });
  log('approval', status === 'connected' ? `${sh.name} accepted the link` : status === 'denied' ? `${sh.name} declined the link` : `${sh.name} BLOCKED the rep`, { ok: status === 'connected' });
  notifyRep(
    status === 'connected'
      ? `[EVENT] ${sh.name} accepted the link request. The rep can now order for them. Tell the rep in one line.`
      : `[EVENT] ${sh.name} ${status === 'denied' ? 'declined the link request' : 'blocked further requests'}. Tell the rep in one line.`,
    l.repId
  );
}

export function removeLink(linkId: string) {
  store.set((st) => { const l = st.links.find((x) => x.id === linkId); if (l) l.status = 'removed'; });
  log('backend', 'Shop removed from rep list', { detail: linkId });
}

/** Shopkeeper ticks / unticks an item they can supply. The rep sees it struck through at once. */
export function setItemAvailable(draftId: string, sku: string, available: boolean) {
  const d = store.get().drafts.find((x) => x.id === draftId);
  if (!d) return;
  store.set((st) => {
    const x = st.drafts.find((y) => y.id === draftId)!;
    const it = x.items.find((i) => i.sku === sku);
    if (!it) return;
    it.unavailable = !available;
    x.orderTotal = sumItems(x.items);
    x.newBalance = x.prevBalance + x.orderTotal - x.payment.amount;
  });
  const it = d.items.find((i) => i.sku === sku);
  log('confirm', available ? `Shopkeeper ticked ${it?.name}` : `Shopkeeper cannot supply ${it?.name}`, { ok: available });
  if (!available) notifyRep(`[EVENT] Shopkeeper unticked ${it?.name} on ${draftId}: they cannot supply it (shown struck off). Tell the rep in a few words.`, d.repId);
}

/** Shopkeeper's note / voice reply turned into real changes ("40 hi ho payega" → qty 40, "tel nahi hai" → struck).
 *  Any change = the shopkeeper's answer: the rep (and malik) get "40 chalega?" with Final OK / Change / Cancel. */
export function applyShopNote(draftId: string, said: string, qtyChanges: { sku: string; qty: number }[] = [], unavailable: string[] = [], voiceId?: string) {
  const s = store.get();
  const d = s.drafts.find((x) => x.id === draftId);
  if (!d || !['awaiting_shopkeeper', 'shop_verified'].includes(d.status)) { if (d) addMessage(draftId, 'shop', said || '🎤', voiceId); return { changed: [] as string[] }; }
  const shop = s.shops.find((x) => x.id === d.shopId)!;
  const changed: string[] = [];
  store.set((st) => {
    const x = st.drafts.find((y) => y.id === draftId)!;
    for (const q of qtyChanges) {
      const it = x.items.find((i) => i.sku === q.sku);
      const n = Math.round(Number(q.qty));
      if (!it || !(n > 0) || n === it.qty) continue;
      it.askedQty = it.askedQty ?? it.qty;
      it.qty = n;
      it.amount = Math.round(it.rate * n);
      changed.push(`${it.name}: ${it.askedQty} → ${n} ${it.unit}`);
    }
    for (const sku of unavailable) { const it = x.items.find((i) => i.sku === sku); if (it && !it.unavailable) { it.unavailable = true; changed.push(`${it.name}: not available`); } }
    x.orderTotal = sumItems(x.items);
    x.newBalance = x.prevBalance + x.orderTotal - x.payment.amount;
    (x.messages ||= []).push({ id: Math.random().toString(36).slice(2, 9), from: 'shop', text: (said || '🎤').trim(), at: Date.now(), voiceId });
    if (changed.length) {
      x.status = 'shop_verified';
      x.changes = [...x.changes.filter((c) => !c.startsWith('Shopkeeper:')), ...changed.map((c) => 'Shopkeeper: ' + c)];
      x.confirmation = { method: 'note', at: Date.now(), gps: shop.gps, distanceM: 0, verified: true, reason: `Shopkeeper replied with changes: ${changed.join('; ')}`, transcript: said };
    }
  });
  notifyRep(changed.length
    ? `[EVENT] Shopkeeper ${shop.owner} replied: "${said}". Changes: ${changed.join('; ')}. New total ${inr(store.get().drafts.find((y) => y.id === draftId)!.orderTotal)}. Ask the rep in ONE short line, e.g. "Dukaandaar sirf 40 lega. 40 chalega?" If they say ANY yes (haan / theek hai / OK / yes / approve / sahi hai / chalega / kar do / done / go ahead) → commit_entry ${draftId}. If they want to cancel → cancel_entry. If they want to change → prepare_entry.`
    : `[EVENT] Shopkeeper wrote on ${draftId}: "${said}". Tell the rep in one short line.`, d.repId);
  log('confirm', changed.length ? `Shopkeeper changed the order: ${changed.join('; ')}` : 'Shopkeeper sent a note', { ok: true, detail: said });
  return { changed };
}

export function addMessage(draftId: string, from: 'rep' | 'shop', text: string, voiceId?: string) {
  const d = store.get().drafts.find((x) => x.id === draftId);
  if (!d || !text.trim()) return;
  store.set((st) => {
    const x = st.drafts.find((y) => y.id === draftId)!;
    (x.messages ||= []).push({ id: Math.random().toString(36).slice(2, 9), from, text: text.trim(), at: Date.now(), voiceId });
  });
  if (from === 'shop') notifyRep(`[EVENT] Shopkeeper wrote on ${draftId}: "${text.trim()}". Tell the rep in one short line.`, d.repId);
}

export function saveCatalog(shopId: string, catalog: { sku: string; rate: number; discountPct: number; listRate?: number }[]) {
  store.set((st) => { st.shops.find((x) => x.id === shopId)!.catalog = catalog; });
  log('backend', 'Shopkeeper updated their price list', { detail: `${catalog.length} items`, ok: true });
}

/** Shopkeeper adds an item that is not in the list yet. */
export function addOwnProduct(name: string, rate: number, packsPerPeti = 1) {
  const p = { sku: 'OWN-' + Date.now().toString(36).toUpperCase(), name: name.trim(), brand: '', aliases: [], packsPerPeti, ratePerPeti: rate, stockPeti: 0, category: 'other', updatedAt: Date.now() };
  store.set((st) => { st.products.push(p as any); });
  log('backend', `New item added: ${p.name}`, { ok: true });
  return p;
}

/** Shopkeeper corrects pack size and stock (in peti) for items. */
export function saveStock(rows: { sku: string; packsPerPeti: number; stockPeti: number }[]) {
  store.set((st) => rows.forEach((r) => { const p = st.products.find((x) => x.sku === r.sku); if (p && r.packsPerPeti > 0 && r.stockPeti >= 0) { p.packsPerPeti = Math.round(r.packsPerPeti); p.stockPeti = Math.round(r.stockPeti); (p as any).updatedAt = Date.now(); } }));
}

export function pinShop(shopId: string, gps: { lat: number; lng: number }, area?: string) {
  store.set((st) => { const sh = st.shops.find((x) => x.id === shopId)!; sh.gps = gps; sh.pinned = true; if (area) sh.area = area; });
  log('backend', 'Shop location pinned on map', { ok: true });
}

/** Items in this shop's own list that are running out (5 peti or less). Used for restock reminders. */
export const LOW_STOCK = 5;
export function lowStock(shopId: string) {
  const s = store.get();
  const sh = s.shops.find((x) => x.id === shopId);
  return (sh?.catalog || []).map((c) => s.products.find((p) => p.sku === c.sku)).filter((p): p is NonNullable<typeof p> => !!p && Math.floor(p.stockPeti) <= LOW_STOCK)
    .map((p) => ({ sku: p.sku, name: p.name, stock: Math.max(0, Math.floor(p.stockPeti)) })).sort((a, b) => a.stock - b.stock);
}

/** Does this shop deal in the product? (no price list = everything) */
/** A shop sells only what its shopkeeper added to My items. */
export const shopSells = (sh: { catalog?: { sku: string }[] }, sku: string) => !!sh.catalog?.some((c) => c.sku === sku);

/** Demo helper: put a few sample shops around a point so the map has something to show. */
export function seedDemoShopsAround(c: { lat: number; lng: number }) {
  const names = [['Laxmi Kirana', 'Ramesh Yadav'], ['Om Sai Provision', 'Deepak Kale'], ['Balaji General Store', 'Venkat Rao'], ['Noor Super Mart', 'Ayesha Sheikh'], ['Shree Krishna Traders', 'Mohan Joshi'], ['Mahalaxmi Daily Needs', 'Pooja Thakre']];
  const made = names.map(([name, owner], i) => {
    const a = (i / names.length) * Math.PI * 2, r = 0.004 + (i % 3) * 0.003;
    return createShop({ name, owner, area: 'Near you', phone: `98${String(70000000 + Math.floor(Math.random() * 9999999)).slice(0, 8)}`, gps: { lat: c.lat + Math.sin(a) * r, lng: c.lng + Math.cos(a) * r }, pinned: true, source: 'demo' });
  });
  store.set((st) => {
    made.forEach((sh) => { if (!st.users.some((u) => u.shopId === sh.id)) st.users.push({ id: 'U-' + sh.id, role: 'shop', name: sh.owner, phone: sh.phone, shopId: sh.id, createdAt: Date.now() }); });
  });
  return made;
}

// ───────────────────────── owner ↔ rep team ─────────────────────────
/** Owner adds a rep by phone/email. Existing rep gets an invite to accept; a new number gets a ready account. */
export function inviteRep(ownerId: string, idText: string, name?: string) {
  const st = store.get();
  const isEmail = idText.includes('@');
  const key = isEmail ? idText.trim().toLowerCase() : normPhone(idText);
  if (!isEmail && key.length !== 10) return { ok: false, error: 'Enter a 10-digit mobile number or an email' };
  const u = st.users.find((x) => x.role === 'rep' && (isEmail ? x.email?.toLowerCase() === key : x.phone === key));
  if (u && u.ownerId && u.ownerId !== ownerId && u.teamStatus === 'active') return { ok: false, error: `${u.name} is already in another malik's team. A rep can be in only one team.` };
  if (u?.ownerId === ownerId && u.teamStatus === 'requested') { respondTeam(u.id, true); return { ok: true, user: u, joined: true }; }
  if (u?.ownerId === ownerId && u.teamStatus === 'active') return { ok: true, user: u, already: true };
  if (u?.invites?.includes(ownerId)) return { ok: true, user: u, already: true };
  store.set((s) => {
    if (u) { const x = s.users.find((y) => y.id === u.id)!; x.invites = [...(x.invites || []), ownerId]; }
    else s.users.push({ id: store.nextId('U'), role: 'rep', name: name?.trim() || 'New rep', createdAt: Date.now(), invites: [ownerId], ...(isEmail ? { email: key } : { phone: key }) });
  });
  log('approval', `Team invite sent`, { detail: `${name || key}`, ok: true });
  return { ok: true };
}
/** Malik answers a rep's join request (ownerId already set on the rep). */
export function respondTeam(repId: string, accept: boolean) {
  store.set((s) => { const u = s.users.find((x) => x.id === repId)!; if (accept) { u.teamStatus = 'active'; u.invites = []; u.joinedAt = Date.now(); } else { u.ownerId = undefined; u.teamStatus = undefined; } });
}
/** Rep answers one malik's invite. Accepting joins that team and clears the other invites. */
export function answerInvite(repId: string, ownerId: string, accept: boolean) {
  store.set((s) => {
    const u = s.users.find((x) => x.id === repId)!;
    if (accept) { u.ownerId = ownerId; u.teamStatus = 'active'; u.invites = []; u.joinedAt = Date.now(); }
    else u.invites = (u.invites || []).filter((o) => o !== ownerId);
  });
}
/** Malik takes back an invite. */
export function cancelInvite(repId: string, ownerId: string) {
  store.set((s) => { const u = s.users.find((x) => x.id === repId); if (u) u.invites = (u.invites || []).filter((o) => o !== ownerId); });
}
export function removeFromTeam(repId: string) {
  store.set((s) => { const u = s.users.find((x) => x.id === repId)!; u.ownerId = undefined; u.teamStatus = undefined; });
}
/** Anyone edits their own name, mobile/email and (malik) company. The id must stay unique for that role. */
export function updateProfile(userId: string, d: { name: string; id: string; company?: string; upi?: string }) {
  const st = store.get();
  const u = st.users.find((x) => x.id === userId);
  if (!u) return { ok: false, error: 'Unknown user' };
  const name = d.name.trim();
  if (!name) return { ok: false, error: 'Name is required' };
  const isEmail = d.id.includes('@');
  const key = isEmail ? d.id.trim().toLowerCase() : normPhone(d.id);
  if (!isEmail && key.length !== 10) return { ok: false, error: 'Enter a 10-digit mobile number or an email' };
  if (d.upi?.trim() && !/^[\w.\-]{2,}@[a-z]{2,}$/i.test(d.upi.trim())) return { ok: false, error: 'UPI ID looks wrong (like name@okaxis)' };
  if (st.users.some((x) => x.id !== userId && x.role === u.role && (isEmail ? x.email?.toLowerCase() === key : x.phone === key))) return { ok: false, error: 'This number/email is already used by another account' };
  store.set((s) => {
    const x = s.users.find((y) => y.id === userId)!;
    x.name = name;
    if (isEmail) x.email = key; else x.phone = key;
    if (x.role === 'owner') x.company = d.company?.trim() || undefined;
    x.upiId = d.upi?.trim() || undefined;
    if (x.shopId) { const sh = s.shops.find((y) => y.id === x.shopId); if (sh) { sh.owner = name; if (!isEmail) sh.phone = key; } }
    if (s.session?.userId === userId) s.session.name = name;
  });
  return { ok: true };
}

/** Anything outside the price list goes to the shopkeeper as a special request line. Creates the list if needed. */
export function addSpecialRequest(a: { draft_id?: string; shop_id?: string; text: string; qty?: string; needed_by?: string }) {
  const text = String(a.text || '').trim();
  if (!text) return { ok: false, error: 'What is the request?' };
  let s = store.get();
  let d = a.draft_id ? s.drafts.find((x) => x.id === a.draft_id) : s.drafts.find((x) => x.id === s.activeDraftId && !['committed', 'cancelled'].includes(x.status));
  if (!d || ['committed', 'cancelled'].includes(d.status)) {
    const r: any = prepareEntry({ shop_id: a.shop_id || s.focusShopId || '', items: [] });
    if (!r.ok) return r;
    s = store.get();
    d = s.drafts.find((x) => x.id === r.draft_id)!;
  }
  let by: SpecialReq['by'];
  if (a.needed_by) { const dt = new Date(a.needed_by + 'T10:00:00'); if (!isNaN(+dt)) by = { date: a.needed_by, label: formatDate(a.needed_by) }; }
  const req: SpecialReq = { id: store.nextId('REQ'), text, qty: a.qty ? String(a.qty) : undefined, by, status: 'asked' };
  const id = d.id;
  store.set((st) => { const x = st.drafts.find((y) => y.id === id)!; x.requests = [...(x.requests || []), req]; x.updatedAt = Date.now(); st.activeDraftId = id; });
  return { ok: true, draft_id: id, request: `${req.qty ? req.qty + ' ' : ''}${text}${by ? ', by ' + by.label : ''}`, next_step: 'Say in a few words that it is noted as a special request for the shopkeeper. It goes with the list when the rep sends it.' };
}
export function removeSpecialRequest(draftId: string, reqId: string) {
  store.set((st) => { const x = st.drafts.find((y) => y.id === draftId); if (x) x.requests = (x.requests || []).filter((r) => r.id !== reqId); });
}
/** Shopkeeper: yes / no on a special request. The rep hears about it. */
export function answerSpecialRequest(draftId: string, reqId: string, ok: boolean) {
  let txt = '';
  store.set((st) => { const x = st.drafts.find((y) => y.id === draftId); const r = x?.requests?.find((y) => y.id === reqId); if (r) { r.status = ok ? 'ok' : 'no'; txt = `${r.qty ? r.qty + ' ' : ''}${r.text}`; x!.updatedAt = Date.now(); } });
  const d = store.get().drafts.find((y) => y.id === draftId);
  if (txt) notifyRep(`The shopkeeper answered the special request "${txt}": ${ok ? 'YES, they can take it' : 'NO'}. Tell the rep in a few words.`, d?.repId);
}

/** The rep's own linked shops, for "kaun kaun si dukaan hai?". */
export function myShops(query = '') {
  const s = store.get();
  const rep = currentRepId();
  const q = query.trim().toLowerCase();
  const list = s.links.filter((l) => l.repId === rep && l.status === 'connected')
    .map((l) => s.shops.find((x) => x.id === l.shopId)!).filter(Boolean)
    .filter((sh) => !q || `${sh.name} ${sh.owner} ${sh.area}`.toLowerCase().includes(q) || bestSim(q, [sh.name, sh.area, sh.owner]) > 0.45);
  return {
    count: list.length,
    shops: list.slice(0, 10).map((sh) => ({ shop_id: sh.id, name: sh.name, owner: sh.owner, area: sh.area, due: sh.balance })),
    say: list.length ? 'Say the shop names with area in ONE short line (max 6), then ask which one. When the rep picks, call find_shop with that name.' : 'The rep has no linked shops yet. Tell them to add shops from the Shops tab (Find shops).',
  };
}

/** Rep looks for a malik by name, company or mobile. */
export function findOwners(q: string) {
  const s = store.get();
  const qq = q.trim().toLowerCase(), ph = normPhone(q);
  if (qq.length < 2) return [];
  return s.users.filter((u) => u.role === 'owner' && (`${u.name} ${u.company || ''}`.toLowerCase().includes(qq) || (ph.length >= 4 && (u.phone || '').includes(ph)))).slice(0, 6);
}
/** Rep asks to join a malik's team. The malik accepts in Team. */
export function requestJoinOwner(repId: string, ownerId: string) {
  const me = store.get().users.find((x) => x.id === repId);
  if (me?.teamStatus === 'active' && me.ownerId !== ownerId) return { ok: false, error: 'You are already in a team. Leave it first.' };
  store.set((s) => { const u = s.users.find((x) => x.id === repId)!; u.ownerId = ownerId; u.teamStatus = 'requested'; });
  log('approval', 'Rep asked to join a team', { ok: true });
  return { ok: true };
}
/** Malik answers a rep's join request. */
export function answerJoin(repId: string, accept: boolean) { respondTeam(repId, accept); }
/** The rep's malik, only when the team link is active. */
export const ownerOf = (repId: string) => { const s = store.get(); const r = s.users.find((u) => u.id === repId); return r?.teamStatus === 'active' ? s.users.find((u) => u.id === r.ownerId) : undefined; };
/** Reps in this owner's team (active). */
export const teamOf = (ownerId: string) => store.get().users.filter((u) => u.role === 'rep' && u.ownerId === ownerId && u.teamStatus === 'active');

/** Shopkeeper edits their own shop details. The phone number stays: it is their login id. */
export function updateShopDetails(shopId: string, d: { name: string; owner: string; area: string }) {
  const name = d.name.trim(), owner = d.owner.trim(), area = d.area.trim();
  if (!name) return { ok: false, error: 'Shop name is required' };
  store.set((st) => {
    const sh = st.shops.find((x) => x.id === shopId)!;
    sh.name = name; sh.owner = owner || sh.owner; sh.area = area;
    sh.aliases = Array.from(new Set([...sh.aliases, name.toLowerCase(), (owner || '').toLowerCase()].filter(Boolean)));
    st.users.filter((u) => u.shopId === shopId).forEach((u) => { if (owner) u.name = owner; });
    if (st.session?.role === 'shop' && st.session.shopId === shopId && owner) st.session.name = owner;
  });
  log('backend', 'Shop details updated', { detail: name, ok: true });
  return { ok: true };
}

// ───────────────────────── rep ticks + final OK ─────────────────────────
/** Rep ticks / unticks an item on their own list (unticked items are not sent). */
export function setRepTick(draftId: string, sku: string, on: boolean) {
  store.set((st) => {
    const x = st.drafts.find((y) => y.id === draftId);
    const it = x?.items.find((i) => i.sku === sku);
    if (!x || !it) return;
    it.off = !on;
    x.orderTotal = sumItems(x.items);
    x.newBalance = x.prevBalance + x.orderTotal - x.payment.amount;
  });
}

/** Rep accepts the shopkeeper's changes → saved to the books. */
export async function repFinalApprove(draftId: string, by: 'rep' | 'malik' = 'rep') {
  const d = store.get().drafts.find((y) => y.id === draftId);
  if (!d || d.status !== 'shop_verified') return { ok: false };
  log('confirm', by === 'malik' ? 'Malik gave the final OK' : 'Rep gave the final OK', { ok: true, detail: draftId });
  const r = await commitEntry(draftId);
  if (by === 'malik') notifyRep(`The malik accepted the shopkeeper's changes for ${draftId}; the order is saved. Tell the rep in a few words.`, d.repId);
  return r;
}

/** Rep or malik says no to the shopkeeper's changes: the order is cancelled. */
export function rejectShopChanges(draftId: string, by: 'rep' | 'malik') {
  const d = store.get().drafts.find((y) => y.id === draftId);
  if (!d || d.status !== 'shop_verified') return { ok: false };
  cancelEntry(draftId, `${by} cancelled after shopkeeper changes`);
  if (by === 'malik') notifyRep(`The malik cancelled ${draftId} after the shopkeeper's changes. Tell the rep in a few words.`, d.repId);
  return { ok: true };
}

/** Rep wants to change the list after the shopkeeper's check → back to editing. */
export function repReopen(draftId: string) {
  store.set((st) => { const x = st.drafts.find((y) => y.id === draftId); if (x) { x.status = 'draft'; x.wa = undefined; x.confirmation = undefined; } });
}

// ───────────────────────── payments (both sides) ─────────────────────────
function writePayment(shopId: string, amount: number, mode: string, ref: string) {
  store.set((st) => {
    const sh = st.shops.find((x) => x.id === shopId)!;
    sh.balance = Math.max(0, sh.balance - amount);
    st.ledger.push({ id: ref + '-P', shopId, at: Date.now(), type: 'payment', amount, mode, balanceAfter: sh.balance, ref });
  });
}
/** Money still due on one saved order, and whether it was paid. */
export function orderPay(d: Draft) {
  const s = store.get();
  const due = Math.max(0, d.orderTotal - d.payment.amount);
  const p = [...s.payments].reverse().find((x) => x.draftId === d.id);
  return { due, status: (p?.status ?? (due === 0 ? 'received' : 'unpaid')) as 'unpaid' | 'claimed' | 'received' | 'rejected', payment: p };
}

/** The shopkeeper's UPI (set in their profile), for the rep or malik to pay an order. */
export function shopPayee(shopId: string) {
  const s = store.get();
  const u = s.users.find((x) => x.role === 'shop' && x.shopId === shopId);
  const sh = s.shops.find((x) => x.id === shopId);
  return u?.upiId ? { id: u.upiId, name: sh?.name || u.name } : null;
}
export function shopUpiLink(shopId: string, amount: number, ref: string) {
  const p = shopPayee(shopId);
  if (!p) return '';
  return `upi://pay?${new URLSearchParams({ pa: p.id, pn: p.name, cu: 'INR', ...(amount > 0 ? { am: String(Math.round(amount)), tn: ref } : {}) })}`;
}

/** Rep or malik pays for an order (UPI or cash). It waits for the shopkeeper's Received / Not received. */
export function payOrder(draftId: string, mode: 'cash' | 'upi', by: 'rep' | 'malik') {
  const d = store.get().drafts.find((x) => x.id === draftId);
  if (!d) return { ok: false };
  const { due, status, payment } = orderPay(d);
  if (status === 'claimed' || status === 'received') return { ok: false, error: 'Already paid' };
  const amount = payment?.amount ?? due;
  if (!(amount > 0)) return { ok: false, error: 'Nothing due' };
  const id = store.nextId('PAY');
  store.set((st) => { st.payments.push({ id, shopId: d.shopId, amount: Math.round(amount), mode, status: 'claimed', at: Date.now(), by, repId: d.repId, draftId }); });
  log('backend', `${by === 'rep' ? 'Rep' : 'Malik'} paid ${inr(amount)} ${mode} for ${draftId} (waiting for shopkeeper)`, { ok: true });
  return { ok: true };
}

/** Rep or malik pays the shop an amount not tied to one order (from the Shops tab). */
export function payShop(shopId: string, amount: number, mode: 'cash' | 'upi' | 'cheque', by: 'rep' | 'malik', repId?: string) {
  if (!(amount > 0)) return { ok: false, error: 'Enter the amount' };
  store.set((st) => { st.payments.push({ id: store.nextId('PAY'), shopId, amount: Math.round(amount), mode, status: 'claimed', at: Date.now(), by, repId }); });
  return { ok: true };
}

/** Shopkeeper: "haan, mil gaya" or "nahi mila". Received → order is Paid for the rep and the malik. */
export function shopAnswerPayment(payId: string, received: boolean) {
  const p = store.get().payments.find((x) => x.id === payId);
  if (!p || p.status !== 'claimed') return { ok: false };
  store.set((st) => { const x = st.payments.find((y) => y.id === payId)!; x.status = received ? 'received' : 'rejected'; x.receivedAt = Date.now(); });
  const sh = store.get().shops.find((x) => x.id === p.shopId);
  if (received) writePayment(p.shopId, p.amount, p.mode, p.id);
  notifyRep(`[EVENT] ${sh?.name} says the payment of ${inr(p.amount)} was ${received ? 'received. The order is paid' : 'NOT received. Ask the rep to check and pay again'}. Tell the rep in one short line.`, p.repId);
  log('backend', `${sh?.name}: payment ${inr(p.amount)} ${received ? 'received ✓' : 'not received ✗'}`, { ok: received, detail: p.draftId });
  return { ok: true };
}
/** Shopkeeper: "maine paisa diya". Waits for the rep's "mil gaya". */
export function claimPayment(shopId: string, amount: number, mode: 'cash' | 'upi' | 'cheque', draftId?: string) {
  if (!(amount > 0)) return { ok: false, error: 'Enter the amount' };
  const id = store.nextId('PAY');
  store.set((st) => { st.payments.push({ id, shopId, amount: Math.round(amount), mode, status: 'claimed', at: Date.now(), by: 'shop', draftId }); });
  const reps = store.get().links.filter((l) => l.shopId === shopId && l.status === 'connected').map((l) => l.repId);
  const sh = store.get().shops.find((x) => x.id === shopId)!;
  reps.forEach((r) => notifyRep(`[EVENT] ${sh.name} says they paid ${inr(amount)} by ${mode}. Ask the rep in one short line to confirm it in the Shops tab once received.`, r));
  log('backend', `${sh.name}: payment ${inr(amount)} sent (waiting for rep)`, { ok: true });
  return { ok: true };
}
/** Rep: "paisa mil gaya" — confirms a shopkeeper's claim, or records money collected (cash or UPI QR). */
export function receivePayment(shopId: string, amount: number, mode: 'cash' | 'upi' | 'cheque', repId?: string, claimId?: string, draftId?: string) {
  if (!(amount > 0)) return { ok: false, error: 'Enter the amount' };
  const id = claimId || store.nextId('PAY');
  store.set((st) => {
    const c = st.payments.find((p) => p.id === id);
    if (c) { c.status = 'received'; c.receivedAt = Date.now(); c.repId = repId; }
    else st.payments.push({ id, shopId, amount: Math.round(amount), mode, status: 'received', at: Date.now(), by: repId ? 'rep' : 'malik', repId, receivedAt: Date.now(), draftId });
  });
  writePayment(shopId, Math.round(amount), mode, id);
  log('backend', `Payment received ${inr(amount)} ${mode}`, { ok: true, detail: store.get().shops.find((x) => x.id === shopId)?.name });
  return { ok: true };
}

/** "Atta hai kya?" / "kaun kaun se brand?" → what this shop can get, with price and stock. */
export function browseCatalog(query = '', shopId?: string) {
  const s = store.get();
  const shop = s.shops.find((x) => x.id === (shopId || s.focusShopId));
  const q = query.toLowerCase().trim();
  // "Kya kya hai?" → only the kinds of goods (biscuit, namkeen, atta…), never a list of brands.
  if (!q || /^(all|everything|sab|sabhi|kya kya|kuch bhi|list)$/.test(q)) {
    const cats = Array.from(new Set(s.products.filter((p) => !shop || shopSells(shop, p.sku)).map((p) => p.category || 'other')));
    return { shop: shop?.name, categories: cats, say: 'Say only these CATEGORIES in one short line (e.g. "Biscuit, namkeen, atta, tel, chai, cheeni"). Do NOT name brands. Ask what they need. Brands only when the rep asks about one category.' };
  }
  const hits = s.products
    .filter((p) => !shop || shopSells(shop, p.sku))
    .filter((p) => !q || [p.name, p.brand, p.category || '', ...p.aliases].join(' ').toLowerCase().includes(q) || bestSim(q, [p.name, p.category || '', ...p.aliases]) > 0.45);
  const price = (p: (typeof hits)[number]) => { const c = shop?.catalog?.find((x) => x.sku === p.sku); return c ? Math.round(c.rate * (1 - (c.discountPct || 0) / 100)) : p.ratePerPeti; };
  return {
    shop: shop?.name,
    count: hits.length,
    items: hits.slice(0, 12).map((p) => ({ sku: p.sku, name: p.name, brand: p.brand, category: p.category, price: price(p), per: p.packsPerPeti > 1 ? `peti of ${p.packsPerPeti}` : 'bag/piece', in_stock: p.stockPeti > 0 })),
    say: hits.length ? 'Say the options in one short line WITH price for each (e.g. "Aashirvaad 10 kilo 520, Pillsbury 10 kilo 495"), then ask which one and how many.' : 'Nothing like this in the price list. Say so in one line.',
  };
}
