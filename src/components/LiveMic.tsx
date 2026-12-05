// One mic for the whole app: a floating button on every screen. Tap once, talk; switching tabs does not stop it.
import { useEffect, useRef, useState } from 'react';
import { useStore, store } from '../backend/store';
import { live } from '../lib/live';
import { Icon } from './ui';

export function LiveMic({ shopId, children }: { shopId?: string; children?: React.ReactNode }) {
  const st = useStore((s) => s.live);
  const last = useStore((s) => [...s.transcript].reverse().find((x) => x.who === 'munshi' && x.text)?.text || '');
  const [err, setErr] = useState('');
  const on = st.status === 'live' || st.status === 'connecting';

  const toggle = async () => {
    setErr('');
    if (on) { live.stop(); return; }
    try { await live.start(sessionStorage.getItem('munshi-pass') || undefined); }
    catch (e: any) {
      if (live.cancelled) return;
      setErr(e.code === 'passcode' ? 'Passcode chahiye (Munshi tab)' : e.name === 'NotAllowedError' || e.message?.includes('Permission') ? 'Mic permission chahiye' : e.message || 'Connect nahi hua');
      live.stop();
    }
  };

  // Shopkeeper: tell Munshi when a new order, payment or link request arrives while the mic is on.
  const waiting = useStore((s) => (shopId ? [
    ...s.drafts.filter((d) => d.shopId === shopId && d.status === 'awaiting_shopkeeper').map((d) => d.id),
    ...s.payments.filter((p) => p.shopId === shopId && p.status === 'claimed').map((p) => p.id),
    ...s.links.filter((l) => l.shopId === shopId && l.status === 'pending' && l.requestedBy === 'rep').map((l) => l.id),
  ].join(',') : ''));
  const seen = useRef<Set<string>>(new Set());
  useEffect(() => {
    const ids = waiting ? waiting.split(',') : [];
    const fresh = ids.filter((id) => !seen.current.has(id));
    ids.forEach((id) => seen.current.add(id));
    if (fresh.length && st.status === 'live' && shopId) live.appEvent('Something new is waiting (order, payment or link request). Call list_waiting and tell the shopkeeper in one short line.');
  }, [waiting]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className={`live-mic ${st.status} docked`}>
      {children ? <div className="live-mic-slot">{err && <b className="live-mic-err">{err}</b>}{children}</div> : (
        <div className="live-mic-cap" aria-live="polite">
          {err ? <b>{err}</b> : !on ? <span className="muted">Tap the mic and speak · Munshi works on every tab</span> : st.status === 'connecting' ? 'Jod raha hoon…' : st.speaking ? last.slice(-120) : st.listening === false ? '…' : last ? last.slice(-120) : 'Boliye, main sun raha hoon'}
        </div>
      )}
      <button className="live-mic-btn" onClick={toggle} aria-pressed={on} aria-label={on ? 'Stop Munshi' : 'Talk to Munshi'}>
        {st.status === 'connecting' ? '…' : <Icon name={on ? 'x' : 'mic'} size={22} />}
      </button>
    </div>
  );
}

/** Switch tab when Munshi was asked to open a screen. */
export function useNavTab<T extends string>(map: Record<string, T>, set: (t: T) => void) {
  const nav = useStore((s) => s.navTab);
  useEffect(() => {
    if (!nav) return;
    if (map[nav]) set(map[nav]);
    store.set((s) => { s.navTab = undefined; });
  }, [nav]); // eslint-disable-line react-hooks/exhaustive-deps
}
