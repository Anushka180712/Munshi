import { useEffect, useRef, useState } from 'react';
import { brand } from '../../brand.config';
import { useStore, store, log, metric, inr } from '../backend/store';
import { recordShopkeeperReply, distanceM } from '../backend/api';
import { recordClip, wavFromF32, bytesToBase64 } from '../lib/audio';
import { embed, score, voicedSeconds, mixAtSnr, kiranaNoise, estimateSnr } from '../lib/speaker';
import { live } from '../lib/live';
import { DraftLines, Icon, time } from './ui';
import qrcode from 'qrcode-generator';

function UpiQr({ link }: { link: string }) {
  const q = qrcode(0, 'M');
  q.addData(link);
  q.make();
  return <div className="upi-qr" aria-label="UPI QR code" dangerouslySetInnerHTML={{ __html: q.createSvgTag({ cellSize: 3, margin: 2, scalable: true }) }} />;
}

const ENROL_MS = 5000;
const REPLY_MS = 3500;
export const enrolKey = (shopId: string) => `munshi-enrol-${shopId}`;

export function ShopPhone() {
  const s = useStore((x) => x);
  const draft = [...s.drafts].reverse().find((d) => ['awaiting_shopkeeper', 'confirmed', 'disputed', 'committed'].includes(d.status) && d.wa);
  const shopId = draft?.shopId ?? s.drafts.find((d) => d.id === s.activeDraftId)?.shopId ?? 'SH-101';
  const shop = s.shops.find((x) => x.id === shopId)!;
  const vp = s.voiceprints.find((v) => v.shopId === shopId);
  const receipts = s.receipts.filter((r) => r.shopId === shopId);
  const history = s.drafts.filter((d) => d.shopId === shopId && d.wa);
  const [rec, setRec] = useState<'idle' | 'enrol' | 'reply' | 'checking'>('idle');
  const [lvl, setLvl] = useState(0);
  const [away, setAway] = useState(false);
  const [msg, setMsg] = useState('');
  const abort = useRef<AbortController | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  useEffect(() => { scroller.current?.scrollTo({ top: 99999, behavior: 'smooth' }); }, [history.length, draft?.status, receipts.length, draft?.wa?.deliveredAt]);

  const phoneGps = () => {
    const j = () => (Math.random() - 0.5) * 0.00015;
    return away ? { lat: shop.gps.lat + 0.018, lng: shop.gps.lng - 0.012 } : { lat: shop.gps.lat + j(), lng: shop.gps.lng + j() };
  };

  const capture = async (ms: number, mode: 'enrol' | 'reply') => {
    live.micPaused = true; // don't let Munshi hear the shopkeeper's private reply
    setRec(mode);
    abort.current = new AbortController();
    try {
      return await recordClip(ms, (r) => setLvl(Math.min(1, r * 12)), abort.current.signal);
    } finally {
      live.micPaused = false;
      setLvl(0);
    }
  };

  const enrol = async () => {
    setMsg('');
    try {
      const clip = await capture(ENROL_MS, 'enrol');
      const sec = voicedSeconds(clip);
      if (sec < 1.2) { setMsg('Awaaz saaf nahi aayi — thoda paas se dobara boliye.'); setRec('idle'); return; }
      const vector = embed(clip);
      store.set((st) => {
        st.voiceprints = st.voiceprints.filter((v) => v.shopId !== shopId);
        st.voiceprints.push({ shopId, vector, enrolledAt: Date.now(), seconds: +sec.toFixed(1) });
      });
      try { localStorage.setItem(enrolKey(shopId), bytesToBase64(wavFromF32(clip))); } catch {}
      log('confirm', `Voice enrolled for ${shop.owner}`, { ok: true, detail: `${sec.toFixed(1)} s of speech · stored as a voiceprint on device` });
    } catch (e: any) {
      setMsg(e.message || 'Mic error');
    }
    setRec('idle');
  };

  const tapConfirm = (yes: boolean) => {
    if (!draft) return;
    recordShopkeeperReply(draft.id, {
      method: 'tap',
      at: Date.now(),
      gps: phoneGps(),
      intent: yes ? 'yes' : 'no',
      verified: yes,
      reason: yes ? `Confirm tapped from registered number ${shop.whatsapp}` : 'Shopkeeper tapped "Galat hai" (rejected)',
    });
  };

  const voiceReply = async () => {
    if (!draft) return;
    setMsg('');
    let clip = await capture(REPLY_MS, 'reply');
    setRec('checking');
    const noisy = s.settings.kiranaNoise;
    if (noisy) clip = mixAtSnr(clip, kiranaNoise(clip.length), 5);
    const t0 = performance.now();
    const sc = vp ? score(vp.vector, embed(clip)) : 0;
    const snr = estimateSnr(clip);
    const matchMs = performance.now() - t0;
    const summary = `${shop.name}: ${draft.items.map((i) => `${i.qty} peti ${i.name}`).join(', ')}${draft.payment.amount ? `, ${inr(draft.payment.amount)} ${draft.payment.mode} received` : ''}`;
    let intent: 'yes' | 'no' | 'unclear' = 'unclear', transcript = '', issue = '';
    const t1 = performance.now();
    try {
      const r = await fetch('/api/gemini', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ task: 'reply-intent', audio: bytesToBase64(wavFromF32(clip)), mimeType: 'audio/wav', summary }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error);
      intent = j.intent; transcript = j.transcript; issue = j.issue || '';
      log('tool', 'Gemini: understand voice reply', { ok: true, ms: Math.round(performance.now() - t1), detail: `${j.model} → "${transcript}" = ${intent} (${Math.round((j.confidence || 0) * 100)}%)` });
      metric('tool', performance.now() - t1, 'reply-intent');
    } catch (e: any) {
      log('error', 'Could not understand voice reply', { ok: false, detail: e.message });
    }
    const thr = s.settings.speakerThreshold;
    const matched = !!vp && sc >= thr;
    const verified = intent === 'yes' && matched;
    const reason = !vp
      ? 'No voice sample enrolled for this shopkeeper'
      : intent === 'no'
      ? `Shopkeeper said no${issue ? `: ${issue}` : ''}`
      : intent === 'unclear'
      ? 'Reply was not clear (noise?) — ask to repeat or tap Confirm'
      : !matched && snr < 12
      ? `Too noisy to verify the voice (SNR ≈ ${snr} dB, match ${sc.toFixed(2)}). Ask the shopkeeper to tap Confirm on their own phone`
      : !matched
      ? `Voice did not match the enrolled sample (${sc.toFixed(2)} < ${thr.toFixed(2)})`
      : `Voice matched ${sc.toFixed(2)} ≥ ${thr.toFixed(2)} and said yes`;
    log('confirm', `Speaker match ${sc.toFixed(2)}${noisy ? ' (kirana noise)' : ''}`, { ok: matched, ms: Math.round(matchMs), detail: `on-device voiceprint · threshold ${thr} · SNR ≈ ${snr} dB` });
    try { localStorage.setItem(`munshi-clip-${draft.id}`, bytesToBase64(wavFromF32(clip))); } catch {}
    recordShopkeeperReply(draft.id, { method: 'voice', at: Date.now(), gps: phoneGps(), speakerScore: sc, speakerThreshold: thr, transcript, intent, noisy, verified, reason });
    setRec('idle');
  };

  const failed = !!draft?.wa?.failed;
  const canAct = draft && draft.status === 'awaiting_shopkeeper' && (draft.wa?.deliveredAt || failed);

  return (
    <div className="phone shop">
      <div className="phone-notch" />
      <div className="wa-bar">
        <div className="wa-avatar"><img src={brand.logo} alt="" /></div>
        <div className="wa-title">
          <strong>{brand.company.split(',')[0]} <span className="verified">✓</span></strong>
          <span>Business account · via {brand.name}</span>
        </div>
      </div>
      <div className="wa-sub">
        <Icon name="phone" size={12} /> {shop.owner} · {shop.whatsapp} · <b>{shop.name}</b>
      </div>

      <div className="wa-chat" ref={scroller}>
        <div className="wa-day">TODAY</div>

        {!vp ? (
          <div className="wa-msg in enrol">
            <div className="wa-h">One-time voice setup 🔐</div>
            <p>
              {shop.owner.split(' ')[0]} ji, {brand.name} pe aapka “haan” sirf aapki awaaz se maana jayega. 5 second boliye:
            </p>
            <blockquote>“Main {shop.owner}, {shop.name} se. Mera order main khud confirm karunga.”</blockquote>
            <button className="wa-btn primary" disabled={rec !== 'idle'} onClick={enrol}>
              {rec === 'enrol' ? <><span className="rec-dot" /> Recording… <Meter v={lvl} /></> : <><Icon name="mic" size={15} /> Record voice sample</>}
            </button>
            {msg && <div className="wa-err">{msg}</div>}
          </div>
        ) : (
          <div className="wa-sys">🔐 Voice sample on file ({vp.seconds}s) · matched on device</div>
        )}

        {history.map((d) => (
          <div key={d.id} className={`wa-msg in order ${d.id === draft?.id ? '' : 'old'}`}>
            <div className="wa-h">Order confirmation · {d.id}</div>
            <DraftLines d={d} compact />
            <div className="wa-foot">
              {d.wa?.failed ? <span className="wa-fail">Not delivered · retrying</span> : d.wa?.deliveredAt ? time(d.wa.deliveredAt) : 'sending…'}
            </div>
            {d.status === 'awaiting_shopkeeper' && d.id === draft?.id && (
              <div className="wa-actions">
                <button className="wa-btn primary" disabled={!canAct || failed || rec !== 'idle'} onClick={() => tapConfirm(true)}>
                  <Icon name="check" size={15} /> Confirm
                </button>
                <button className="wa-btn" disabled={!canAct || failed || rec !== 'idle'} onClick={() => tapConfirm(false)}>
                  <Icon name="x" size={15} /> Galat hai
                </button>
                <button className="wa-btn voice" disabled={!canAct || rec !== 'idle' || !vp} onClick={voiceReply}>
                  {rec === 'reply' ? <><span className="rec-dot" /> Boliye… <Meter v={lvl} /></> : rec === 'checking' ? 'Checking voice…' : <><Icon name="mic" size={15} /> {failed ? 'No signal: say “haan” on rep’s phone' : 'Reply “haan” by voice'}</>}
                </button>
              </div>
            )}
            {d.confirmation && (
              <div className={`stamp ${d.confirmation.verified ? 'ok' : 'bad'}`}>
                <div className="stamp-h">{d.confirmation.verified ? '✓ DO-TARAF HAAN' : '✗ NOT VERIFIED'}</div>
                <div>{d.confirmation.reason}</div>
                <div className="stamp-meta">
                  {d.confirmation.method === 'voice' && d.confirmation.speakerScore != null && <span>🎙 match {d.confirmation.speakerScore.toFixed(2)}{d.confirmation.noisy ? ' · noisy' : ''}</span>}
                  <span>📍 {d.confirmation.distanceM} m from shop</span>
                  <span>🕒 {time(d.confirmation.at)}</span>
                  {d.confirmation.transcript && <span>“{d.confirmation.transcript}”</span>}
                </div>
              </div>
            )}
          </div>
        ))}

        {receipts.map((r) => (
          <div key={r.id} className="wa-msg in receipt">
            <div className="wa-h">🧾 Receipt {r.id}</div>
            <p>{r.text}</p>
            {r.upi && (
              <div className="upi">
                <UpiQr link={r.upi.link} />
                <div>
                  <b>Pay {inr(r.upi.amount)} by UPI</b>
                  <span>Scan or tap — any UPI app. No extra charge.</span>
                  <a className="wa-btn primary" href={r.upi.link}>Pay with UPI</a>
                </div>
              </div>
            )}
            <div className="wa-foot">{time(r.at)}</div>
          </div>
        ))}
        {!history.length && vp && <div className="wa-empty">Rep ke “haan” ke baad order yahan aayega.</div>}
      </div>

      <div className="wa-test">
        <label><input type="checkbox" checked={s.settings.kiranaNoise} onChange={(e) => store.set((st) => { st.settings.kiranaNoise = e.target.checked; })} /> Add kirana noise to reply</label>
        <label><input type="checkbox" checked={away} onChange={(e) => setAway(e.target.checked)} /> Reply from 2 km away</label>
        {vp && <button className="link" onClick={() => store.set((st) => { st.voiceprints = st.voiceprints.filter((v) => v.shopId !== shopId); })}>Re-enrol</button>}
      </div>
    </div>
  );
}

function Meter({ v }: { v: number }) {
  return <span className="meter"><i style={{ transform: `scaleX(${Math.max(0.05, v)})` }} /></span>;
}

export { distanceM };
