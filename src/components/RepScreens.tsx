// Rep's shop screens: my linked shops, and finding new shops by area / name / item on a free map.
import { useEffect, useMemo, useState } from 'react';
import { useStore, store, inr } from '../backend/store';
import { orderPay, payShop, shopUpiLink, repFinalApprove, rejectShopChanges, upiLink, createShop, requestLink, shopsByPhone, removeLink, reorderSuggestions, distanceM, shopSells, seedDemoShopsAround, here } from '../backend/api';
import type { Shop } from '../backend/seed';
import { useT } from '../strings';
import { Icon, time, STATUS_KEY, HaanSteps, DraftLines } from './ui';
import { live } from '../lib/live';
import { MapView, myLocation, geocode, gmapsLink, type Pin } from './MapView';
import { UpiQr, PayCard, OrderPay } from './ShopApp';

const repIdOf = () => { const s = store.get().session; return s?.role === 'rep' || s?.role === 'owner' ? s.userId : ''; };

export function RepShops({ onOrder }: { onOrder: () => void }) {
  const t = useT();
  const [tab, setTab] = useState<'mine' | 'find'>('mine');
  return (
    <div className="screen pad">
      <div className="filters big-tabs">
        <button className={tab === 'mine' ? 'on' : ''} onClick={() => setTab('mine')}>{t('my_shops')}</button>
        <button className={tab === 'find' ? 'on' : ''} onClick={() => setTab('find')}>🔎 {t('find_shops')}</button>
      </div>
      {tab === 'mine' ? <MyShops onOrder={onOrder} onFind={() => setTab('find')} /> : <FindShops />}
    </div>
  );
}

function MyShops({ onOrder, onFind }: { onOrder: () => void; onFind: () => void }) {
  const t = useT();
  const rep = repIdOf();
  const links = useStore((s) => s.links.filter((l) => l.repId === rep && (l.status === 'connected' || l.status === 'pending')));
  const shops = useStore((s) => s.shops);
  const [q, setQ] = useState('');
  const list = links
    .map((l) => ({ l, sh: shops.find((x) => x.id === l.shopId)! }))
    .filter((x) => x.sh && (!q || `${x.sh.name} ${x.sh.owner} ${x.sh.area} ${x.sh.phone}`.toLowerCase().includes(q.toLowerCase())))
    .sort((a, b) => (a.l.status === b.l.status ? a.sh.name.localeCompare(b.sh.name) : a.l.status === 'connected' ? -1 : 1));
  const order = (sh: Shop) => {
    store.set((s) => { s.focusShopId = sh.id; if (s.drafts.find((d) => d.id === s.activeDraftId)?.shopId !== sh.id) s.activeDraftId = undefined; });
    live.appEvent(`The rep selected "${sh.name}" (shop_id ${sh.id}) in the app. Ask what to write.`);
    onOrder();
  };
  return (
    <>
      <input className="search" placeholder={t('search_shops')} value={q} onChange={(e) => setQ(e.target.value)} aria-label={t('search_shops')} />
      {!!links.length && <p className="muted small">✓ {links.filter((l) => l.status === 'connected').length} {t('linked')} · ⏳ {links.filter((l) => l.status === 'pending').length} {t('request_sent')}</p>}
      {!list.length && <div className="empty-card">{t('no_shops_here')} <button className="link" onClick={onFind}>{t('find_shops')} →</button></div>}
      <ul className="shop-list">
        {list.map(({ l, sh }) => {
          const tips = l.status === 'connected' ? reorderSuggestions(sh.id) : [];
          return (
            <li key={sh.id} className={`shop-card st-${l.status}`}>
              <div className="sc-top">
                <div><b>{sh.name}</b><span>{sh.owner} · {sh.area}</span></div>
                <span className={`chip-l ${l.status}`}>{l.status === 'connected' ? t('linked') : t('request_sent')}</span>
              </div>
              {l.status === 'connected' && (
                <div className="sc-mid">
                  <span>{t('due')} <b className={sh.balance / sh.creditLimit > 0.8 ? 'hot' : ''}>{inr(sh.balance)}</b></span>
                  {sh.history?.lastOrder && <span>{t('last_order')}: {sh.history.lastOrder}</span>}
                </div>
              )}
              {tips[0] && <div className="sc-tip">💡 {tips[0].text}</div>}
              {l.status === 'connected' && <Collect shopId={sh.id} />}
              <div className="row-btns">
                {l.status === 'connected' && <button className="btn-a ok" onClick={() => order(sh)}><Icon name="mic" size={15} /> {t('order_here')}</button>}
                <a className="btn-a" href={gmapsLink(sh.gps)} target="_blank" rel="noreferrer"><Icon name="pin" size={14} /> {t('open_gmaps')}</a>
                <button className="btn-a ghost-btn" onClick={() => removeLink(l.id)} aria-label={`${t('remove')} ${sh.name}`}>✕ {t('remove')}</button>
              </div>
            </li>
          );
        })}
      </ul>
    </>
  );
}

/** Rep collects money: shows the UPI QR to the shopkeeper, or confirms a payment the shopkeeper says they made. */
function Collect({ shopId }: { shopId: string }) {
  const t = useT();
  const shop = useStore((s) => s.shops.find((x) => x.id === shopId))!;
  const claims = useStore((s) => s.payments.filter((p) => p.shopId === shopId && p.status === 'claimed' && !p.draftId));
  const [open, setOpen] = useState(false);
  const [amt, setAmt] = useState(String(shop.balance));
  const [mode, setMode] = useState<'upi' | 'cash' | 'cheque'>('upi');
  const rep = repIdOf();
  if (shop.balance <= 0 && !claims.length) return null;
  return (
    <div className="collect">
      {claims.map((c) => (
        <div key={c.id} className="claim">
          <span>🏪 {inr(c.amount)} {c.mode.toUpperCase()}</span>
          <span className="muted small">⏳ {t('wait_shop_ok')}</span>
        </div>
      ))}
      {shop.balance > 0 && !open && <button className="link small collect-link" onClick={() => { setOpen(true); setAmt(String(shop.balance)); }}>💳 {t('collect')} {inr(shop.balance)}</button>}
      {open && (
        <div className="collect-box">
          <div className="filters">
            {(['upi', 'cash', 'cheque'] as const).map((m) => <button key={m} className={mode === m ? 'on' : ''} onClick={() => setMode(m)}>{m.toUpperCase()}</button>)}
          </div>
          <input type="number" inputMode="numeric" value={amt} onChange={(e) => setAmt(e.target.value)} aria-label={t('amount')} />
          {mode === 'upi' && +amt > 0 && (shopUpiLink(shop.id, +amt, shop.name) ? <UpiQr link={shopUpiLink(shop.id, +amt, shop.name)} /> : <p className="note">{t('shop_no_upi')}</p>)}
          <div className="row-btns">
            <button className="btn-a ok" onClick={() => { const r = payShop(shopId, +amt, mode, 'malik', rep); if (r.ok) setOpen(false); }}>✓ {t('pay_btn')} {inr(+amt || 0)}</button>
            <button className="btn-a ghost-btn" onClick={() => setOpen(false)}>✕</button>
          </div>
        </div>
      )}
    </div>
  );
}

function FindShops() {
  const t = useT();
  const rep = repIdOf();
  const shops = useStore((s) => s.shops);
  const links = useStore((s) => s.links);
  const products = useStore((s) => s.products);
  const [mode, setMode] = useState<'area' | 'name' | 'item' | 'phone'>('area');
  const [q, setQ] = useState('');
  const [center, setCenter] = useState<{ lat: number; lng: number; label?: string }>(() => { const g = store.get().myGps; return g ? { lat: g.lat, lng: g.lng } : { lat: here().lat, lng: here().lng }; });
  const gpsSaved = useStore((s) => s.myGps);
  const me = gpsSaved ?? null;
  const [fixing, setFixing] = useState(false); // rep is placing their own location by tapping the map
  const saveMe = (p: { lat: number; lng: number; acc?: number }, manual = false) => store.set((s) => { s.myGps = { lat: p.lat, lng: p.lng, acc: manual ? undefined : p.acc, manual, at: Date.now() }; });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [sel, setSel] = useState<string | null>(null);
  const [invite, setInvite] = useState(false);

  const statusOf = (id: string) => links.find((l) => l.repId === rep && l.shopId === id)?.status;
  const sku = mode === 'item' && q.trim() ? products.find((p) => `${p.name} ${p.aliases.join(' ')}`.toLowerCase().includes(q.trim().toLowerCase()))?.sku : undefined;

  const byPhone = mode === 'phone' ? shopsByPhone(q).map((x) => x.id) : [];
  const phoneDigits = q.replace(/\D/g, '').slice(-10);
  const results = useMemo(() => {
    const qq = q.trim().toLowerCase();
    return shops
      .map((sh) => ({ sh, km: distanceM(center, sh.gps) / 1000, st: statusOf(sh.id) }))
      .filter(({ sh, km }) =>
        mode === 'phone' ? byPhone.includes(sh.id)
        : mode === 'name' ? !qq || `${sh.name} ${sh.owner}`.toLowerCase().includes(qq)
        : mode === 'item' ? !qq || (!!sku && shopSells(sh, sku))
        : km < 4 || (!!qq && sh.area.toLowerCase().includes(qq))
      )
      .sort((a, b) => a.km - b.km)
      .slice(0, 40);
  }, [shops, links, center, mode, q, sku, byPhone.join()]);

  // Area: move the map to what was typed (shops' own areas first, else the free map search).
  useEffect(() => {
    if (mode !== 'area' || q.trim().length < 3) return;
    const tm = setTimeout(() => search(), 700);
    return () => clearTimeout(tm);
  }, [q, mode]);
  const search = async () => {
    setMsg('');
    if (mode !== 'area' || !q.trim()) return;
    const local = shops.filter((s) => s.area.toLowerCase().includes(q.trim().toLowerCase()));
    if (local.length) { setCenter({ ...local[0].gps, label: local[0].area }); return; }
    setBusy(true);
    try {
      const g = await geocode(q.trim());
      if (g) setCenter(g); else setMsg(t('no_shops_here'));
    } catch { setMsg('Map search failed. Check internet.'); }
    setBusy(false);
  };
  const nearMe = async () => {
    setBusy(true); setMsg('');
    try { const p = await myLocation(); saveMe(p); setCenter({ lat: p.lat, lng: p.lng }); setMode('area'); setQ(''); }
    catch (e: any) { setMsg(e.message); }
    setBusy(false);
  };
  const nearby = shops.filter((s) => distanceM(center, s.gps) < 5000).length;
  const pins: Pin[] = [
    ...results.map(({ sh, st }) => ({ id: sh.id, lat: sh.gps.lat, lng: sh.gps.lng, label: sh.name, kind: (st === 'connected' ? 'linked' : st === 'pending' ? 'pending' : 'other') as Pin['kind'] })),
    ...(me ? [{ id: 'me', lat: me.lat, lng: me.lng, label: t('you_here'), kind: (fixing ? 'pin' : 'me') as Pin['kind'], acc: me.acc }] : []),
    ...(mode === 'area' && center.label && !fixing ? [{ id: 'area', lat: center.lat, lng: center.lng, label: center.label, kind: 'pin' as const }] : []),
  ];

  return (
    <>
      <div className="filters">
        {(['area', 'name', 'phone', 'item'] as const).map((m) => <button key={m} className={mode === m ? 'on' : ''} onClick={() => { setMode(m); setQ(''); }}>{t(m === 'area' ? 'by_area' : m === 'name' ? 'by_name' : m === 'phone' ? 'by_number' : 'by_item')}</button>)}
        <button onClick={nearMe} disabled={busy}>📍 {t('near_me')}</button>
      </div>
      <form className="search-row" onSubmit={(e) => { e.preventDefault(); search(); }}>
        <input className="search" inputMode={mode === 'phone' ? 'tel' : undefined} list={mode === 'item' ? 'munshi-products' : undefined} placeholder={t(mode === 'area' ? 'area_hint' : mode === 'name' ? 'name_hint' : mode === 'phone' ? 'phone_search_hint' : 'item_hint')} value={q} onChange={(e) => setQ(e.target.value)} />
        {mode === 'area' && <button className="btn-a" disabled={busy}>{busy ? '…' : t('search')}</button>}
        <datalist id="munshi-products">{products.map((p) => <option key={p.sku} value={p.name} />)}</datalist>
      </form>
      {mode !== 'phone' && <MapView center={center} pins={pins} onPick={fixing ? (p) => saveMe(p, true) : undefined} onPin={(id) => { setSel(id); document.getElementById('shop-' + id)?.scrollIntoView({ behavior: 'smooth', block: 'center' }); }} height={210} />}
      {mode !== 'phone' && <><div className="loc-bar">
        {fixing ? <span>👆 {t('tap_map_me')}</span>
          : me ? <span>🔵 {t('your_loc')}: {me.manual ? t('set_by_hand') : me.acc ? `±${me.acc} m` : ''}</span>
          : <span className="warn">⚠️ {t('no_loc')}</span>}
        {fixing ? <button className="link" onClick={() => setFixing(false)}>✓ {t('done')}</button>
          : <><button className="link" onClick={nearMe} disabled={busy}>{busy ? '…' : t('refresh')}</button> · <button className="link" onClick={() => setFixing(true)}>{t('fix_on_map')}</button></>}
      </div>
      <div className="map-legend"><i className="lg linked" /> {t('linked')} <i className="lg pending" /> {t('request_sent')} <i className="lg other" /> Munshi</div></>}
      {msg && <div className="note">{msg}</div>}
      {mode === 'phone' && phoneDigits.length < 4 && <div className="note">{t('phone_search_help')}</div>}
      {!results.length && !(mode === 'phone' && phoneDigits.length < 4) && <div className="empty-card">{mode === 'phone' && phoneDigits.length === 10 ? <>{t('phone_not_found')} <button className="link" onClick={() => setInvite(true)}>{t('invite')} →</button></> : t('no_shops_here')}</div>}
      <ul className="shop-list">
        {results.map(({ sh, km, st }) => (
          <li key={sh.id} id={'shop-' + sh.id} className={`shop-card compact ${sel === sh.id ? 'sel' : ''}`}>
            <div className="sc-top">
              <div><b>{sh.name}</b><span>{sh.owner} · {sh.area} · {km.toFixed(1)} {t('km_away')}{mode === 'phone' && sh.phone ? ` · 📞 ${sh.phone}` : ''}</span></div>
              {st === 'connected' ? <span className="chip-l connected">✓ {t('linked')}</span>
                : st === 'pending' ? <span className="chip-l pending">{t('request_sent')}</span>
                : st === 'blocked' ? <span className="chip-l blocked">{t('blocked')}</span>
                : <button className="btn-a ok sm" onClick={() => { const r = requestLink(rep, sh.id); if (!r.ok) setMsg(r.error!); }}>+ {t('send_link')}</button>}
            </div>
          </li>
        ))}
      </ul>
      <button className="link small" onClick={() => setInvite(!invite)}>📞 {t('not_on_munshi')}</button>
      {invite && <Invite at={center} phone0={mode === 'phone' ? phoneDigits : ''} onDone={(m) => { setMsg(m); setInvite(false); }} />}
    </>
  );
}

function Invite({ at, phone0 = '', onDone }: { at: { lat: number; lng: number }; phone0?: string; onDone: (m: string) => void }) {
  const t = useT();
  const [name, setName] = useState('');
  const [phone, setPhone] = useState(phone0);
  const go = () => {
    const p = phone.replace(/\D/g, '').slice(-10);
    // Already on Munshi with this number: send the request to that shop instead of making a copy.
    const have = p.length === 10 ? shopsByPhone(p)[0] : undefined;
    if (have) { const r = requestLink(repIdOf(), have.id); onDone(r.ok ? `✓ ${have.name}: ${r.status === 'connected' ? t('linked') : t('request_sent')}` : r.error!); return; }
    if (p.length !== 10 || !name.trim()) return;
    const sh = createShop({ name, phone: p, gps: at, source: 'phone', addedBy: repIdOf() });
    requestLink(repIdOf(), sh.id);
    onDone(`✓ ${sh.name}: ${t('request_sent')}`);
  };
  return (
    <div className="form card">
      <input placeholder={t('shop_name')} value={name} onChange={(e) => setName(e.target.value)} />
      <input placeholder={t('phone_hint')} inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
      <button className="btn-a ok" onClick={go}>{t('invite')}</button>
    </div>
  );
}

export function RepOrders() {
  const t = useT();
  const rep = repIdOf();
  const drafts = useStore((s) => [...s.drafts].reverse().filter((d) => !rep || d.repId === rep));
  const shops = useStore((s) => s.shops);
  const [open, setOpen] = useState<string | null>(null);
  const [tab0, setTab] = useState<'open' | 'unpaid' | 'paid' | null>(null);
  useStore((s) => s.payments);
  const groups = { open: [] as typeof drafts, unpaid: [] as typeof drafts, paid: [] as typeof drafts };
  drafts.forEach((d) => {
    if (d.status === 'draft') return;
    if (d.status === 'committed') (orderPay(d).status === 'received' ? groups.paid : groups.unpaid).push(d);
    else if (d.status === 'cancelled' || d.status === 'disputed') groups.paid.push(d);
    else groups.open.push(d);
  });
  const tab = tab0 ?? ((['open', 'unpaid', 'paid'] as const).find((k) => groups[k].length) || 'open');
  return (
    <div className="screen pad">
      {!drafts.length && <div className="empty-card">{t('no_orders')}</div>}
      <div className="filters">
        {(['open', 'unpaid', 'paid'] as const).map((k) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{t(k === 'open' ? 'in_progress' : k === 'unpaid' ? 'pending_pay' : 'paid_past')} · {groups[k].length}</button>)}
      </div>
      {!!drafts.length && !groups[tab].length && <div className="empty-card">{t('nothing_here')}</div>}
      {groups[tab].map((d) => (
        <div key={d.id} className={`card order-row st-${d.status}`} onClick={() => setOpen(open === d.id ? null : d.id)}>
          <div className="or-top">
            <b>{shops.find((x) => x.id === d.shopId)?.name}</b>
            <span className={`chip st-${d.status}`}>{t(STATUS_KEY[d.status])}</span>
          </div>
          <div className="or-sub">{d.id} · {inr(d.orderTotal)}{d.payment.amount ? ` · ${inr(d.payment.amount)} ${d.payment.mode}` : ''} · {time(d.updatedAt)}</div>
          <HaanSteps d={d} />
          {d.status === 'shop_verified' && (
            <div className="row-btns" onClick={(e) => e.stopPropagation()}>
              <button className="btn-a ok" onClick={() => repFinalApprove(d.id)}><Icon name="check" size={15} /> {t('ok_with_changes')} · {inr(d.orderTotal)}</button>
              <button className="btn-a" onClick={() => { if (confirm(t('cancel_order') + '?')) rejectShopChanges(d.id, 'malik'); }}>✕ {t('cancel_order')}</button>
            </div>
          )}
          <OrderPay d={d} who="rep" />
          {open === d.id && <DraftLines d={d} compact />}
        </div>
      ))}
    </div>
  );
}
