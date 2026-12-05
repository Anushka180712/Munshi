import { useEffect, useState } from 'react';
import { brand } from '../brand.config';
import { useStore, store, log } from './backend/store';
import { LOCATIONS, NETWORKS, type LocationKey, type NetworkKey } from './backend/seed';
import { retryUndelivered } from './backend/api';
import { startSync } from './backend/sync';
import { syncOffline, deliverSynced } from './lib/offline';
import { live } from './lib/live';
import { ShopkeeperApp, OwnerApp } from './components/Apps';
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
  useEffect(() => { document.documentElement.style.setProperty("--ts", "1"); }, [settings.textScale]);
  useEffect(() => { document.documentElement.lang = settings.lang === 'english' ? 'en-IN' : 'hi-IN'; }, [settings.lang]);

  if (demo) return <DemoStage />;
  if (!session) return <div className="m-wrap"><Login /></div>;
  return (
    <div className={`m-wrap role-${session.role}`}>
      {session.role === 'rep' && <OldRep />}
      {session.role === 'shop' && <ShopkeeperApp shopId={session.shopId} />}
      {session.role === 'owner' && <OwnerApp />}
      {session.role === 'admin' && <OwnerApp admin />}
    </div>
  );
}

/** Sales-rep accounts are no longer used: send them back to the login page. */
function OldRep() {
  useEffect(() => { store.set((s) => { s.session = undefined; }); }, []);
  return null;
}

/** Demo screen: the real app three times, one phone per role. Each frame keeps its own login; data is shared,
 *  so anything changed in the app shows up here too. */
function DemoStage() {
  // Quick switch on each phone: which business / which shop is logged in.
  const choices: Record<string, { user: string; name: string }[]> = {
    owner: [{ user: 'U-B2', name: 'Mehta ji' }, { user: 'U-B1', name: 'Agarwal ji' }],
    shop: [{ user: 'U-SH-D1', name: 'Apna Stores' }, { user: 'U-SH-D2', name: 'Sharma Kirana' }, { user: 'U-SH-D3', name: 'Jain Traders' }],
  };
  const [who, setWho] = useState<Record<string, string>>({ owner: 'U-B2', shop: 'U-SH-D1' });
  const phones = [
    { as: 'owner', label: 'Business', sub: 'Kharidaar', user: who.owner },
    { as: 'shop', label: 'Shop', sub: 'Dukaandaar', user: who.shop },
  ];
  return (
    <div className="demo3">
      <header className="demo3-head">
        <img src={brand.logo} alt="" />
        <div><b>{brand.name}</b> <span className="muted">· {brand.tagline}</span></div>
        <span className="demo3-team">Team <b>{brand.team}</b> · <a href="./">Open full app</a></span>
      </header>
      <main className="demo3-stage">
        {phones.map((p, i) => (
          <section key={p.as} className="demo3-col">
            <div className="demo3-label"><span>{i + 1}</span> {p.label} <small>{p.sub}</small>
              <select className="demo3-switch" value={p.user} onChange={(e) => setWho((w) => ({ ...w, [p.as]: e.target.value }))} aria-label={`Switch ${p.label}`}>
                {choices[p.as].map((c) => <option key={c.user} value={c.user}>{c.name}</option>)}
              </select>
            </div>
            <div className="demo3-phone"><iframe key={p.user} title={p.label} src={`./?as=${p.as}&user=${p.user}`} allow="microphone; geolocation; clipboard-write" /></div>
          </section>
        ))}
      </main>
    </div>
  );
}
