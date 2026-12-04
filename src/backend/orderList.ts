// The rep's live order list, edited by hand (tick, +/-, picker, Send). Munshi hears about every change.
import { store, type Draft } from './store';
import { prepareEntry, requestShopkeeperConfirmation, requestOwnerApproval, setRepTick, repFinalApprove, repReopen } from './api';
import { live } from '../lib/live';

const OPEN: Draft['status'][] = ['draft', 'owner_approval', 'awaiting_shopkeeper', 'shop_verified', 'disputed'];

/** The order list currently on the rep's screen (for the selected shop), if still open. */
export function activeList(s = store.get()) {
  const d = s.drafts.find((x) => x.id === s.activeDraftId);
  if (!d || !OPEN.includes(d.status)) return undefined;
  if (s.focusShopId && d.shopId !== s.focusShopId) return undefined;
  return d;
}

function rewrite(shopId: string, items: { sku: string; qty_peti: number }[], d?: Draft) {
  return prepareEntry({
    shop_id: shopId,
    draft_id: d?.id,
    items,
    payment_amount: d?.payment.amount,
    payment_mode: d?.payment.mode,
    next_visit_date: d?.nextVisit?.date,
  });
}

const listText = (d?: Draft) => (d ? d.items.map((i) => `${i.qty} peti ${i.name}`).join(', ') || 'empty' : 'empty');

export function addToList(shopId: string, sku: string, qty = 1) {
  const d = activeList();
  const items = (d?.items || []).map((i) => ({ sku: i.sku, qty_peti: i.qty }));
  const cur = items.find((i) => i.sku === sku);
  if (cur) cur.qty_peti += qty; else items.push({ sku, qty_peti: qty });
  const r = rewrite(shopId, items, d);
  const nd = store.get().drafts.find((x) => x.id === (r as any).draft_id);
  live.appEvent(`The rep edited the list by hand. List (draft_id ${nd?.id}) is now: ${listText(nd)}. Do not read it back; just keep listening.`);
  return r;
}

export function setQty(sku: string, qty: number) {
  const d = activeList();
  if (!d) return;
  const items = d.items.map((i) => ({ sku: i.sku, qty_peti: i.sku === sku ? qty : i.qty })).filter((i) => i.qty_peti > 0);
  rewrite(d.shopId, items, d);
  const nd = store.get().drafts.find((x) => x.id === d.id);
  live.appEvent(`The rep changed the list by hand. List (draft_id ${d.id}) is now: ${listText(nd)}. Do not read it back.`);
}

/** Rep pressed Send. Goes straight to the shopkeeper (or to the admin first if over the credit limit). */
export function sendList() {
  const d = activeList();
  if (!d || !d.items.length) return { ok: false, error: 'List is empty' };
  if (d.ownerApproval && d.ownerApproval.status === 'pending') {
    const r = requestOwnerApproval(d.id, d.ownerApproval.reason);
    live.appEvent(`The rep pressed Send but the credit limit is crossed; asked the admin for approval (draft ${d.id}). Tell the rep in one line.`);
    return r;
  }
  const r = requestShopkeeperConfirmation(d.id);
  live.appEvent(`The rep pressed Send. The list (draft ${d.id}) was sent to the shopkeeper's app. Tell the rep in a few words; do not send again.`);
  return r;
}

export function tick(sku: string, on: boolean) {
  const d = activeList();
  if (!d) return;
  setRepTick(d.id, sku, on);
  const it = d.items.find((i) => i.sku === sku);
  live.appEvent(`The rep ${on ? 'ticked' : 'unticked'} ${it?.name} on the list (draft ${d.id}). Unticked items are not sent. Don't comment unless asked.`);
}

export async function finalOk() {
  const d = activeList();
  if (!d || d.status !== 'shop_verified') return;
  live.appEvent(`The rep tapped Final OK for ${d.id}; it is being saved now. Do not call commit_entry. Just tell the rep it's saved, in a few words.`);
  return repFinalApprove(d.id);
}

export function changeList() {
  const d = activeList();
  if (!d) return;
  repReopen(d.id);
  live.appEvent(`The rep wants to change the list ${d.id} after the shopkeeper's check. It is editable again; listen for changes, then send again on "bhej do".`);
}
