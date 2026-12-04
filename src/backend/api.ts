// Backend operations (books live in the synced store). Each one is what a production API would do,
// with the same guards a production system needs (no commit without a verified two-sided yes).
import { store, log, metric, inr, notifyRep, type Draft, type LineItem, type Confirmation } from './store';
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

const norm = (s: string) =>
  s.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\b(ji|wali|wala|ki|ka|ke|dukaan|dukan|shop|store|stores|the|bhai)\b/g, ' ').replace(/\s+/g, ' ').trim();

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
export function findShop(query: string) {
  const s = store.get();
  const loc = here();
  const ranked = s.shops
    .filter((sh) => sh.status !== 'denied')
    .map((sh) => ({ sh, score: bestSim(query, [sh.name, sh.owner, ...sh.aliases, `${sh.name} ${sh.area}`]), dist: distanceM(loc, sh.gps) }))
    .filter((x) => x.score > 0.25)
    .sort((a, b) => b.score - a.score);

  if (!ranked.length) return { found: false, message: `No shop matching "${query}". Ask the rep for the shop name or area.` };

  const top = ranked.filter((x) => x.score >= ranked[0].score - 0.12);
  const nearby = top.find((x) => x.dist < 150);
  let pick = nearby ?? (top.length === 1 ? top[0] : null);
  let resolvedBy = nearby && top.length > 1 ? `GPS: rep is ${nearby.dist} m from ${nearby.sh.name}` : 'name match';

  if (!pick) {
    return {
      found: false,
      ambiguous: true,
      message: 'More than one shop matches. Ask the rep which one (by area).',
      candidates: top.map((x) => ({ shop_id: x.sh.id, name: x.sh.name, area: x.sh.area, owner: x.sh.owner, distance_m: x.dist })),
    };
  }
  const sh = pick.sh;
  if (sh.status === 'blocked') return { found: false, blocked: true, message: `${sh.name} has blocked orders from this rep. Tell the rep; nothing can be booked here.` };
  return {
    connection: sh.status === 'pending' ? 'PENDING — shopkeeper has not accepted yet; they will see a connect request together with the order' : 'connected',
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
export function lookupProducts(names: string[]) {
  const s = store.get();
  return names.map((q) => {
    const ranked = s.products.map((p) => ({ p, score: bestSim(q, [p.name, ...p.aliases]) })).sort((a, b) => b.score - a.score);
    const best = ranked[0];
    if (!best || best.score < 0.42) {
      return { query: q, found: false, message: 'Not in the price list. Ask the rep to repeat or pick one.', suggestions: ranked.slice(0, 3).map((x) => x.p.name) };
    }
    const p = best.p;
    return {
      query: q,
      found: true,
      sku: p.sku,
      name: p.name,
      rate_per_peti: p.ratePerPeti,
      packs_per_peti: p.packsPerPeti,
      stock_peti: p.stockPeti,
      ...(p.stockPeti === 0 ? { warning: 'OUT OF STOCK — cannot be ordered today. Tell the rep and suggest an alternative.' } : {}),
    };
  });
}

// ───────────────────────── prepare_entry ─────────────────────────
type PrepareArgs = {
  shop_id: string;
  items: { sku: string; qty_peti: number }[];
  payment_amount?: number;
  payment_mode?: 'cash' | 'upi' | 'cheque' | 'none';
  next_visit_date?: string;
  draft_id?: string;
};

export function prepareEntry(a: PrepareArgs) {
  const s = store.get();
  const shop = s.shops.find((x) => x.id === a.shop_id);
  if (!shop) return { ok: false, error: `Unknown shop_id ${a.shop_id}. Call find_shop first.` };
  if (shop.status === 'blocked' || shop.status === 'denied') return { ok: false, error: `${shop.name} has ${shop.status} this rep. Cannot book.` };

  const problems: string[] = [];
  const items: LineItem[] = [];
  for (const it of a.items || []) {
    const p = s.products.find((x) => x.sku === it.sku);
    if (!p) { problems.push(`Unknown sku ${it.sku}`); continue; }
    const qty = Math.round(Number(it.qty_peti));
    if (!(qty > 0)) { problems.push(`Quantity for ${p.name} is not clear`); continue; }
    if (p.stockPeti === 0) { problems.push(`${p.name} is out of stock`); continue; }
    if (qty > p.stockPeti) problems.push(`Only ${p.stockPeti} peti of ${p.name} in stock (asked ${qty})`);
    const q = Math.min(qty, p.stockPeti);
    // Shopkeeper's own price list wins (their agreed rate and discount for this item).
    const c = shop.catalog?.find((x) => x.sku === p.sku);
    const rate = Math.round((c?.rate ?? p.ratePerPeti) * (1 - (c?.discountPct ?? 0) / 100));
    items.push({ sku: p.sku, name: p.name, qty: q, unit: 'peti', rate, amount: q * rate, packs: q * p.packsPerPeti });
  }

  const orderTotal = items.reduce((t, x) => t + x.amount, 0);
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
    status: 'draft',
    createdAt: prev?.createdAt ?? now,
    updatedAt: now,
    ownerApproval: overLimit ? { reason: `New balance ${inr(newBalance)} exceeds credit limit ${inr(shop.creditLimit)}`, status: 'pending' } : undefined,
  };
  store.set((st) => {
    const i = st.drafts.findIndex((d) => d.id === id);
    if (i >= 0) st.drafts[i] = draft; else st.drafts.push(draft);
    st.activeDraftId = id;
  });

  const readback =
    `${shop.name}: ` +
    (items.length ? items.map((x) => `${x.qty} peti ${x.name}`).join(', ') + ` = ${inr(orderTotal)}` : 'no items') +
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
    changes,
    requires_owner_approval: overLimit,
    next_step: overLimit
      ? 'Credit limit exceeded. Tell the rep, then call request_owner_approval. Do NOT send to the shopkeeper until approved.'
      : 'Read the readback to the rep in one short Hinglish sentence and ask "Theek hai?". Only after the rep clearly says yes, call request_shopkeeper_confirmation.',
  };
}

// ───────────────────────── owner approval ─────────────────────────
export function requestOwnerApproval(draftId: string, reason: string) {
  const d = store.get().drafts.find((x) => x.id === draftId);
  if (!d) return { ok: false, error: 'Unknown draft' };
  store.set((s) => {
    const x = s.drafts.find((y) => y.id === draftId)!;
    x.status = 'owner_approval';
    x.ownerApproval = { reason: reason || x.ownerApproval?.reason || 'Rep requested approval', status: 'pending' };
  });
  log('approval', 'Owner approval requested', { detail: reason });
  return { ok: true, status: 'pending', message: 'Owner has been notified on the dashboard. Tell the rep we are waiting for the owner. You will get an [EVENT] when the owner decides.' };
}

export function ownerDecide(draftId: string, approve: boolean) {
  store.set((s) => {
    const x = s.drafts.find((y) => y.id === draftId);
    if (!x || !x.ownerApproval) return;
    x.ownerApproval.status = approve ? 'approved' : 'rejected';
    x.ownerApproval.at = Date.now();
    x.status = approve ? 'draft' : 'cancelled';
  });
  log('approval', approve ? 'Owner APPROVED credit' : 'Owner REJECTED credit', { ok: approve });
}

// ───────────────────────── Shopkeeper's Munshi app (push; WhatsApp only as backup) ─────────────────────────
export function requestShopkeeperConfirmation(draftId: string) {
  const s = store.get();
  const d = s.drafts.find((x) => x.id === draftId);
  if (!d) return { ok: false, error: 'Unknown draft' };
  if (d.ownerApproval && d.ownerApproval.status !== 'approved') {
    log('guard', 'Blocked: owner approval pending', { ok: false, detail: d.id });
    return { ok: false, blocked: true, error: 'Owner approval is still pending. Wait for it.' };
  }
  if (!d.items.length && !d.payment.amount) return { ok: false, error: 'Nothing to confirm.' };
  const shop = s.shops.find((x) => x.id === d.shopId)!;
  const network = s.settings.network;
  const net = NETWORKS[network];
  const sentAt = Date.now();
  store.set((st) => {
    const x = st.drafts.find((y) => y.id === draftId)!;
    x.status = 'awaiting_shopkeeper';
    x.wa = { sentAt, network };
    x.confirmation = undefined;
  });
  log('whatsapp', `Sent to ${shop.owner}'s Munshi app`, { detail: `${shop.status === 'pending' ? 'with a first-time connect request · ' : ''}push over ${net.label} · WhatsApp backup if not opened` });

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
      notifyRep(`[EVENT] Could not reach ${shop.owner}'s phone for ${draftId} (no signal). It will retry automatically when their signal returns. Tell the rep briefly.`);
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
    message: `Sent to ${shop.owner}'s own Munshi app${shop.status === 'pending' ? ' along with a first-time connect request' : ''}. They can change prices/discount before confirming — the shopkeeper has the final say. Tell the rep briefly. Do NOT commit yet: you will receive an [EVENT] when the shopkeeper confirms or rejects.`,
  };
}

/** Called by the shopkeeper phone UI when they tap Confirm / reply by voice / reject. */
export type PriceEdit = { sku: string; rate: number };

/** Shopkeeper's final say: new rates per line and/or an order discount, applied before confirming. */
function applyShopEdits(st: import('./store').State, draftId: string, edits: PriceEdit[], discountPct: number) {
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
  x.orderTotal = x.items.reduce((t, i) => t + i.amount, 0);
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
    x.status = verified ? 'confirmed' : 'disputed';
    if (x.wa) x.wa.readAt = x.wa.readAt ?? Date.now();
  });
  if (d.wa) metric('confirm', Date.now() - d.wa.sentAt, c.method);
  log('confirm', verified ? `Shopkeeper CONFIRMED (${c.method})` : `Shopkeeper NOT verified (${c.method})`, {
    ok: verified,
    detail: reason,
    ms: d.wa ? Date.now() - d.wa.sentAt : undefined,
  });
  const meta = `method=${c.method}${c.speakerScore != null ? `, voice match ${c.speakerScore.toFixed(2)} (threshold ${c.speakerThreshold?.toFixed(2)})` : ''}, ${distance} m from shop, ${new Date(c.at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}${c.transcript ? `, said: "${c.transcript}"` : ''}`;
  notifyRep(
      verified
        ? `[EVENT] Shopkeeper ${shop.owner} CONFIRMED ${draftId} (${meta}).${priceChanges.length ? ` The shopkeeper set final prices (they have the final say): ${priceChanges.join('; ')}. New total ${inr(store.get().drafts.find((y) => y.id === draftId)!.orderTotal)}. Mention this to the rep in one line.` : ''} Now call commit_entry for ${draftId}.`
        : `[EVENT] Shopkeeper confirmation for ${draftId} NOT accepted: ${reason} (${meta}). Do NOT commit. Tell the rep what happened and what to fix.`
  );
}

// ───────────────────────── commit_entry ─────────────────────────
export async function commitEntry(draftId: string) {
  const s = store.get();
  const d = s.drafts.find((x) => x.id === draftId);
  if (!d) return { ok: false, error: 'Unknown draft' };
  if (d.status === 'committed') return { ok: true, already: true, message: 'Already saved.' };
  if (d.status !== 'confirmed' || !d.confirmation?.verified) {
    log('guard', `Commit BLOCKED for ${draftId}`, { ok: false, detail: `Status is "${d.status}". Two-sided yes (Do-taraf haan) is required before anything is saved.` });
    return { ok: false, blocked: true, error: `Cannot save: shopkeeper has not confirmed (status ${d.status}). Wait for the [EVENT].` };
  }
  const shop = s.shops.find((x) => x.id === d.shopId)!;
  const steps: { name: string; ms: number; detail: string }[] = [];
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
  if (d.items.length)
    await step('order_book.append', `${d.items.map((i) => `${i.qty}× ${i.name}`).join(', ')} = ${inr(d.orderTotal)}`, () =>
      store.set((st) => {
        st.orders.push({ id: ref + '-O', draftId: d.id, shopId: d.shopId, items: d.items, total: d.orderTotal, at: Date.now() });
        bal += d.orderTotal;
        st.ledger.push({ id: ref + '-S', shopId: d.shopId, at: Date.now(), type: 'sale', amount: d.orderTotal, balanceAfter: bal, ref });
        d.items.forEach((i) => { const p = st.products.find((x) => x.sku === i.sku); if (p) p.stockPeti -= i.qty; });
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
  const upi = d.newBalance > 0 ? { amount: d.newBalance, link: upiLink(d.newBalance, receiptId) } : undefined;
  await step('app.send_receipt', `${receiptId} → ${shop.owner}${upi ? ` · UPI link for ${inr(upi.amount)}` : ''}`, () =>
    store.set((st) => {
      st.receipts.push({
        upi,
        id: receiptId,
        shopId: d.shopId,
        at: Date.now(),
        text: `${d.items.map((i) => `${i.qty} peti ${i.name}`).join(', ')}${d.payment.amount ? ` · ${inr(d.payment.amount)} ${d.payment.mode} received` : ''} · Balance ${inr(d.newBalance)}${d.nextVisit ? ` · Next visit ${d.nextVisit.label}` : ''}`,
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
export function upiLink(amount: number, ref: string) {
  const q = new URLSearchParams({ pa: brand.upiId, pn: brand.company.split(',')[0], am: String(Math.round(amount)), cu: 'INR', tn: `${ref} balance` });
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
  const cands = s.shops.map((sh) => {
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

// ───────────────────────── shops: add / connect / catalog ─────────────────────────
export function addShop(a: { name: string; owner?: string; area?: string; phone: string; gps?: { lat: number; lng: number }; source: 'map' | 'phone' | 'self'; addedBy?: string }) {
  const s = store.get();
  const phone = a.phone.replace(/\D/g, '').slice(-10);
  const existing = s.shops.find((x) => x.phone === phone);
  if (existing) {
    if (a.source !== 'self' && existing.status === 'denied') store.set((st) => { st.shops.find((x) => x.id === existing.id)!.status = 'pending'; });
    return { ok: true, shop: existing, existed: true };
  }
  const id = store.nextId('SH');
  const shop = {
    id,
    name: a.name.trim(),
    owner: a.owner?.trim() || a.name.trim().split(' ')[0],
    area: a.area?.trim() || '',
    whatsapp: `+91 ${phone.slice(0, 5)} ${phone.slice(5, 6)}•••${phone.slice(-1)}`,
    phone,
    gps: a.gps || here(),
    balance: 0,
    creditLimit: 10000,
    aliases: [a.name.toLowerCase(), (a.owner || '').toLowerCase()].filter(Boolean),
    status: (a.source === 'self' ? 'connected' : 'pending') as 'connected' | 'pending',
    source: a.source,
    addedBy: a.addedBy,
  };
  store.set((st) => { st.shops.push(shop); });
  log('backend', a.source === 'self' ? `Shop registered: ${shop.name}` : `New shop added: ${shop.name}`, { detail: a.source === 'self' ? `by shopkeeper ${phone}` : `connect request sent to ${shop.whatsapp}`, ok: true });
  return { ok: true, shop, existed: false };
}

export function respondConnection(shopId: string, status: 'connected' | 'denied' | 'blocked') {
  const sh = store.get().shops.find((x) => x.id === shopId);
  if (!sh) return;
  store.set((st) => {
    st.shops.find((x) => x.id === shopId)!.status = status;
    if (status !== 'connected') st.drafts.forEach((d) => { if (d.shopId === shopId && !['committed', 'cancelled'].includes(d.status)) d.status = 'cancelled'; });
  });
  log('approval', status === 'connected' ? `${sh.name} accepted the rep` : status === 'denied' ? `${sh.name} denied the request` : `${sh.name} BLOCKED the rep`, { ok: status === 'connected' });
  if (status !== 'connected') notifyRep(`[EVENT] ${sh.name} ${status === 'denied' ? 'declined the connection request' : 'blocked further orders'}. Any open order for them is cancelled. Tell the rep in one line.`);
}

export function saveCatalog(shopId: string, catalog: { sku: string; rate: number; discountPct: number }[]) {
  store.set((st) => { st.shops.find((x) => x.id === shopId)!.catalog = catalog; });
  log('backend', 'Shopkeeper updated their price list', { detail: `${catalog.length} items` , ok: true });
}
