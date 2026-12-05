// The rep's live order list: fills in while the rep talks, editable by hand, Send when done.
import { useEffect, useRef, useState } from 'react';
import { useStore, store, inr, type Draft } from '../backend/store';
import { shopSells, cancelEntry, removeSpecialRequest } from '../backend/api';
import { activeList, addToList, setQty, sendList, tick, finalOk, changeList } from '../backend/orderList';
import { live } from '../lib/live';
import { useT } from '../strings';
import { HaanSteps, Icon, STATUS_KEY, time } from './ui';

export function VoicePlay({ id }: { id: string }) {
  const n = useStore((s) => s.voiceNotes.find((v) => v.id === id));
  if (!n) return null;
  return <button className="play-note" onClick={() => new Audio(`data:${n.mime};base64,${n.b64}`).play()} aria-label="Play voice message">▶︎</button>;
}

export function Messages({ d }: { d: Draft }) {
  if (!d.messages?.length) return null;
  return (
    <ul className="msgs">
      {d.messages.map((m) => (
        <li key={m.id} className={`msg from-${m.from}`}>
          {m.voiceId && <VoicePlay id={m.voiceId} />}
          <span>{m.from === 'malik' ? <b>Business: </b> : null}{m.text}</span>
          <time>{time(m.at)}</time>
        </li>
      ))}
    </ul>
  );
}

export function OrderList() {
  const t = useT();
  const s = useStore((x) => x);
  const rep = s.session?.role === 'rep' || s.session?.role === 'owner' ? s.session.userId : '';
  const linked = s.links.filter((l) => l.repId === rep && l.status === 'connected').map((l) => s.shops.find((x) => x.id === l.shopId)!).filter(Boolean);
  const openList = activeList(s);
  // Keep the finished list on screen (Saved ✓) until the rep starts a new one.
  const last = s.drafts.find((x) => x.id === s.activeDraftId);
  const d = openList || (last && ['confirmed', 'committed', 'cancelled'].includes(last.status) ? last : undefined);
  const shopId = d?.shopId || s.focusShopId || '';
  const shop = s.shops.find((x) => x.id === shopId);
  const [pick, setPick] = useState('');
  const [qty, setQ] = useState(1);
  const [err, setErr] = useState('');
  const [open0, setOpen] = useState<boolean | null>(null);
  const open = open0 ?? !!d?.items.length;
  const [adding, setAdding] = useState(false);
  // When Munshi changes the list by voice, open it again so the change is seen.
  useEffect(() => { if (d?.version) setOpen(null); }, [d?.id, d?.version]); // eslint-disable-line react-hooks/exhaustive-deps
  const shopSel = useRef<HTMLSelectElement>(null);
  useEffect(() => { if (!err) return; const tm = setTimeout(() => setErr(''), 3500); return () => clearTimeout(tm); }, [err]);
  const products = s.products.filter((p) => !shop || shopSells(shop, p.sku));
  const sent = d && d.status !== 'draft';
  const editable = !d || d.status === 'draft' || d.status === 'owner_approval'; // the list stays editable while the owner looks

  const chooseShop = (id: string) => {
    store.set((x) => { x.focusShopId = id || undefined; x.activeDraftId = undefined; });
    const sh = store.get().shops.find((x) => x.id === id);
    if (sh) live.appEvent(`The rep selected "${sh.name}" (shop_id ${sh.id}) in the app. Start a new list for this shop.`);
  };
  const add = () => {
    setErr('');
    if (!shopId) { shopSel.current?.focus(); shopSel.current?.classList.add('nudge'); setTimeout(() => shopSel.current?.classList.remove('nudge'), 900); return; }
    if (!pick) return setErr(t('pick_item'));
    const r: any = addToList(shopId, pick, Math.max(1, qty));
    if (r && r.ok === false) setErr(r.no_malik ? t('need_malik') : r.error);
    setPick(''); setQ(1);
  };
  const send = () => {
    const r: any = sendList();
    if (r && r.ok === false) setErr(r.error);
  };

  return (
    <section className={`olist ${open ? '' : 'closed'} ${d ? 'st-' + d.status : ''}`} aria-label={t('order_list')}>
      <div className="ol-head">
        <button className="link ol-toggle" onClick={() => setOpen(!open)} aria-expanded={open}>🧾 {t('order_list')}{d?.items.length ? ` · ${d.items.filter((i) => !i.unavailable && !i.off).length}` : ''}{!open && d?.items.length ? <span className="ol-sum"> · {inr(d.orderTotal)}</span> : null}</button>
        {/* After sending, the shop is fixed: show its name plainly instead of a greyed-out picker. */}
        {sent && !['committed', 'cancelled'].includes(d!.status) ? <span className="ol-shop">{shop?.name}</span> : (
          <select ref={shopSel} value={shopId} onChange={(e) => chooseShop(e.target.value)} aria-label={t('pick_shop')}>
            <option value="">{t('pick_shop')}…</option>
            {linked.map((sh) => <option key={sh.id} value={sh.id}>{sh.name}</option>)}
          </select>
        )}
        <button className={`ol-fold ${open ? '' : 'up'}`} onClick={() => setOpen(!open)} aria-expanded={open} aria-label={open ? 'Collapse order list' : 'Open order list'} title={open ? 'Collapse' : 'Open'}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><path d="M6 15l6-6 6 6" /></svg>
        </button>
      </div>
      {open && (
        <>
          {!d?.items.length && !d?.requests?.length && <p className="muted small ol-empty">{t('list_empty')}</p>}
          {!!d?.items.length && (
            <ul className="ol-items">
              {d.items.map((i) => (
                <li key={i.sku} className={i.unavailable ? 'struck' : i.off ? 'off' : ''}>
                  <label className="ol-tick">
                    {editable && !i.unavailable ? <input type="checkbox" checked={!i.off} onChange={(e) => tick(i.sku, e.target.checked)} aria-label={`${i.name}`} />
                      : <span className={`ol-mark ${i.unavailable || i.off ? 'no' : 'yes'}`} aria-hidden>{i.unavailable || i.off ? '✕' : '✓'}</span>}
                    <span className="ol-name">{i.name}{i.unavailable && <em className="cant"> · {t('not_available')}</em>}</span>
                  </label>
                  <span className="ol-qty">
                    {(editable || d.status === 'awaiting_shopkeeper') && <button onClick={() => setQty(i.sku, i.qty - 1)} aria-label="−" disabled={!!i.unavailable || !!i.off || i.qty <= 1}>−</button>}
                    {i.askedQty != null && <s className="muted small">{i.askedQty}</s>}<b>{i.qty}</b><small className="unit">{i.unit === 'packet' ? 'pkt' : 'peti'}</small>
                    {(editable || d.status === 'awaiting_shopkeeper') && <button onClick={() => setQty(i.sku, i.qty + 1)} aria-label="+" disabled={!!i.unavailable || !!i.off}>+</button>}
                  </span>
                  <span className="ol-amt">{inr(i.amount)}</span>
                </li>
              ))}
              <li className="ol-total"><span>Total{d.payment.amount ? ` · ${inr(d.payment.amount)} ${d.payment.mode}` : ''}{d.nextVisit ? ` · ↻ ${d.nextVisit.label}` : ''}</span><b>{inr(d.orderTotal)}</b></li>
            </ul>
          )}
          {!!d?.requests?.length && (
            <ul className="ol-reqs">
              {d.requests.map((r) => (
                <li key={r.id} className={`req st-${r.status}`}>
                  <span>📝 {r.qty ? <b>{r.qty} </b> : null}{r.text}{r.by ? ` · ${r.by.label}` : ''}</span>
                  <span className="req-st">{r.status === 'ok' ? '✓ ' + t('req_ok') : r.status === 'no' ? '✗ ' + t('req_no') : sent ? t('req_asked') : ''}</span>
                  {editable && <button className="link" aria-label="Remove" onClick={() => removeSpecialRequest(d.id, r.id)}>✕</button>}
                </li>
              ))}
            </ul>
          )}
          {d?.notes.length ? <div className="draft-notes"><Icon name="alert" size={13} /> {d.notes.join(' · ')}</div> : null}
          {d && <Messages d={d} />}
          {d?.status === 'shop_verified' && (
            <div className="verify-box">
              <b>{t('shop_changes')}:</b>
              <ul>
                {d.items.filter((i) => i.askedQty != null && !i.unavailable).map((i) => <li key={i.sku + 'q'}>✎ {i.name}: <s>{i.askedQty}</s> → <b>{i.qty}</b> {i.unit}</li>)}
                {d.items.filter((i) => i.unavailable).map((i) => <li key={i.sku}>☐ {i.name} — {t('not_available')}</li>)}
                {d.changes.filter((c) => c.startsWith('Shopkeeper price')).map((c) => <li key={c}>₹ {c.replace('Shopkeeper price: ', '')}</li>)}
              </ul>
              <div className="row-btns">
                <button className="btn-a ok big" onClick={() => finalOk()}><Icon name="check" size={16} /> {t('ok_with_changes')} · {inr(d.orderTotal)}</button>
                <button className="btn-a" onClick={changeList}>{t('change_list')}</button>
                <button className="btn-a" onClick={() => { if (confirm(t('cancel_order') + '?')) { cancelEntry(d.id, 'rep cancelled after shopkeeper changes'); store.set((x) => { x.activeDraftId = undefined; }); } }}>✕ {t('cancel_order')}</button>
              </div>
            </div>
          )}
          {(editable || d?.status === 'awaiting_shopkeeper') && !adding && !!d?.items.length && (
            <button className="link small ol-addlink" onClick={() => setAdding(true)}>+ {t('pick_item')}</button>
          )}
          {(editable || d?.status === 'awaiting_shopkeeper') && (adding || !d?.items.length) && (
            <div className="ol-add">
              <select value={pick} onChange={(e) => setPick(e.target.value)} aria-label={t('pick_item')}>
                <option value="">+ {t('pick_item')}</option>
                {products.map((p) => <option key={p.sku} value={p.sku} disabled={p.stockPeti === 0}>{p.name}{p.stockPeti === 0 ? ' (out of stock)' : ''}</option>)}
              </select>
              <input type="number" min={1} value={qty} onChange={(e) => setQ(+e.target.value)} aria-label="Peti" />
              <button className="btn-a" onClick={add}>{t('add')}</button>
            </div>
          )}
          {err && <div className="err">{err}</div>}
          {d && d.status === 'draft' && (d.items.some((i) => !i.off) || !!d.requests?.length) && (
            <button className="btn-a ok big" onClick={send}><Icon name="send" size={16} /> {t('send_list')}</button>
          )}
          {d && d.status !== 'draft' && d.status !== 'shop_verified' && (
            <div className="ol-status"><span className={`chip st-${d.status}`}>{d.status === 'committed' ? '✓ ' : ''}{t(STATUS_KEY[d.status])}</span> <span className="oid">#{d.id.replace(/^ENT-/, '')}</span><HaanSteps d={d} /></div>
          )}
          {d && d.ownerApproval?.reason.startsWith('Over') && !['committed', 'cancelled'].includes(d.status) && (
            <div className="note small">⚠ {d.ownerApproval.status === 'approved' ? t('over_ok') : t('over_wait')}</div>
          )}
          {d && ['owner_approval', 'disputed'].includes(d.status) && (
            <button className="link small" onClick={() => { cancelEntry(d.id, 'rep cancelled'); store.set((x) => { x.activeDraftId = undefined; }); }}>✕ Cancel this list</button>
          )}
          {d && ['committed', 'cancelled'].includes(d.status) && (
            <button className="btn-a" onClick={() => store.set((x) => { x.activeDraftId = undefined; })}>+ New list</button>
          )}
        </>
      )}
    </section>
  );
}
