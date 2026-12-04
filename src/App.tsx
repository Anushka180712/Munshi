import { useEffect, useState } from 'react';
import { LANGS, type LangKey } from './i18n';
import { retryUndelivered } from './backend/api';
import { syncOffline, deliverSynced } from './lib/offline';
import { log } from './backend/store';
import { brand } from '../brand.config';
import { useStore, store } from './backend/store';
import { LOCATIONS, NETWORKS, type LocationKey, type NetworkKey } from './backend/seed';
import { live } from './lib/live';
import { RepPhone } from './components/RepPhone';
import { ShopPhone } from './components/ShopPhone';
import { Console } from './components/Console';
import { Icon } from './components/ui';

type View = 'rep' | 'shop' | 'console';

export default function App() {
  const params = new URLSearchParams(location.search);
  const only = params.get('view') as View | null;
  const [mobileView, setMobileView] = useState<View>('rep');
  const settings = useStore((s) => s.settings);
  const status = useStore((s) => s.live.status);
  const model = useStore((s) => s.live.model);

  // WhatsApp auto-retry: when the signal comes back, and every 15 s while something is undelivered.
  useEffect(() => {
    retryUndelivered();
    if (settings.network === 'offline') {
      if (store.get().live.status === 'live') { live.stop(); log('error', 'Signal lost — switched to offline mode', { ok: false, detail: 'New entries are saved on the phone and synced when the signal returns.' }); }
    } else syncOffline();
  }, [settings.network]);
  useEffect(() => { if (status === 'live') { const t = setTimeout(deliverSynced, 4000); return () => clearTimeout(t); } }, [status]);
  useEffect(() => { const t = setInterval(retryUndelivered, 15000); return () => clearInterval(t); }, []);
  // Accessibility: Space toggles the mic (when not typing), big-text mode, reduced motion respected in CSS.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (e.code !== 'Space' || ['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON'].includes(t.tagName)) return;
      e.preventDefault();
      document.getElementById('mic-orb')?.click();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  useEffect(() => { document.documentElement.classList.toggle('big', settings.bigText); }, [settings.bigText]);

  if (only === 'shop') return <div className="solo"><ShopPhone /></div>;

  const reset = () => {
    if (status === 'live') live.stop();
    store.reset(true);
  };

  return (
    <div className="app">
      <a className="skip" href="#main">Skip to app</a>
      <header className="topbar">
        <div className="brand">
          <img src={brand.logo} alt="" />
          <div>
            <div className="brand-name">
              {brand.name} <span className="native">{brand.nameNative}</span>
            </div>
            <div className="brand-tag">{brand.tagline}</div>
          </div>
        </div>
        <div className="top-mid">
          <span className="ps">PS 02 · Voice-Driven Agentic Workflow</span>
          <span className={`model-chip ${status}`}>
            <i /> Gemini Live {model ? `· ${model}` : ''}
          </span>
        </div>
        <div className="top-controls">
          <label title="Where the rep is standing (GPS)">
            <Icon name="pin" size={14} />
            <select aria-label="Rep location" value={settings.location} onChange={(e) => store.set((s) => { s.settings.location = e.target.value as LocationKey; })}>
              {Object.entries(LOCATIONS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
            </select>
          </label>
          <label title="WhatsApp network at the counter">
            <Icon name="phone" size={14} />
            <select aria-label="WhatsApp network" value={settings.network} onChange={(e) => store.set((s) => { s.settings.network = e.target.value as NetworkKey; })}>
              {Object.entries(NETWORKS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
            </select>
          </label>
          <label title="Munshi's language">
            <span aria-hidden>🗣</span>
            <select aria-label="Language" value={settings.lang} onChange={(e) => { store.set((s) => { s.settings.lang = e.target.value as LangKey; }); if (status === 'live') { live.stop(); } }}>
              {Object.entries(LANGS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
            </select>
          </label>
          <button className={`ghost ${settings.counterNoise ? 'on' : ''}`} aria-pressed={settings.counterNoise} onClick={() => store.set((s) => { s.settings.counterNoise = !s.settings.counterNoise; })} title="Mix real market noise (traffic, crowd, clanks) into the live mic">
            🔊 Noisy counter
          </button>
          <button className={`ghost ${settings.bigText ? 'on' : ''}`} aria-pressed={settings.bigText} onClick={() => store.set((s) => { s.settings.bigText = !s.settings.bigText; })} title="Bigger text and buttons">
            A+
          </button>
          <button className="ghost" onClick={reset} title="Clear entries and start the demo again (keeps voice samples)">
            <Icon name="reset" size={14} /> Reset
          </button>
          <span className="team">Team <b>{brand.team}</b></span>
        </div>
      </header>

      <nav className="mobile-tabs">
        {(['rep', 'shop', 'console'] as View[]).map((v) => (
          <button key={v} className={mobileView === v ? 'on' : ''} onClick={() => setMobileView(v)}>
            {v === 'rep' ? `${brand.repName} (rep)` : v === 'shop' ? 'Shopkeeper' : 'Agent console'}
          </button>
        ))}
      </nav>

      <main id="main" className={`stage show-${mobileView}`}>
        <section className="col col-rep">
          <div className="col-label"><span>1</span> Field rep · {brand.name} app</div>
          <RepPhone />
        </section>
        <section className="col col-shop">
          <div className="col-label">
            <span>2</span> Shopkeeper's own WhatsApp
            <a className="pop" href="?view=shop" target="_blank" rel="noreferrer" title="Open on a second screen / phone"><Icon name="external" size={13} /></a>
          </div>
          <ShopPhone />
        </section>
        <section className="col col-console">
          <div className="col-label"><span>3</span> Owner dashboard · agent console</div>
          <Console />
        </section>
      </main>
      <footer className="foot">
        Built for Hack2skill · Build with Google Gemini · by team {brand.team} · Prototype — WhatsApp & books are simulated; voice, reasoning and summaries are live Gemini.
      </footer>
    </div>
  );
}
