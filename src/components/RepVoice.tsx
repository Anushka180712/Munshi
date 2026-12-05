import { useEffect, useRef, useState } from 'react';
import { brand } from '../../brand.config';
import { useStore, store } from '../backend/store';
import { live } from '../lib/live';
import { Icon } from './ui';
import { OrderList } from './OrderList';
import { LiveMic } from './LiveMic';

import { LANGS } from '../i18n';
import { useT } from '../strings';
import { log, metric } from '../backend/store';
import { bytesToBase64 } from '../lib/audio';
import { recordOfflineNote } from '../lib/offline';
import { reorderSuggestions, findShop, lookupProducts } from '../backend/api';
import { addToList } from '../backend/orderList';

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
  const idled = useStore((s) => s.live.idled);
  const sentOff = useStore((s) => s.live.sent);
  const transcript = useStore((s) => s.transcript);
  const langKey = useStore((s) => s.settings.lang);
  const noisy = useStore((s) => s.settings.counterNoise);
  const L = LANGS[langKey] ?? LANGS.english;
  const [photoBusy, setPhotoBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const offline = useStore((s) => s.settings.network === 'offline');
  const queue = useStore((s) => s.offlineQueue);
  const orders = useStore((s) => s.orders.length);
  const [offRec, setOffRec] = useState<AbortController | null>(null);
  const atShop = focus;
  const tips = atShop ? reorderSuggestions(atShop.id) : [];
  void orders;
  const pendingNotes = queue.filter((q) => q.status !== 'sent').length;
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
      if (live.cancelled) return; // the rep tapped again to stop while connecting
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
  // One tap: connect and listen. Tap again (even while connecting): stop.
  const toggle = () => (offline && status !== 'live' ? recordOffline() : status === 'live' || status === 'connecting' ? live.stop() : start());

  // Typing works without tapping the mic first: it connects Munshi, then sends.
  const send = async (t: string) => {
    if (!t.trim()) return;
    setText('');
    if (store.get().live.status !== 'live') {
      await start();
      for (let i = 0; i < 40 && store.get().live.status === 'connecting'; i++) await new Promise((r) => setTimeout(r, 250));
      if (store.get().live.status !== 'live') return;
    }
    live.sendText(t.trim());
  };

  // Diary / bill photo → the same tick list as speaking (works with or without the mic on).
  const onPhoto = async (f?: File) => {
    if (!f) return;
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
      log('tool', `Gemini Vision: read ${j.kind} photo`, { ok: true, ms: Math.round(ms), detail: `${j.model} → ${j.shop || 'shop?'}: ${(j.items || []).map((i: any) => `${i.qty_peti ?? '?'} ${i.product}`).join(', ') || 'no items'}` });
      let shopId = store.get().focusShopId;
      if (!shopId && j.shop) { const fs: any = findShop(j.shop); if (fs.found && fs.linked !== false) shopId = fs.shop_id; }
      if (!shopId) { setErr(t('pick_shop')); return; }
      store.set((x) => { x.focusShopId = shopId; });
      const found = lookupProducts((j.items || []).map((i: any) => String(i.product)), shopId);
      const added: string[] = [], missed: string[] = [];
      found.forEach((x: any, k: number) => {
        const qty = Math.max(1, Math.round(Number(j.items[k].qty_peti) || 1));
        if (x.found) { addToList(shopId!, x.sku, qty); added.push(`${qty} ${x.name}`); } else missed.push(j.items[k].product);
      });
      if (missed.length) setErr(`? ${missed.join(', ')}`);
      live.appEvent(`The rep photographed a ${j.kind} page; these items were added to the list: ${added.join(', ') || 'none'}${missed.length ? `; not matched: ${missed.join(', ')}` : ''}. Tell the rep in one short line.`);
    } catch (e: any) {
      setErr('Photo samajh nahi aayi: ' + (e.message || 'error'));
    } finally {
      setPhotoBusy(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  void speaking; void idled; void sentOff; void level;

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
      <div className="chat" ref={scroller} role="log" aria-live="polite" aria-label="Conversation with Munshi">
        {transcript.length > 0 && (
          <button type="button" className="chat-clear" title="Clear chat" aria-label="Clear chat" onClick={() => { if (confirm('Clear the whole chat? Orders and khata stay as they are.')) store.set((x) => { x.transcript = []; }); }}>
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v6M14 11v6" /></svg> Clear chat
          </button>
        )}
        {transcript.length === 0 && (
          <div className="empty-chat">
            <div className="empty-title">{t('hero')}</div>
            <p className="muted small">“{L.ui.sample}”</p>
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

      <OrderList />

      {((offline || offRec) && status !== 'live') || needPass || err ? (
        <div className="voice-notes">
          {(offline || offRec) && status !== 'live' && (
            <button className="btn-a offline-rec" onClick={toggle}>{offRec ? '■ Recording offline note… tap to stop' : '📴 No signal: tap to save a voice note'}</button>
          )}
          {needPass && (
            <form className="pass-row" onSubmit={(e) => { e.preventDefault(); start(); }}>
              <input value={pass} onChange={(e) => setPass(e.target.value)} placeholder="Demo passcode" type="password" />
              <button type="submit">Start</button>
            </form>
          )}
          {err && <div className="err">{err}</div>}
        </div>
      ) : null}
      <LiveMic>
        <form className="type-row" onSubmit={(e) => { e.preventDefault(); send(text); }}>
          <button type="button" className="cam" aria-label={t('photo')} title={t('photo')} disabled={photoBusy} onClick={() => fileRef.current?.click()}>
            {photoBusy ? <span className="spinner" /> : <Icon name="camera" size={17} />}
          </button>
          <input ref={fileRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => onPhoto(e.target.files?.[0])} />
          <input value={text} onChange={(e) => setText(e.target.value)} placeholder={t('type')} aria-label="Type a message to Munshi" />
          {text.trim() && <button type="submit" aria-label="Send"><Icon name="send" size={16} /></button>}
        </form>
      </LiveMic>
    </div>
  );
}
