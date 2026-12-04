import { useEffect, useRef, useState } from 'react';
import { brand } from '../../brand.config';
import { useStore, store } from '../backend/store';
import { LOCATIONS } from '../backend/seed';
import { live } from '../lib/live';
import { Icon, HaanSteps, DraftLines, STATUS_LABEL } from './ui';

import { LANGS } from '../i18n';
import { useT } from '../strings';
import { log, metric } from '../backend/store';
import { bytesToBase64 } from '../lib/audio';
import { recordOfflineNote } from '../lib/offline';
import { reorderSuggestions, distanceM } from '../backend/api';

/** Shrink a camera photo to ≤1280 px JPEG so upload + Gemini stay fast on 3G. */
async function shrinkImage(file: File): Promise<string> {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, 1280 / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * k);
  c.height = Math.round(bmp.height * k);
  c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
  const blob: Blob = await new Promise((r) => c.toBlob((b) => r(b!), 'image/jpeg', 0.82));
  return bytesToBase64(new Uint8Array(await blob.arrayBuffer()));
}

export function RepVoice() {
  const t = useT();
  const noiseLvl = useStore((s) => s.noise);
  const focus = useStore((s) => s.shops.find((x) => x.id === s.focusShopId));
  const status = useStore((s) => s.live.status);
  const speaking = useStore((s) => s.live.speaking);
  const transcript = useStore((s) => s.transcript);
  const draft = useStore((s) => s.drafts.find((d) => d.id === s.activeDraftId));
  const loc = useStore((s) => s.settings.location);
  const langKey = useStore((s) => s.settings.lang);
  const noisy = useStore((s) => s.settings.counterNoise);
  const L = LANGS[langKey] ?? LANGS.hinglish;
  const [photoBusy, setPhotoBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const offline = useStore((s) => s.settings.network === 'offline');
  const queue = useStore((s) => s.offlineQueue);
  const shops = useStore((s) => s.shops);
  const orders = useStore((s) => s.orders.length);
  const [offRec, setOffRec] = useState<AbortController | null>(null);
  const here = LOCATIONS[loc];
  const atShop = focus ?? shops.find((sh) => distanceM(here, sh.gps) < 150 && sh.status === 'connected');
  const tips = atShop ? reorderSuggestions(atShop.id) : [];
  void orders;
  const pendingNotes = queue.filter((q) => q.status !== 'sent').length;
  const shopName = useStore((s) => s.shops.find((x) => x.id === draft?.shopId)?.name);
  const [text, setText] = useState('');
  const [err, setErr] = useState('');
  const [level, setLevel] = useState(0);
  const [needPass, setNeedPass] = useState(false);
  const [pass, setPass] = useState(() => sessionStorage.getItem('munshi-pass') || '');
  const scroller = useRef<HTMLDivElement>(null);

  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: 'smooth' });
  }, [transcript]);

  useEffect(() => {
    live.onLevel = (l) => setLevel(l);
    return () => { live.onLevel = undefined; };
  }, []);

  const start = async () => {
    setErr('');
    try {
      await live.start(pass || undefined);
      if (pass) sessionStorage.setItem('munshi-pass', pass);
      setNeedPass(false);
    } catch (e: any) {
      if (e.code === 'passcode') { setNeedPass(true); setErr(pass ? 'Wrong passcode' : ''); }
      else setErr(e.message?.includes('Permission') || e.name === 'NotAllowedError' ? 'Mic permission chahiye — browser mein allow karein.' : e.message || 'Could not connect');
      live.stop();
    }
  };
  const recordOffline = async () => {
    if (offRec) { offRec.abort(); return; }
    const ac = new AbortController();
    setOffRec(ac);
    setErr('');
    try {
      const ok = await recordOfflineNote(setLevel, ac.signal);
      if (!ok) setErr('Awaaz saaf nahi aayi, dobara boliye.');
    } catch (e: any) { setErr(e.message || 'Mic error'); }
    setOffRec(null);
    setLevel(0);
  };
  const toggle = () => (offline && status !== 'live' ? recordOffline() : status === 'live' ? live.stop() : status !== 'connecting' && start());

  const send = (t: string) => {
    if (!t.trim()) return;
    if (status !== 'live') { setErr('Pehle mic dabaiye (session start karein).'); return; }
    live.sendText(t.trim());
    setText('');
  };

  const onPhoto = async (f?: File) => {
    if (!f) return;
    if (status !== 'live') { setErr('Pehle mic dabaiye (session start karein).'); return; }
    setErr('');
    setPhotoBusy(true);
    const t0 = performance.now();
    try {
      const image = await shrinkImage(f);
      const r = await fetch('/api/gemini', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ task: 'vision', image, mimeType: 'image/jpeg' }) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error);
      const ms = performance.now() - t0;
      metric('tool', ms, 'vision');
      const items = (j.items || []).map((i: any) => `${i.qty_peti ?? '?'} peti ${i.product}`).join(', ');
      log('tool', `Gemini Vision: read ${j.kind} photo`, { ok: true, ms: Math.round(ms), detail: `${j.model} → ${j.shop || 'shop?'}: ${items || 'no items'}${j.payment_amount ? ` · ₹${j.payment_amount} ${j.payment_mode || ''}` : ''}${j.unclear ? ` · unclear: ${j.unclear}` : ''}` });
      live.sendText(`[EVENT] The rep photographed a ${j.kind} page instead of speaking. Read from the photo: shop "${j.shop || 'not written — use the current shop / ask'}"; items: ${items || 'none'}; payment: ${j.payment_amount || 0} ${j.payment_mode || ''}; next visit: ${j.next_visit || 'not written'}${j.unclear ? `; unclear: ${j.unclear}` : ''}. Process it like a spoken order and read back.`);
    } catch (e: any) {
      setErr('Photo samajh nahi aayi: ' + (e.message || 'error'));
    }
    setPhotoBusy(false);
    if (fileRef.current) fileRef.current.value = '';
  };

  const orbState = offRec ? 'listening' : status === 'connecting' ? 'connecting' : status !== 'live' ? 'idle' : speaking ? 'speaking' : 'listening';

  return (
    <div className="screen voice">
      {noiseLvl && status === 'live' && (
        <div className={`noise-auto n-${noiseLvl.level}`} role="status">
          <span className="bars" aria-hidden>{[0, 1, 2, 3].map((i) => <i key={i} className={i <= ['quiet', 'normal', 'noisy', 'very-noisy'].indexOf(noiseLvl.level) ? 'on' : ''} />)}</span>
          {t(noiseLvl.level === 'quiet' ? 'noise_quiet' : noiseLvl.level === 'normal' ? 'noise_normal' : noiseLvl.level === 'noisy' ? 'noise_noisy' : 'noise_very')}
        </div>
      )}
      {offline && <div className="offline-chip" role="status">📴 No signal — Munshi saves your words on the phone and syncs later</div>}
      {pendingNotes > 0 && (
        <div className="queue-chip" role="status">
          📥 {queue.filter((q) => q.status === 'queued' || q.status === 'failed').length} waiting · {queue.filter((q) => q.status === 'syncing').length} syncing · {queue.filter((q) => q.status === 'synced').length} ready for Munshi
        </div>
      )}
      {tips.length > 0 && status !== 'live' && transcript.length === 0 && (
        <div className="tip-card"><b>💡 {atShop!.name} · Munshi tip</b>{tips.slice(0, 2).map((t) => <div key={t.sku}>{t.text}</div>)}</div>
      )}
      {noisy && status === 'live' && <div className="noise-chip" role="status">🔊 Demo: market noise mixed into the mic</div>}
      {focus && <div className="focus-chip">🏪 {focus.name}{focus.status === 'pending' ? ` · ${t('pending')}` : ''} <button className="link" onClick={() => store.set((s) => { s.focusShopId = undefined; })} aria-label="Clear shop">✕</button></div>}
      <div className="chat" ref={scroller} role="log" aria-live="polite" aria-label="Conversation with Munshi">
        {transcript.length === 0 && (
          <div className="empty-chat">
            <div className="empty-title">{t('hero')}</div>
            <p>{t('hint')}</p>
            <blockquote>“{L.ui.sample}”</blockquote>
            <p className="kbd-hint">Shortcut: <kbd>Space</kbd> mic on/off</p>
          </div>
        )}
        {transcript.map((l) =>
          l.who === 'system' ? (
            <div key={l.id} className="sys-pill"><Icon name="bolt" size={12} /> {l.text.length > 110 ? l.text.slice(0, 107) + '…' : l.text}</div>
          ) : (
            <div key={l.id} className={`bubble ${l.who} ${l.final ? '' : 'partial'}`}>
              {l.text || <span className="dots"><i /><i /><i /></span>}
            </div>
          )
        )}
      </div>

      {draft && draft.status !== 'cancelled' && (
        <div className={`draft-card status-${draft.status}`}>
          <div className="draft-head">
            <div>
              <div className="draft-shop">{shopName}</div>
              <div className="draft-meta">
                {draft.id} · v{draft.version} · {STATUS_LABEL[draft.status]}
              </div>
            </div>
            {draft.version > 1 && draft.changes.length > 0 && <span className="corrected">Corrected</span>}
          </div>
          {draft.changes.length > 0 && <div className="draft-changes">{draft.changes.join(' · ')}</div>}
          <DraftLines d={draft} compact />
          {draft.notes.length > 0 && <div className="draft-notes"><Icon name="alert" size={13} /> {draft.notes.join(' · ')}</div>}
          <HaanSteps d={draft} />
        </div>
      )}

      <div className="dock">
        <button id="mic-orb" className={`orb ${orbState}`} onClick={toggle} aria-pressed={status === 'live'} aria-label={status === 'live' ? 'Stop talking to Munshi' : 'Start talking to Munshi'} style={{ ['--lvl' as any]: level }}>
          <span className="orb-ring" />
          <span className="orb-core"><Icon name={status === 'live' || offRec ? 'stop' : 'mic'} size={26} /></span>
        </button>
        <div className="orb-caption" aria-live="polite">
          {offRec && '📴 Recording offline note… tap to stop'}
          {!offRec && orbState === 'idle' && (offline ? 'No signal: tap to save a voice note' : t('tap'))}
          {orbState === 'connecting' && t('connecting')}
          {!offRec && orbState === 'listening' && t('listening')}
          {orbState === 'speaking' && t('speaking')}
        </div>
        {needPass && (
          <form className="pass-row" onSubmit={(e) => { e.preventDefault(); start(); }}>
            <input value={pass} onChange={(e) => setPass(e.target.value)} placeholder="Demo passcode" type="password" />
            <button type="submit">Start</button>
          </form>
        )}
        {err && <div className="err">{err}</div>}
        <form className="type-row" onSubmit={(e) => { e.preventDefault(); send(text); }}>
          <button type="button" className="cam" aria-label={t('photo')} title={t('photo')} disabled={photoBusy} onClick={() => fileRef.current?.click()}>
            {photoBusy ? <span className="spinner" /> : <Icon name="camera" size={17} />}
          </button>
          <input ref={fileRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => onPhoto(e.target.files?.[0])} />
          <input value={text} onChange={(e) => setText(e.target.value)} placeholder={t('type')} aria-label="Type a message to Munshi" />
          <button type="submit" aria-label="Send"><Icon name="send" size={16} /></button>
        </form>
        <div className="quick">
          {L.quick.map((q) => (
            <button key={q} onClick={() => send(q)} title={q}>{q.length > 34 ? q.slice(0, 32) + '…' : q}</button>
          ))}
        </div>
      </div>
    </div>
  );
}
