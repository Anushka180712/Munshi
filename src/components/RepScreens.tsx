// Rep's non-voice screens: shop list (with add-shop by map or phone) and orders.
import { useMemo, useState } from 'react';
import { brand } from '../../brand.config';
import { useStore, store, inr } from '../backend/store';
import { addShop, reorderSuggestions } from '../backend/api';
import { useT } from '../strings';
import { Icon, time, STATUS_KEY, HaanSteps, DraftLines } from './ui';
import { live } from '../lib/live';

type Place = { name: string; area: string; lat: number; lng: number; display: string };

/** Free place search on OpenStreetMap (no key, no card). Biased to the rep's city. */
async function searchMap(q: string): Promise<Place[]> {
  const u = new URL('https://nominatim.openstreetmap.org/search');
  u.search = new URLSearchParams({ q: `${q}, Nagpur`, format: 'jsonv2', countrycodes: 'in', limit: '6', addressdetails: '1' }).toString();
  const r = await fetch(u, { headers: { 'Accept-Language': 'en' } });
  const j = (await r.json()) as any[];
  return j.map((x) => ({
    name: x.name || x.display_name.split(',')[0],
    area: x.address?.suburb || x.address?.neighbourhood || x.address?.city_district || x.address?.city || '',
    lat: +x.lat,
    lng: +x.lon,
    display: x.display_name,
  }));
}

export function RepShops({ onOrder }: { onOrder: () => void }) {
  const t = useT();
  const shops = useStore((s) => s.shops);
  const [q, setQ] = useState('');
  const [adding, setAdding] = useState(false);
  const list = useMemo(
    () => shops.filter((s) => s.status !== 'denied').filter((s) => !q || `${s.name} ${s.owner} ${s.area} ${s.phone}`.toLowerCase().includes(q.toLowerCase())),
    [shops, q]
  );
  const order = (id: string) => {
    store.set((s) => { s.focusShopId = id; });
    const sh = store.get().shops.find((x) => x.id === id)!;
    if (store.get().live.status === 'live') live.sendText(`[EVENT] The rep selected "${sh.name}" (shop_id ${sh.id}) in the app. Ask what to book.`, true);
    onOrder();
  };
  return (
    <div className="screen pad">
      <div className="search-row">
        <input className="search" placeholder={t('search_shops')} value={q} onChange={(e) => setQ(e.target.value)} aria-label={t('search_shops')} />
        <button className="btn-a ok" onClick={() => setAdding(true)}><Icon name="spark" size={15} /> {t('add_shop')}</button>
      </div>
      <ul className="shop-list">
        {list.map((sh) => {
          const tips = sh.status === 'connected' ? reorderSuggestions(sh.id) : [];
          return (
            <li key={sh.id} className={`shop-card st-${sh.status}`}>
              <div className="sc-top">
                <div>
                  <b>{sh.name}</b>
                  <span>{sh.owner} · {sh.area}</span>
                </div>
                <span className={`chip-l ${sh.status}`}>{t(sh.status)}</span>
              </div>
              <div className="sc-mid">
                <span>{t('due')} <b className={sh.balance / sh.creditLimit > 0.8 ? 'hot' : ''}>{inr(sh.balance)}</b></span>
                {sh.history?.lastOrder && <span>{t('last_order')}: {sh.history.lastOrder}</span>}
              </div>
              {tips[0] && <div className="sc-tip">💡 {tips[0].text}</div>}
              {sh.status !== 'blocked' && (
                <button className="btn-a" onClick={() => order(sh.id)}><Icon name="mic" size={15} /> {t('order_here')}</button>
              )}
            </li>
          );
        })}
      </ul>
      {adding && <AddShop onClose={() => setAdding(false)} />}
    </div>
  );
}

function AddShop({ onClose }: { onClose: () => void }) {
  const t = useT();
  const [mode, setMode] = useState<'map' | 'phone'>('map');
  const [q, setQ] = useState('');
  const [results, setResults] = useState<Place[] | null>(null);
  const [pick, setPick] = useState<Place | null>(null);
  const [phone, setPhone] = useState('');
  const [name, setName] = useState('');
  const [owner, setOwner] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const session = useStore((s) => s.session);

  const search = async () => {
    if (!q.trim()) return;
    setBusy(true); setMsg('');
    try { setResults(await searchMap(q)); } catch { setMsg('Map search failed — try the phone number option.'); }
    setBusy(false);
  };
  const submit = () => {
    const digits = phone.replace(/\D/g, '');
    if (digits.length < 10) { setMsg(t('phone_hint')); return; }
    const existing = store.get().shops.find((x) => x.phone === digits.slice(-10));
    const r = addShop({
      name: pick?.name || name || existing?.name || `Shop ${digits.slice(-4)}`,
      owner: owner || undefined,
      area: pick?.area,
      gps: pick ? { lat: pick.lat, lng: pick.lng } : undefined,
      phone: digits,
      source: pick ? 'map' : 'phone',
      addedBy: session && 'userId' in session ? session.userId : 'rep',
    });
    setMsg(r.existed ? `${r.shop.name}: ${t(r.shop.status)}` : `✓ ${r.shop.name} · ${t('send_request')} ✓`);
    if (!r.existed) setTimeout(onClose, 900);
  };

  return (
    <div className="sheet-bg" onClick={onClose}>
      <div className="sheet" role="dialog" aria-label={t('add_shop')} onClick={(e) => e.stopPropagation()}>
        <div className="sheet-h"><b>{t('add_shop')}</b><button className="link" onClick={onClose} aria-label="Close">✕</button></div>
        <div className="filters">
          <button className={mode === 'map' ? 'on' : ''} onClick={() => setMode('map')}>🗺 {t('from_map')}</button>
          <button className={mode === 'phone' ? 'on' : ''} onClick={() => setMode('phone')}>📞 {t('by_phone')}</button>
        </div>
        {mode === 'map' && (
          <>
            <form className="search-row" onSubmit={(e) => { e.preventDefault(); search(); }}>
              <input className="search" placeholder={t('map_hint')} value={q} onChange={(e) => setQ(e.target.value)} />
              <button className="btn-a" disabled={busy}>{busy ? '…' : t('search')}</button>
            </form>
            {results && (
              <ul className="places">
                {results.map((p, i) => (
                  <li key={i} className={pick === p ? 'on' : ''} onClick={() => setPick(p)}>
                    <b>{p.name}</b><span>{p.display}</span>
                  </li>
                ))}
                {!results.length && <li className="muted">No result — add by phone number.</li>}
              </ul>
            )}
          </>
        )}
        {(mode === 'phone' || pick) && (
          <div className="form">
            {mode === 'phone' && <input placeholder={t('shop_name')} value={name} onChange={(e) => setName(e.target.value)} />}
            <input placeholder={t('owner_name')} value={owner} onChange={(e) => setOwner(e.target.value)} />
            <input placeholder={t('phone_hint')} inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
            <button className="btn-a ok big" onClick={submit}>{t('send_request')}</button>
            <p className="muted small">The shopkeeper gets a request in their {brand.name} app and can accept, deny or block.</p>
          </div>
        )}
        {msg && <div className="note">{msg}</div>}
      </div>
    </div>
  );
}

export function RepOrders() {
  const t = useT();
  const drafts = useStore((s) => [...s.drafts].reverse());
  const shops = useStore((s) => s.shops);
  const [open, setOpen] = useState<string | null>(null);
  return (
    <div className="screen pad">
      {!drafts.length && <div className="empty-card">{t('no_orders')}</div>}
      {drafts.map((d) => (
        <div key={d.id} className={`card order-row st-${d.status}`} onClick={() => setOpen(open === d.id ? null : d.id)}>
          <div className="or-top">
            <b>{shops.find((x) => x.id === d.shopId)?.name}</b>
            <span className={`chip st-${d.status}`}>{t(STATUS_KEY[d.status])}</span>
          </div>
          <div className="or-sub">{d.id} · {inr(d.orderTotal)}{d.payment.amount ? ` · ${inr(d.payment.amount)} ${d.payment.mode}` : ''} · {time(d.updatedAt)}</div>
          <HaanSteps d={d} />
          {open === d.id && <DraftLines d={d} compact />}
        </div>
      ))}
    </div>
  );
}
