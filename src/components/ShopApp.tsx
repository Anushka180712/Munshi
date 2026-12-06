// The shopkeeper's side of Munshi: connection requests, orders to confirm (with the final say on
// price), a clean khata with filters, their own price list, and one-time voice setup.
import { useEffect, useMemo, useRef, useState } from 'react';
import qrcode from 'qrcode-generator';
import { useStore, store, log, metric, inr, type Draft } from '../backend/store';
import { VoiceCmd } from './VoiceCmd';
import { lowStock, upiLinkFor, saveStock, addOwnProduct, payOrder, shopAnswerPayment, shopPayee, shopUpiLink, updateShopDetails, recordShopkeeperReply, respondLink, removeLink, saveCatalog, setItemAvailable, addMessage, pinShop, applyShopNote, orderPay, answerSpecialRequest, type PriceEdit } from '../backend/api';
import { Messages } from './OrderList';
import { MapView, myLocation, gmapsLink, AreaInput } from './MapView';
import { distanceM } from '../backend/api';
import { recordClip, wavFromF32, bytesToBase64 } from '../lib/audio';
import { embed, score, voicedSeconds, mixAtSnr, kiranaNoise, estimateSnr } from '../lib/speaker';
import { live } from '../lib/live';
import { useT } from '../strings';
import { Icon, time, STATUS_KEY, HaanSteps } from './ui';

const ENROL_MS = 5000;
const REPLY_MS = 3500;
export const enrolKey = (shopId: string) => `munshi-enrol-${shopId}`;

export function UpiQr({ link }: { link: string }) {
  const q = qrcode(0, 'M');
  q.addData(link);
  q.make();
  return <div className="upi-qr" aria-label="UPI QR code" dangerouslySetInnerHTML={{ __html: q.createSvgTag({ cellSize: 3, margin: 2, scalable: true }) }} />;
}

function Meter({ v }: { v: number }) {
  return <span className="meter"><i style={{ transform: `scaleX(${Math.max(0.05, v)})` }} /></span>;
}

/** Shared mic helper: pauses the rep's live stream on this device while the shopkeeper records. */
async function capture(ms: number, setLvl: (v: number) => void, signal?: AbortSignal) {
  live.micPaused = true;
  try {
    return await recordClip(ms, (r) => setLvl(Math.min(1, r * 12)), signal);
  } finally {
    live.micPaused = false;
    setLvl(0);
  }
}

export function ShopInbox({ shopId, onPin }: { shopId: string; onPin?: () => void }) {
  const t = useT();
  const shop = useStore((s) => s.shops.find((x) => x.id === shopId));
  const users = useStore((s) => s.users);
  const requests = useStore((s) => s.links.filter((l) => l.shopId === shopId && l.status === 'pending' && l.requestedBy === 'rep'));
  const drafts = useStore((s) => s.drafts.filter((d) => d.shopId === shopId));
  const vp = useStore((s) => s.voiceprints.find((v) => v.shopId === shopId));
  useStore((s) => s.products); // re-check stock when it changes
  const low = lowStock(shopId);
  const [hideLow, setHideLow] = useState(false);
  const open = drafts.filter((d) => d.status === 'awaiting_shopkeeper' && d.wa);
  const recent = [...drafts].reverse().filter((d) => d.wa && d.status !== 'awaiting_shopkeeper').slice(0, 4);
  const repName = (id?: string) => users.find((u) => u.id === id)?.name || 'Business';

  if (!shop) return null;
  return (
    <div className="screen pad">
      {!shop.pinned && onPin && (
        <button className="card pin-nudge" onClick={onPin}>📍 {t('pin_hint')} →</button>
      )}
      <PaidBox shopId={shopId} />
      {requests.length > 0 && <h3 className="sec-h">{t('link_requests')}</h3>}
      {requests.map((l) => <LinkRequest key={l.id} linkId={l.id} shopId={shopId} />)}

      {low.length > 0 && !hideLow && (
        <div className="restock" role="status">
          <span className="rs-ico" aria-hidden>🔔</span>
          <div className="rs-body">
            <b>Restock soon</b>
            <div className="rs-items">{low.slice(0, 4).map((x) => <span key={x.sku} className={x.stock === 0 ? 'out' : ''}>{x.name} · {x.stock === 0 ? 'khatam' : `${x.stock} peti`}</span>)}{low.length > 4 && <span>+{low.length - 4}</span>}</div>
          </div>
          <button className="link small" onClick={() => store.set((x) => { x.navTab = 'items'; })}>My items →</button>
          <button className="rs-x" aria-label="Hide" onClick={() => setHideLow(true)}>✕</button>
        </div>
      )}

      {/* One Orders section: new orders to confirm on top, then the recent ones. */}
      <h3 className="sec-h">{t('orders')} <span className="h-count">{drafts.filter((d) => d.wa).length}</span>{open.length > 0 && <span className="h-new">{open.length} new</span>}</h3>
      {!open.length && !recent.length && <div className="empty-card">{t('nothing_waiting')}</div>}
      {open.map((d) => <ConfirmCard key={d.id} d={d} shopId={shopId} repName={repName(d.repId)} />)}
      {recent.map((d) => <OrderRow key={d.id} d={d} />)}
    </div>
  );
}

/** A rep asks to link: who they are, whose team, their phone, and where they sent it from. */
function LinkRequest({ linkId, shopId }: { linkId: string; shopId: string }) {
  const t = useT();
  const l = useStore((s) => s.links.find((x) => x.id === linkId))!;
  const shop = useStore((s) => s.shops.find((x) => x.id === shopId))!;
  const rep = useStore((s) => s.users.find((u) => u.id === l.repId));
  const owner = useStore((s) => s.users.find((u) => u.id === rep?.ownerId && rep?.teamStatus === 'active'));
  const [map, setMap] = useState(false);
  const km = l.from ? distanceM(l.from, shop.gps) / 1000 : null;
  return (
    <div className="card connect">
      <div className="card-h"><Icon name="user" size={16} /> <b>{rep?.name || 'Malik'}</b>&nbsp;{t('wants_link')}</div>
      <ul className="req-facts">
        <li>🏢 {rep?.role === 'owner' ? `${rep.company || rep.name} · Malik` : owner ? `${owner.company || owner.name} (${owner.name})` : t('no_team')}</li>
        {rep?.phone && <li>📞 <a href={`tel:+91${rep.phone}`}>+91 {rep.phone.slice(0, 5)} {rep.phone.slice(5)}</a></li>}
        {!rep?.phone && rep?.email && <li>✉️ {rep.email}</li>}
        {l.from && km != null && (
          <li>📍 {t('requested_from')}: {km < 0.2 ? t('from_shop') : `${km.toFixed(1)} ${t('km_away')}`}{l.from.label ? ` (${l.from.label})` : ''} · <button className="link" onClick={() => setMap(!map)}>{map ? '▾' : 'Map ▸'}</button></li>
        )}
        <li className="muted">{time(l.at)}</li>
      </ul>
      {map && l.from && (
        <MapView center={l.from} zoom={13} height={150} pins={[{ id: 'shop', lat: shop.gps.lat, lng: shop.gps.lng, label: shop.name, kind: 'linked' }, { id: 'rep', lat: l.from.lat, lng: l.from.lng, label: rep?.name || 'Rep', kind: 'me' }]} />
      )}
      <div className="row-btns">
        <button className="btn-a ok" onClick={() => respondLink(l.id, 'connected')}><Icon name="check" size={15} /> {t('accept')}</button>
        <button className="btn-a" onClick={() => respondLink(l.id, 'denied')}><Icon name="x" size={15} /> {t('deny')}</button>
        <button className="btn-a danger" onClick={() => respondLink(l.id, 'blocked')}>⛔ {t('block')}</button>
      </div>
    </div>
  );
}

/** Shopkeeper tells the rep what's missing — typed or spoken. Munshi unticks those items and sends a short note. */
async function understandReply(d: Draft, body: { text?: string; audio?: string; mimeType?: string }) {
  try {
    const r = await fetch('/api/gemini', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ task: 'shop-reply', items: d.items.map((i) => ({ sku: i.sku, name: i.name })), ...body }) });
    const j = await r.json();
    if (!r.ok) throw new Error(j.error);
    return { said: String(j.transcript || body.text || ''), note: String(j.note || ''), qty: (j.qty_changes || []) as { sku: string; qty: number }[], off: ((j.unavailable_skus || []) as string[]).filter((sku) => d.items.some((i) => i.sku === sku)) };
  } catch {
    return { said: body.text || '', note: '', qty: [], off: [] as string[] };
  }
}

function NoteBox({ d }: { d: Draft }) {
  const t = useT();
  const [text, setText] = useState('');
  const [rec, setRec] = useState<MediaRecorder | null>(null);
  const [busy, setBusy] = useState(false);
  const voice = async () => {
    if (rec) { rec.stop(); return; }
    live.micPaused = true;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      const mime = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/webm'].find((m) => MediaRecorder.isTypeSupported(m)) || '';
      const mr = new MediaRecorder(stream, { mimeType: mime, audioBitsPerSecond: 16000 });
      const parts: Blob[] = [];
      mr.ondataavailable = (e) => parts.push(e.data);
      const stopTimer = setTimeout(() => mr.state === 'recording' && mr.stop(), 20000);
      mr.onstop = async () => {
        clearTimeout(stopTimer);
        stream.getTracks().forEach((x) => x.stop());
        live.micPaused = false;
        setRec(null);
        setBusy(true);
        const blob = new Blob(parts, { type: mr.mimeType });
        const b64 = bytesToBase64(new Uint8Array(await blob.arrayBuffer()));
        const id = Math.random().toString(36).slice(2, 10);
        const m = mr.mimeType.split(';')[0];
        store.set((s) => { s.voiceNotes.push({ id, at: Date.now(), mime: m, b64 }); if (s.voiceNotes.length > 15) s.voiceNotes.splice(0, s.voiceNotes.length - 15); });
        const r = await understandReply(d, { audio: b64, mimeType: m });
        applyShopNote(d.id, r.said || '🎤', r.qty, r.off, id);
        setBusy(false);
      };
      mr.start();
      setRec(mr);
    } catch {
      live.micPaused = false;
    }
  };
  const send = async () => {
    const tx = text.trim();
    if (!tx) return;
    setText(''); setBusy(true);
    const r = await understandReply(d, { text: tx });
    applyShopNote(d.id, tx, r.qty, r.off);
    setBusy(false);
  };
  return (
    <form className="note-box" onSubmit={(e) => { e.preventDefault(); send(); }}>
      <input value={text} onChange={(e) => setText(e.target.value)} placeholder={t('tell_by_voice')} aria-label={t('comment')} />
      <button className="btn-a" disabled={!text.trim() || busy}>{t('send')}</button>
    </form>
  );
}

function ConfirmCard({ d, shopId, repName }: { d: Draft; shopId: string; repName: string }) {
  const t = useT();
  const s = useStore((x) => x);
  const shop = s.shops.find((x) => x.id === shopId)!;
  const vp = s.voiceprints.find((v) => v.shopId === shopId);
  const [edits, setEdits] = useState<Record<string, number>>({});
  const disc = 0;
  const [editing, setEditing] = useState(false);
  const [rec, setRec] = useState<'idle' | 'reply' | 'checking'>('idle');
  const [lvl, setLvl] = useState(0);
  const failed = !!d.wa?.failed;
  const delivered = !!d.wa?.deliveredAt || failed;

  const editList: PriceEdit[] = Object.entries(edits).map(([sku, rate]) => ({ sku, rate }));
  const preview = d.items.map((i) => {
    let rate = edits[i.sku] ?? i.rate;
    if (disc) rate = Math.round(rate * (1 - disc / 100));
    return { ...i, rate, amount: rate * i.qty };
  });
  const total = preview.filter((i) => !i.unavailable).reduce((a, i) => a + i.amount, 0);

  const gps = () => ({ lat: shop.gps.lat + (Math.random() - 0.5) * 0.0001, lng: shop.gps.lng + (Math.random() - 0.5) * 0.0001 });

  const tap = (yes: boolean) =>
    recordShopkeeperReply(d.id, {
      method: 'tap', at: Date.now(), gps: gps(), intent: yes ? 'yes' : 'no', verified: yes,
      reason: yes ? `Confirmed in ${shop.owner}'s own Munshi app (+91 ${shop.phone.slice(0, 2)}•••${shop.phone.slice(-2)})` : 'Shopkeeper said something is wrong',
    }, yes ? editList : [], yes ? disc : 0);

  const voice = async () => {
    let clip = await capture(REPLY_MS, setLvl);
    setRec('checking');
    const noisy = s.settings.kiranaNoise;
    if (noisy) clip = mixAtSnr(clip, kiranaNoise(clip.length), 5);
    const t0 = performance.now();
    const sc = vp ? score(vp.vector, embed(clip)) : 0;
    const snr = estimateSnr(clip);
    const matchMs = performance.now() - t0;
    let intent: 'yes' | 'no' | 'unclear' = 'unclear', transcript = '', issue = '';
    const t1 = performance.now();
    try {
      const r = await fetch('/api/gemini', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ task: 'reply-intent', audio: bytesToBase64(wavFromF32(clip)), mimeType: 'audio/wav', summary: `${shop.name}: ${d.items.map((i) => `${i.qty} peti ${i.name}`).join(', ')}, total ${inr(total)}` }) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error);
      intent = j.intent; transcript = j.transcript; issue = j.issue || '';
      log('tool', 'Gemini: understand voice reply', { ok: true, ms: Math.round(performance.now() - t1), detail: `${j.model} → "${transcript}" = ${intent}` });
      metric('tool', performance.now() - t1, 'reply-intent');
    } catch (e: any) {
      log('error', 'Could not understand voice reply', { ok: false, detail: e.message });
    }
    const thr = s.settings.speakerThreshold;
    const matched = !!vp && sc >= thr;
    const verified = intent === 'yes' && matched;
    const reason = !vp ? 'No voice sample enrolled' : intent === 'no' ? `Shopkeeper said no${issue ? `: ${issue}` : ''}` : intent === 'unclear' ? 'Reply was not clear — please tap Confirm' : !matched && snr < 12 ? `Too noisy to check the voice (SNR ≈ ${snr} dB) — please tap Confirm` : !matched ? `Voice did not match (${sc.toFixed(2)} < ${thr.toFixed(2)})` : `Voice matched ${sc.toFixed(2)} and said yes`;
    log('confirm', `Speaker match ${sc.toFixed(2)}`, { ok: matched, ms: Math.round(matchMs), detail: `on-device voiceprint · threshold ${thr} · SNR ≈ ${snr} dB` });
    try { localStorage.setItem(`munshi-clip-${d.id}`, bytesToBase64(wavFromF32(clip))); } catch {}
    recordShopkeeperReply(d.id, { method: 'voice', at: Date.now(), gps: gps(), speakerScore: sc, speakerThreshold: thr, transcript, intent, noisy, verified, reason }, verified ? editList : [], verified ? disc : 0);
    setRec('idle');
  };

  return (
    <div className="card order-card">
      <div className="card-h"><span className="pill-new">NEW</span> {repName} <span className="muted right">{d.wa ? time(d.wa.sentAt) : ''}</span></div>
      <div className="lines">
        {preview.map((i) => (
          <div className={`line tickable ${i.unavailable ? 'struck' : ''}`} key={i.sku}>
            <input type="checkbox" className="tick" checked={!i.unavailable} onChange={(e) => setItemAvailable(d.id, i.sku, e.target.checked)} aria-label={i.name} />
            <span className="q">{i.qty}</span>
            <span className="n">{i.unit} {i.name}</span>
            {editing ? (
              <input className="rate-in" type="number" inputMode="numeric" aria-label={`${t('rate')} ${i.name}`} value={edits[i.sku] ?? d.items.find((x) => x.sku === i.sku)!.rate} onChange={(e) => setEdits({ ...edits, [i.sku]: +e.target.value })} />
            ) : (
              <span className="r">{inr(i.rate)}</span>
            )}
            <span className="a">{inr(i.amount)}</span>
          </div>
        ))}
        <div className="line total"><span /><span className="n">Total</span><span /><span className="a">{inr(total)}</span></div>
        {d.payment.amount > 0 && <div className="line pay"><span className="q">₹</span><span className="n">{d.payment.mode.toUpperCase()} {t('paid')}</span><span /><span className="a">−{inr(d.payment.amount)}</span></div>}
        <div className="line bal"><span /><span className="n">{t('balance')}</span><span /><span className="a">{inr(d.prevBalance + total - d.payment.amount)}</span></div>
        {d.nextVisit && <div className="line"><span className="q">↻</span><span className="n">{t('next_visit')}</span><span /><span className="a">{d.nextVisit.label}</span></div>}
      </div>
      {d.notes.some((n) => /stock/i.test(n)) && (
        <div className="stock-note">📦 {d.notes.filter((n) => /stock/i.test(n)).map((n) => n.replace(/, shopkeeper to confirm$/, '')).join(' · ')}{". Untick or change what you can't give, then confirm."}</div>
      )}
      {!!d.requests?.length && (
        <div className="shop-reqs">
          <b>📝 {t('special_req')}</b>
          {d.requests.map((r) => (
            <div key={r.id} className={`req st-${r.status}`}>
              <span>{r.qty ? <b>{r.qty} </b> : null}{r.text}{r.by ? ` · ${r.by.label}` : ''}</span>
              {r.status === 'asked' ? (
                <span className="row-btns">
                  <button className="btn-a ok" onClick={() => answerSpecialRequest(d.id, r.id, true)}>✓ {t('req_can')}</button>
                  <button className="btn-a" onClick={() => answerSpecialRequest(d.id, r.id, false)}>✗ {t('req_cant')}</button>
                </span>
              ) : <span className="req-st">{r.status === 'ok' ? '✓ ' + t('req_ok') : '✗ ' + t('req_no')}</span>}
            </div>
          ))}
        </div>
      )}
      <Messages d={d} />
      <NoteBox d={d} />
      <button className="link small" onClick={() => setEditing(!editing)}>✏️ {t('edit_price')} · <span className="muted">{t('final_say')}</span></button>
      <div className="row-btns col">
        <button className="btn-a ok big" disabled={!delivered || rec !== 'idle'} onClick={() => tap(true)}><Icon name="check" size={18} /> {t('confirm')} {inr(total)}</button>
        <button className="btn-a" disabled={!delivered || rec !== 'idle'} onClick={() => tap(false)}><Icon name="x" size={15} /> {t('reject')}</button>
      </div>
    </div>
  );
}

function OrderRow({ d }: { d: Draft }) {
  const t = useT();
  return (
    <div className={`card order-row st-${d.status}`}>
      <div className="or-top">
        <b>{d.items.map((i) => `${i.qty} ${i.name.split(' ')[0]}`).join(', ') || '—'}</b>
        <span className="or-chips"><span className={`chip st-${d.status}`}>{t(STATUS_KEY[d.status])}</span><PayChip d={d} side="shop" /></span>
      </div>
      <div className="or-sub">{inr(d.orderTotal)}{d.payment.amount ? ` · paid ${inr(d.payment.amount)}` : ''} · {time(d.updatedAt)}</div>
      {d.status === 'committed' && <HaanSteps d={d} />}
      <OrderPay d={d} who="shop" />
    </div>
  );
}

export function VoiceSetup({ shopId }: { shopId: string }) {
  const t = useT();
  const shop = useStore((s) => s.shops.find((x) => x.id === shopId))!;
  const vp = useStore((s) => s.voiceprints.find((v) => v.shopId === shopId));
  const [rec, setRec] = useState(false);
  const [lvl, setLvl] = useState(0);
  const [msg, setMsg] = useState('');
  const enrol = async () => {
    setMsg(''); setRec(true);
    try {
      const clip = await capture(ENROL_MS, setLvl);
      const sec = voicedSeconds(clip);
      if (sec < 1.2) { setMsg('Awaaz saaf nahi aayi — thoda paas se dobara boliye.'); setRec(false); return; }
      store.set((st) => {
        st.voiceprints = st.voiceprints.filter((v) => v.shopId !== shopId);
        st.voiceprints.push({ shopId, vector: embed(clip), enrolledAt: Date.now(), seconds: +sec.toFixed(1) });
      });
      try { localStorage.setItem(enrolKey(shopId), bytesToBase64(wavFromF32(clip))); } catch {}
      log('confirm', `Voice enrolled for ${shop.owner}`, { ok: true, detail: `${sec.toFixed(1)} s of speech · voiceprint kept on device` });
    } catch (e: any) { setMsg(e.message || 'Mic error'); }
    setRec(false);
  };
  return (
    <div className={`card voice-setup ${vp ? 'done' : ''}`}>
      <div className="card-h">🔐 {t('voice_setup')}</div>
      {vp ? <p>✓ {t('voice_on_file')} ({vp.seconds}s)</p> : <><p>{t('voice_setup_sub')}</p><blockquote>“Main {shop.owner}, {shop.name} se. Mera order main khud confirm karunga.”</blockquote></>}
      <button className={`btn-a ${vp ? '' : 'ok'}`} disabled={rec} onClick={enrol}>
        {rec ? <><span className="rec-dot" /> <Meter v={lvl} /></> : <><Icon name="mic" size={15} /> {vp ? t('re_enrol') : t('record')}</>}
      </button>
      {msg && <div className="err">{msg}</div>}
    </div>
  );
}

export function ShopDetails({ shopId }: { shopId: string }) {
  const t = useT();
  const shop = useStore((s) => s.shops.find((x) => x.id === shopId))!;
  const [f, setF] = useState({ name: shop.name, owner: shop.owner, area: shop.area });
  const [msg, setMsg] = useState('');
  const dirty = f.name !== shop.name || f.owner !== shop.owner || f.area !== shop.area;
  const save = () => { const r = updateShopDetails(shopId, f); setMsg(r.ok ? '✓ ' + t('saved') : r.error!); };
  return (
    <form className="card form shop-details" onSubmit={(e) => { e.preventDefault(); save(); }}>
      <div className="card-h">🏪 {t('shop_details')}</div>
      <label>{t('shop_name')}<input value={f.name} onChange={(e) => { setF({ ...f, name: e.target.value }); setMsg(''); }} required /></label>
      <label>{t('owner_name')}<input value={f.owner} onChange={(e) => { setF({ ...f, owner: e.target.value }); setMsg(''); }} /></label>
      <label>{t('area')}<AreaInput value={f.area} onChange={(v) => { setF({ ...f, area: v }); setMsg(''); }} placeholder={t('area_type')} /></label>
      <label>{t('phone')}<input value={`+91 ${shop.phone}`} disabled /></label>
      <p className="muted small">{t('phone_fixed')}</p>
      <button className="btn-a ok" disabled={!dirty || !f.name.trim()}>{t('save')}</button>
      {msg && <div className="note">{msg}</div>}
    </form>
  );
}

export function PinShop({ shopId }: { shopId: string }) {
  const t = useT();
  const shop = useStore((s) => s.shops.find((x) => x.id === shopId))!;
  const [p, setP] = useState(shop.gps);
  const [center, setCenter] = useState(shop.gps); // the map only re-centres for GPS, not while dragging
  const [msg, setMsg] = useState('');
  const gps = async () => { try { const g = await myLocation(); setP(g); setCenter(g); } catch (e: any) { setMsg(e.message); } };
  return (
    <div className="card pin-card" id="pin-shop">
      <div className="card-h">📍 {t('pin_shop')}</div>
      <p className="muted small">{t('pin_hint')}</p>
      <MapView center={center} zoom={16} pins={[{ id: 'pin', lat: p.lat, lng: p.lng, label: shop.name, kind: 'pin' }]} onPick={setP} height={200} />
      <div className="row-btns">
        <button className="btn-a" onClick={gps}>🎯 {t('use_gps')}</button>
        <button className="btn-a ok" onClick={() => { pinShop(shopId, p); setMsg('✓ ' + t('pin_saved')); }}>{t('save')}</button>
        <a className="btn-a" href={gmapsLink(p)} target="_blank" rel="noreferrer">{t('open_gmaps')}</a>
      </div>
      {msg && <div className="note">{msg}</div>}
    </div>
  );
}

/** Shopkeeper: "maine paisa diya" → the rep confirms "mil gaya". */
/** Shopkeeper speaks instead of tapping: payments and link requests. */
function ShopVoice({ shopId }: { shopId: string }) {
  const users = useStore((s) => s.users);
  const claims = useStore((s) => s.payments.filter((p) => p.shopId === shopId && p.status === 'claimed'));
  const reqs = useStore((s) => s.links.filter((l) => l.shopId === shopId && l.status === 'pending' && l.requestedBy === 'rep'));
  const who = (id?: string) => users.find((u) => u.id === id)?.name || 'Business';
  const items = [
    ...claims.map((c) => ({ id: c.id, label: `payment ${inr(c.amount)} ${c.mode} from ${c.by === 'malik' ? 'malik' : who(c.repId)}` })),
    ...reqs.map((l) => ({ id: l.id, label: `link request from rep ${who(l.repId)}` })),
  ];
  return (
    <VoiceCmd role="shop" hint={'Boliye: "haan paise mil gaye" ya "nahi mile"'} items={items}
      actions={[
        { id: 'received', desc: 'the shopkeeper got the payment (haan, mil gaya)' },
        { id: 'not_received', desc: 'the shopkeeper did NOT get the payment (nahi mila)' },
        { id: 'accept_link', desc: 'accept a rep\'s link request' },
        { id: 'deny_link', desc: 'deny a rep\'s link request' },
      ]}
      run={(r) => {
        const pick = <T extends { id: string }>(xs: T[]) => (r.all || !r.ids.length ? xs : xs.filter((x) => r.ids.includes(x.id)));
        if (r.action === 'received' || r.action === 'not_received') {
          const cs = pick(claims); if (!cs.length) return 'Koi payment check karne ko nahi.';
          cs.forEach((c) => shopAnswerPayment(c.id, r.action === 'received'));
          return `${r.action === 'received' ? '✓ Mil gaye' : '✕ Nahi mile'}: ${cs.map((c) => inr(c.amount)).join(', ')}`;
        }
        if (r.action === 'accept_link' || r.action === 'deny_link') {
          const ls = pick(reqs); if (!ls.length) return 'Koi request nahi.';
          ls.forEach((l) => respondLink(l.id, r.action === 'accept_link' ? 'connected' : 'denied'));
          return `${r.action === 'accept_link' ? '✓ Jod diya' : '✕ Mana kiya'}: ${ls.map((l) => who(l.repId)).join(', ')}`;
        }
      }} />
  );
}

function PaidBox({ shopId }: { shopId: string }) {
  const t = useT();
  const users = useStore((s) => s.users);
  const claims = useStore((s) => s.payments.filter((p) => p.shopId === shopId && p.status === 'claimed'));
  if (!claims.length) return null;
  return (
    <div className="card paid-box pay-ask">
      <b>💰 {t('pay_check')}</b>
      {claims.map((c) => (
        <div key={c.id} className="claim-row">
          <span>💰 {c.by === 'malik' ? 'Business' : users.find((u) => u.id === c.repId)?.name || 'Rep'} · <b>{inr(c.amount)}</b> {c.mode.toUpperCase()}</span>
          <span className="row-btns">
            <button className="btn-a ok sm" onClick={() => shopAnswerPayment(c.id, true)}>✓ {t('received_btn')}</button>
            <button className="btn-a sm" onClick={() => shopAnswerPayment(c.id, false)}>✕ {t('not_received_btn')}</button>
          </span>
        </div>
      ))}
    </div>
  );
}

type Filter = 'all' | 'orders' | 'payments' | 'pending';

export function ShopKhata({ shopId }: { shopId: string }) {
  const t = useT();
  const s = useStore((x) => x);
  const shop = s.shops.find((x) => x.id === shopId)!;
  const [f, setF] = useState<Filter>('all');
  const [q, setQ] = useState('');
  const rows = useMemo(() => {
    const list: { id: string; at: number; kind: 'order' | 'payment' | 'pending'; title: string; sub: string; amount: number; sign: '+' | '−' | ''; status?: string; receipt?: (typeof s.receipts)[number] }[] = [];
    s.ledger.filter((l) => l.shopId === shopId).forEach((l) =>
      list.push({ id: l.id, at: l.at, kind: l.type === 'sale' ? 'order' : 'payment', title: l.type === 'sale' ? `Order ${l.ref}` : `Payment · ${l.mode?.toUpperCase()}`, sub: `${t('balance')} ${inr(l.balanceAfter)}`, amount: l.amount, sign: l.type === 'sale' ? '+' : '−', receipt: s.receipts.find((r) => r.id === 'RCPT-' + l.ref.split('-')[1]) })
    );
    s.drafts.filter((d) => d.shopId === shopId && d.wa && !['committed', 'cancelled'].includes(d.status)).forEach((d) =>
      list.push({ id: d.id + '-p', at: d.updatedAt, kind: 'pending', title: `${d.items.map((i) => `${i.qty} ${i.name.split(' ')[0]}`).join(', ')}`, sub: t(STATUS_KEY[d.status]), amount: d.orderTotal, sign: '', status: d.status })
    );
    return list
      .filter((r) => f === 'all' || (f === 'orders' && r.kind === 'order') || (f === 'payments' && r.kind === 'payment') || (f === 'pending' && r.kind === 'pending'))
      .filter((r) => !q || (r.title + r.sub).toLowerCase().includes(q.toLowerCase()))
      .sort((a, b) => b.at - a.at);
  }, [s.ledger, s.drafts, s.receipts, shopId, f, q]);
  const paidTotal = s.ledger.filter((l) => l.shopId === shopId && l.type === 'payment').reduce((a, l) => a + l.amount, 0);
  const ordersTotal = s.ledger.filter((l) => l.shopId === shopId && l.type === 'sale').reduce((a, l) => a + l.amount, 0);
  const lastReceipt = [...s.receipts].reverse().find((r) => r.shopId === shopId);

  return (
    <div className="screen pad">
      <div className="khata-hero">
        <div><span>{t('total_due')}</span><b>{inr(shop.balance)}</b></div>
        <div className="kh-mini"><span>{t('orders')}</span><b>{inr(ordersTotal)}</b></div>
        <div className="kh-mini"><span>{t('paid')}</span><b>{inr(paidTotal)}</b></div>
      </div>
      <PaidBox shopId={shopId} />
      <div className="filters" role="tablist">
        {(['all', 'orders', 'payments', 'pending'] as Filter[]).map((k) => (
          <button key={k} role="tab" aria-selected={f === k} className={f === k ? 'on' : ''} onClick={() => setF(k)}>
            {t(k === 'pending' ? 'pending_dues' : k)}
          </button>
        ))}
      </div>
      <input className="search" placeholder={t('search')} value={q} onChange={(e) => setQ(e.target.value)} aria-label={t('search')} />
      {!rows.length && <div className="empty-card">{t('no_orders')}</div>}
      <ul className="tx-list">
        {rows.map((r) => (
          <li key={r.id} className={`tx k-${r.kind}`}>
            <span className="tx-ic">{r.kind === 'order' ? '📦' : r.kind === 'payment' ? '₹' : '⏳'}</span>
            <div className="tx-main">
              <b>{r.title}</b>
              <span>{r.sub} · {new Date(r.at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })} {time(r.at)}</span>
              {r.receipt && <span className="tx-rc">🧾 {r.receipt.id}</span>}
              {r.kind === 'order' && (() => { const d = s.drafts.find((x) => x.id === r.id.replace(/-S$/, '')); return d ? <span><PayChip d={d} side="shop" /></span> : null; })()}
            </div>
            <span className={`tx-amt ${r.sign === '−' ? 'credit' : ''}`}>{r.sign}{inr(r.amount)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function ShopItems({ shopId }: { shopId: string }) {
  const t = useT();
  const shop = useStore((s) => s.shops.find((x) => x.id === shopId))!;
  const products = useStore((s) => s.products);
  type Row = { sku: string; rate: number; discountPct: number; listRate: number; packs: number; stock: number };
  const rowOf = (p: (typeof products)[number], c?: { rate: number; discountPct?: number; listRate?: number }): Row =>
    // Show the final price (old discount % folded in) — the shopkeeper just types the price they want.
    ({ sku: p.sku, rate: c ? Math.round(c.rate * (1 - (c.discountPct || 0) / 100)) : p.ratePerPeti, discountPct: 0, listRate: c?.listRate ?? p.ratePerPeti, packs: p.packsPerPeti, stock: Math.max(0, Math.round(p.stockPeti)) });
  // Only what the shopkeeper added. Nothing is filled in for them.
  const [rows, setRows] = useState<Row[]>(() => (shop.catalog || []).map((c) => { const p = products.find((x) => x.sku === c.sku); return p ? rowOf(p, c) : null; }).filter(Boolean) as Row[]);
  const [ok, setOk] = useState(false);
  const [base, setBase] = useState(() => JSON.stringify(rows));
  const changed = JSON.stringify(rows) === base ? 0 : Math.max(1, rows.filter((r) => !base.includes(JSON.stringify(r))).length + (JSON.parse(base) as Row[]).filter((b) => !rows.some((r) => r.sku === b.sku)).length);
  const timer = useRef<number>();
  // Live update: when Munshi (voice) or the other phone changes stock, price or the item list, show it at once.
  // Rows the shopkeeper is still editing here are kept; everything else follows the books.
  const fresh = JSON.stringify((shop.catalog || []).map((c) => { const p = products.find((x) => x.sku === c.sku); return p ? rowOf(p, c) : null; }).filter(Boolean));
  useEffect(() => {
    if (fresh === base) return;
    const next = JSON.parse(fresh) as Row[];
    const old = JSON.parse(base) as Row[];
    const edited = rows.filter((r) => { const b = old.find((x) => x.sku === r.sku); return !b || JSON.stringify(b) !== JSON.stringify(r); });
    const merged = [...edited.filter((r) => !next.some((n) => n.sku === r.sku) && !old.some((o) => o.sku === r.sku)), ...next.map((n) => edited.find((e) => e.sku === n.sku) || n)];
    setRows(merged);
    setBase(fresh);
  }, [fresh]); // eslint-disable-line react-hooks/exhaustive-deps
  const [q, setQ] = useState('');
  const [newRate, setNewRate] = useState('');
  const [newList, setNewList] = useState('');
  const [newStock, setNewStock] = useState('');
  const [err, setErr] = useState('');
  const add = () => {
    setErr('');
    const name = q.trim();
    if (!name) return;
    const hit = products.find((p) => p.name.toLowerCase() === name.toLowerCase()) || products.find((p) => `${p.name} ${p.aliases.join(' ')}`.toLowerCase().includes(name.toLowerCase()));
    let p = hit;
    if (!p) {
      const rate = Math.round(+newRate);
      if (!rate) { setErr(t('new_item_rate')); return; }
      p = addOwnProduct(name, rate);
    }
    if (rows.some((r) => r.sku === p!.sku)) { setErr(`${p.name}: ${t('already_added')}`); return; }
    const row = rowOf(p, newRate ? { rate: Math.round(+newRate) } : undefined);
    if (newList) row.listRate = Math.round(+newList); else if (!hit && newRate) row.listRate = Math.round(+newRate);
    if (newStock !== '') row.stock = Math.max(0, Math.round(+newStock));
    setRows([row, ...rows]);
    setQ(''); setNewRate(''); setNewList(''); setNewStock('');
  };
  const save = () => {
    saveStock(rows.map(({ sku, packs, stock }) => ({ sku, packsPerPeti: packs, stockPeti: stock })));
    saveCatalog(shopId, rows.map(({ sku, rate, discountPct, listRate }) => ({ sku, rate, discountPct, ...(listRate !== products.find((p) => p.sku === sku)?.ratePerPeti ? { listRate } : {}) })));
    setBase(JSON.stringify(rows));
    setOk(true);
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setOk(false), 1800);
  };
  const known = !!q.trim() && products.some((p) => p.name.toLowerCase() === q.trim().toLowerCase());
  return (
    <div className="screen pad">
      <h3 className="sec-h">{t('my_items')}</h3>
      <form className="add-item card" onSubmit={(e) => { e.preventDefault(); add(); }}>
        <input list="shop-add-items" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('add_item_hint')} aria-label={t('add_item_hint')} />
        <datalist id="shop-add-items">{products.filter((p) => !p.sku.startsWith("OWN-") && !rows.some((r) => r.sku === p.sku)).map((p) => <option key={p.sku} value={p.name} />)}</datalist>
        <button className="btn-a ok" disabled={!q.trim()}>+ {t('add')}</button>
        {!!q.trim() && (
          <div className="add-fields">
            <label>{t('stock')} (peti)<input type="number" inputMode="numeric" min={0} value={newStock} onChange={(e) => setNewStock(e.target.value)} placeholder={known ? String(Math.round(products.find((p) => p.name.toLowerCase() === q.trim().toLowerCase())!.stockPeti)) : '0'} /></label>
            <label>{t('list_price')} ₹<input type="number" inputMode="numeric" min={0} value={newList} onChange={(e) => setNewList(e.target.value)} placeholder={known ? String(products.find((p) => p.name.toLowerCase() === q.trim().toLowerCase())!.ratePerPeti) : ''} /></label>
            <label>{t('my_price')} ₹<input type="number" inputMode="numeric" min={0} value={newRate} onChange={(e) => setNewRate(e.target.value)} placeholder={known ? String(products.find((p) => p.name.toLowerCase() === q.trim().toLowerCase())!.ratePerPeti) : t('required')} /></label>
          </div>
        )}
        {err && <div className="err">{err}</div>}
      </form>
      {!rows.length && <div className="empty-card">{t('no_items_yet')}</div>}
      <ul className="items">
        {rows.map((r, i) => {
          const p = products.find((x) => x.sku === r.sku)!;
          const set = (patch: Partial<Row>) => setRows(rows.map((x, j) => (j === i ? { ...x, ...patch } : x)));
          return (
            <li key={r.sku}>
              <button className="it-x" onClick={() => setRows(rows.filter((_, j) => j !== i))} aria-label={`${t('remove')} ${p.name}`} title={t('remove')}>✕</button>
              <div className="it-name"><span><b>{p.name}</b>{r.stock === 0 ? <small className="hot">{t('out_of_stock')}</small> : r.stock < 10 ? <small className="warn-t">{t('low_stock')}</small> : null}</span></div>
              <label className="it-f list-price">{t('per_peti')}<span><input type="number" inputMode="numeric" min={1} value={r.packs} onChange={(e) => set({ packs: Math.max(1, +e.target.value) })} aria-label={`${t('per_peti')} ${p.name}`} /></span></label>
              <label className="it-f list-price">{t('stock')} (peti)<span><input type="number" inputMode="numeric" min={0} value={r.stock} onChange={(e) => set({ stock: Math.max(0, +e.target.value) })} aria-label={`${t('stock')} ${p.name}`} /></span></label>
              <label className="it-f list-price">{t('list_price')}<span>₹<input type="number" inputMode="numeric" value={r.listRate} onChange={(e) => set({ listRate: +e.target.value })} aria-label={`${t('list_price')} ${p.name}`} /></span></label>
              <label className="it-f my-price">{t('my_price')}<span>₹<input type="number" inputMode="numeric" value={r.rate} onChange={(e) => set({ rate: +e.target.value, discountPct: 0 })} aria-label={`${t('my_price')} ${p.name}`} /></span></label>
              {r.rate > 0 && r.listRate > 0 && r.rate < r.listRate && <div className="it-warn">⚠ Below company rate ₹{r.listRate}: loss of ₹{r.listRate - r.rate} per peti</div>}
            </li>
          );
        })}
      </ul>
      <div className="sticky-save">
        {changed > 0
          ? <button className="btn-a ok big" onClick={save}>{t('save_changes')} ({changed})</button>
          : <div className={`save-state ${ok ? 'ok' : ''}`}>{ok ? `✓ ${t('saved_note')}` : t('all_saved')}</div>}
      </div>
    </div>
  );
}

/** Shopkeeper: the reps (and their malik) this shop has accepted. Remove or block any of them. */
export function MyReps({ shopId }: { shopId: string }) {
  const t = useT();
  const links = useStore((s) => s.links.filter((l) => l.shopId === shopId && (l.status === 'connected' || l.status === 'blocked')));
  const users = useStore((s) => s.users);
  const on = links.filter((l) => l.status === 'connected');
  const blocked = links.filter((l) => l.status === 'blocked');
  const who = (id: string) => { const r = users.find((u) => u.id === id); const m = r?.teamStatus === 'active' ? users.find((u) => u.id === r.ownerId) : undefined; return { r, m }; };
  return (
    <div className="card my-reps" id="my-reps">
      <div className="card-h">🤝 {t('my_reps')} · {on.length}</div>
      {!on.length && <p className="muted small">{t('no_reps_yet')}</p>}
      <ul className="rep-links">
        {on.map((l) => { const { r, m } = who(l.repId); return (
          <li key={l.id}>
            <div><b>{r?.name || 'Business'}</b><span className="muted small">{r?.phone ? ` · ${r.phone}` : ''}{m ? ` · ${m.company || m.name}` : ''}</span></div>
            <span className="row-btns">
              <button className="link small" onClick={() => { if (confirm(`${t('remove')} ${r?.name}?`)) removeLink(l.id); }}>{t('remove')}</button>
              <button className="link small danger" onClick={() => { if (confirm(`${t('block')} ${r?.name}?`)) respondLink(l.id, 'blocked'); }}>{t('block')}</button>
            </span>
          </li>
        ); })}
      </ul>
      {!!blocked.length && (
        <details className="muted small"><summary>{t('blocked')} · {blocked.length}</summary>
          {blocked.map((l) => <div key={l.id} className="rep-links-b">{who(l.repId).r?.name} · <button className="link small" onClick={() => removeLink(l.id)}>{t('unblock')}</button></div>)}
        </details>
      )}
    </div>
  );
}

/** Rep / malik: one QR any shop can scan, plus "shop says it paid" claims to confirm. */
export function PayCard({ userId, shopIds }: { userId: string; shopIds: string[] }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const link = useStore(() => upiLinkFor(userId));
  const shops = useStore((s) => s.shops);
  const claims = useStore((s) => s.payments.filter((p) => p.status === 'claimed' && shopIds.includes(p.shopId)));
  return (
    <div className="card pay-card">
      <div className="card-h">
        <span>💳 {t('my_upi_qr')}</span>
        {link && <button className="link small" onClick={() => setOpen(!open)}>{open ? '▾' : '▸'} QR</button>}
      </div>
      {!link && <p className="muted small">{t('no_upi')}</p>}
      {link && open && <><UpiQr link={link} /><p className="muted small">{t('pay_qr_sub')}</p></>}
      {!!claims.length && store.get().session?.role === 'shop' && (
        <>
          <b className="small">{t('pay_check')}</b>
          {claims.map((c) => (
            <div key={c.id} className="claim-row">
              <span>{shops.find((x) => x.id === c.shopId)?.name} · <b>{inr(c.amount)}</b> {c.mode.toUpperCase()}</span>
              <span className="row-btns">
                <button className="btn-a ok sm" onClick={() => shopAnswerPayment(c.id, true)}>✓ {t('received_btn')}</button>
                <button className="btn-a sm" onClick={() => shopAnswerPayment(c.id, false)}>✕</button>
              </span>
            </div>
          ))}
        </>
      )}
    </div>
  );
}

/** Payment status of a saved order, in the words of each side: Business "Payment done", Shop "Payment received". */
export function PayChip({ d, side }: { d: Draft; side: 'business' | 'shop' }) {
  useStore((s) => s.payments);
  if (d.status !== 'committed') return null;
  const p = orderPay(d);
  if (!p.due && !p.payment) return null;
  const biz = side === 'business';
  const [cls, label] = p.status === 'received' ? ['pay-ok', biz ? '✓ Payment done' : '✓ Payment received']
    : p.status === 'claimed' ? ['pay-wait', biz ? '⏳ Paid · shop to confirm' : '💰 Payment came · confirm']
    : p.status === 'rejected' ? ['pay-due', biz ? '✕ Shop: not received' : '✕ Not received']
    : ['pay-due', biz ? 'Payment due' : 'Payment pending'];
  return <span className={`chip ${cls}`}>{label}</span>;
}

/** Pay one saved order. Rep / malik: "Pay ₹X" (UPI) or "Paid cash". Shopkeeper: "Received / Not received". */
export function OrderPay({ d, who }: { d: Draft; who: 'shop' | 'rep' | 'owner' }) {
  const t = useT();
  const users = useStore((s) => s.users);
  useStore((s) => s.payments); // re-render when a payment changes
  const [upi, setUpi] = useState(false);
  if (d.status !== 'committed') return null;
  const { due, status, payment } = orderPay(d);
  const amt = payment?.amount ?? due;
  if (!amt) return null;
  const stop = (e: React.MouseEvent) => e.stopPropagation();
  const by: 'rep' | 'malik' = who === 'owner' ? 'malik' : 'rep';
  // Done / waiting is shown by the PayChip on the row; this line is only for what needs a tap.
  if (status === 'received') return null;
  if (status === 'claimed') return null; // the chip says it; the shop answers in "Payments to check"
  if (who === 'shop') return <div className="pay-line" onClick={stop}><span>{t('due')} <b>{inr(amt)}</b> · {status === 'rejected' ? t('you_said_not') : t('wait_rep_pay')}</span></div>;
  return (
    <div className="pay-line" onClick={stop}>
      <span>{status === 'rejected' ? <b className="hot">✕ {t('shop_not_received')}</b> : <>{t('due')} <b>{inr(amt)}</b></>}</span>
      <span className="row-btns">
        <button className="btn-a ok sm" onClick={() => setUpi(true)}>{t('pay_btn')} {inr(amt)}</button>
        <button className="btn-a sm" onClick={() => payOrder(d.id, 'cash', by)}>{t('paid_cash')}</button>
      </span>
      {upi && <MockUpi d={d} amount={amt} by={by} onClose={() => setUpi(false)} />}
    </div>
  );
}

/** Prototype UPI screen: shows who gets the money, a QR, "Open UPI app", and a demo Pay button. */
function MockUpi({ d, amount, by, onClose }: { d: Draft; amount: number; by: 'rep' | 'malik'; onClose: () => void }) {
  const t = useT();
  const payee = shopPayee(d.shopId);
  const link = shopUpiLink(d.shopId, amount, d.receiptId || d.id);
  const [step, setStep] = useState<'pay' | 'busy' | 'done'>('pay');
  const pay = () => {
    setStep('busy');
    setTimeout(() => { payOrder(d.id, 'upi', by); setStep('done'); setTimeout(onClose, 1400); }, 1200);
  };
  return (
    <div className="upi-overlay" role="dialog" aria-label="UPI payment" onClick={onClose}>
      <div className="upi-sheet" onClick={(e) => e.stopPropagation()}>
        {step === 'done' ? (
          <div className="upi-done">✓<b>{t('payment_sent')}</b><span>{inr(amount)}</span></div>
        ) : (
          <>
            <div className="upi-h">UPI</div>
            <div className="upi-to">{t('paying_to')} <b>{payee?.name || store.get().shops.find((x) => x.id === d.shopId)?.name || 'Shop'}</b><span>{payee?.id || 'demo@upi'}</span></div>
            <div className="upi-amt">{inr(amount)}</div>
            <UpiQr link={link || `upi://pay?pa=demo@upi&pn=Munshi&am=${amount}&cu=INR`} />
            {link && <a className="btn-a" href={link}>{t('open_upi_app')}</a>}
            <button className="btn-a ok big" disabled={step === 'busy'} onClick={pay}>{step === 'busy' ? '…' : `${t('pay_btn')} ${inr(amount)}`}</button>
            <button className="link small" onClick={onClose}>{t('cancel')}</button>
          </>
        )}
      </div>
    </div>
  );
}
