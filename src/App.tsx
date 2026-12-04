import { useEffect, useState } from 'react';
import { brand } from '../brand.config';
import { useStore, store, log } from './backend/store';
import { LOCATIONS, NETWORKS, type LocationKey, type NetworkKey } from './backend/seed';
import { retryUndelivered } from './backend/api';
import { startSync } from './backend/sync';
import { syncOffline, deliverSynced } from './lib/offline';
import { live } from './lib/live';
import { RepApp, ShopkeeperApp, OwnerApp } from './components/Apps';
import { Login } from './components/Shell';
import { Icon } from './components/ui';

let syncStarted = false;

export default function App() {
  const demo = new URLSearchParams(location.search).has('demo');
  const session = useStore((s) => s.session);
  const settings = useStore((s) => s.settings);
  const status = useStore((s) => s.live.status);

  useEffect(() => { if (!syncStarted) { syncStarted = true; startSync(); } }, []);
  // Confirmations auto-retry when the signal comes back, and every 15 s while something is undelivered.
  useEffect(() => {
    retryUndelivered();
    if (settings.network === 'offline') {
      if (store.get().live.status === 'live') { live.stop(); log('error', 'Signal lost — switched to offline mode', { ok: false, detail: 'New entries are saved on the phone and synced when the signal returns.' }); }
    } else syncOffline();
  }, [settings.network]);
  useEffect(() => { const t = setInterval(retryUndelivered, 15000); return () => clearInterval(t); }, []);
  useEffect(() => { if (status === 'live') { const t = setTimeout(deliverSynced, 4000); return () => clearTimeout(t); } }, [status]);
  // Accessibility: Space toggles the mic (when not typing); big-text mode.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (e.code !== 'Space' || ['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON', 'A'].includes(t.tagName)) return;
      const orb = document.getElementById('mic-orb');
      if (!orb) return;
      e.preventDefault();
      orb.click();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  // Text size slider: scales the whole app.
  useEffect(() => { document.documentElement.style.setProperty("--ts", String(settings.textScale)); }, [settings.textScale]);
  useEffect(() => { document.documentElement.lang = settings.lang === 'english' ? 'en-IN' : 'hi-IN'; }, [settings.lang]);

  if (demo) return <DemoStage />;
  if (!session) return <div className="m-wrap"><Login /></div>;
  return (
    <div className={`m-wrap role-${session.role}`}>
      {session.role === 'rep' && <RepApp />}
      {session.role === 'shop' && <ShopkeeperApp shopId={session.shopId} />}
      {session.role === 'owner' && <OwnerApp />}
      {session.role === 'admin' && <OwnerApp admin />}
    </div>
  );
}

/** Demo view for the video: rep phone, shopkeeper phone and owner dashboard side by side. */
function DemoStage() {
  const settings = useStore((s) => s.settings);
  const shops = useStore((s) => s.shops);
  const lastSent = useStore((s) => [...s.drafts].reverse().find((d) => d.wa)?.shopId);
  const [shopPick, setShopPick] = useState<string>('');
  const shopId = shopPick || lastSent || 'SH-101';
  const [mobile, setMobile] = useState<'rep' | 'shop' | 'owner'>('rep');
  // The demo view plays the rep Ramesh on the left phone.
  useEffect(() => { if (store.get().session?.role !== 'rep') store.set((s) => { s.session = { role: 'rep', userId: 'U-R1', name: 'Ramesh' }; }); }, []);
  const status = useStore((s) => s.live.status);
  return (
    <div className="app demo">
      <header className="topbar">
        <div className="brand">
          <img src={brand.logo} alt="" />
          <div>
            <div className="brand-name">{brand.name} <span className="native">{brand.nameNative}</span></div>
            <div className="brand-tag">{brand.tagline}</div>
          </div>
        </div>
        <div className="top-controls">
          <label title="Where the rep is (GPS)"><Icon name="pin" size={14} />
            <select aria-label="Rep location" value={settings.location} onChange={(e) => store.set((s) => { s.settings.location = e.target.value as LocationKey; })}>
              {Object.entries(LOCATIONS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
            </select>
          </label>
          <label title="Network"><Icon name="phone" size={14} />
            <select aria-label="Network" value={settings.network} onChange={(e) => store.set((s) => { s.settings.network = e.target.value as NetworkKey; })}>
              {Object.entries(NETWORKS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
            </select>
          </label>
          <button className={`ghost ${settings.counterNoise ? 'on' : ''}`} aria-pressed={settings.counterNoise} onClick={() => store.set((s) => { s.settings.counterNoise = !s.settings.counterNoise; })} title="Simulate a noisy market (for testing the auto noise detection)">🔊 Simulate market</button>
          <button className="ghost" onClick={() => { if (status === 'live') live.stop(); store.reset(true); }}><Icon name="reset" size={14} /> Reset</button>
          <a className="ghost" href="./">Exit demo</a>
          <span className="team">Team <b>{brand.team}</b></span>
        </div>
      </header>
      <nav className="mobile-tabs">
        {(['rep', 'shop', 'owner'] as const).map((v) => <button key={v} className={mobile === v ? 'on' : ''} onClick={() => setMobile(v)}>{v === 'rep' ? 'Rep' : v === 'shop' ? 'Shopkeeper' : 'Owner'}</button>)}
      </nav>
      <main className={`stage show-${mobile === 'owner' ? 'console' : mobile}`}>
        <section className="col col-rep">
          <div className="col-label"><span>1</span> Rep's phone</div>
          <div className="phone"><div className="phone-notch" /><RepApp /></div>
        </section>
        <section className="col col-shop">
          <div className="col-label"><span>2</span> Shopkeeper's phone
            <select className="mini-sel" value={shopId} onChange={(e) => setShopPick(e.target.value)} aria-label="Which shopkeeper">
              {shops.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </div>
          <div className="phone"><div className="phone-notch" /><ShopkeeperApp shopId={shopId} /></div>
        </section>
        <section className="col col-console">
          <div className="col-label"><span>3</span> Owner / admin view</div>
          <div className="owner-pane"><OwnerApp admin /></div>
        </section>
      </main>
    </div>
  );
}
