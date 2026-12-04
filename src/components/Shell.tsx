// Mobile app shell: header, bottom navigation, login, and the "Me" screen.
import { useState, type ReactNode } from 'react';
import { brand } from '../../brand.config';
import { useStore, store, type Session } from '../backend/store';
import { addShop } from '../backend/api';
import { LANGS, type LangKey } from '../i18n';
import { useT, type StrKey } from '../strings';
import { live } from '../lib/live';
import { Icon } from './ui';

export function Header({ title }: { title?: string }) {
  const t = useT();
  const lang = useStore((s) => s.settings.lang);
  const sync = useStore((s) => s.syncStatus);
  const live_ = useStore((s) => s.live.status);
  return (
    <header className="m-head">
      <img src={brand.logo} alt="" />
      <div className="m-title">
        <strong>{brand.name} <span className="native">{brand.nameNative}</span></strong>
        <span>{title}</span>
      </div>
      <span className={`sync-dot ${sync}`} title={sync === 'live' ? t('sync_live') : t('sync_local')} aria-label={sync === 'live' ? t('sync_live') : t('sync_local')} />
      {live_ === 'live' && <span className="live-pill live"><i /> LIVE</span>}
      <select className="lang-sel" aria-label={t('language')} value={lang} onChange={(e) => store.set((s) => { s.settings.lang = e.target.value as LangKey; s.settings.autoLang = false; })}>
        {Object.entries(LANGS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
      </select>
    </header>
  );
}

export function BottomNav<T extends string>({ tabs, cur, set }: { tabs: { id: T; label: StrKey; icon: string; badge?: number }[]; cur: T; set: (t: T) => void }) {
  const t = useT();
  return (
    <nav className="m-nav" aria-label="Main">
      {tabs.map((x) => (
        <button key={x.id} className={cur === x.id ? 'on' : ''} aria-current={cur === x.id ? 'page' : undefined} onClick={() => set(x.id)}>
          <Icon name={x.icon} size={21} />
          <span>{t(x.label)}</span>
          {!!x.badge && <i className="nav-badge">{x.badge}</i>}
        </button>
      ))}
    </nav>
  );
}

export function AppFrame({ children }: { children: ReactNode }) {
  return <div className="m-app">{children}</div>;
}

export function MeScreen({ extra }: { extra?: ReactNode }) {
  const t = useT();
  const s = useStore((x) => x);
  const who = s.session;
  return (
    <div className="screen pad">
      <div className="card me-card">
        <div className="me-av">{who?.name?.[0] || '?'}</div>
        <div><b>{who?.name}</b><span>{who ? t(who.role === 'shop' ? 'shopkeeper' : who.role) : ''}</span></div>
      </div>
      <div className="card settings">
        <label>{t('language')}
          <select value={s.settings.lang} onChange={(e) => store.set((x) => { x.settings.lang = e.target.value as LangKey; })}>
            {Object.entries(LANGS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
          </select>
        </label>
        <label className="sw"><input type="checkbox" checked={s.settings.autoLang} onChange={(e) => store.set((x) => { x.settings.autoLang = e.target.checked; })} /> {t('auto_lang')}</label>
        <label className="sw"><input type="checkbox" checked={s.settings.bigText} onChange={(e) => store.set((x) => { x.settings.bigText = e.target.checked; })} /> {t('big_text')} (A+)</label>
      </div>
      {extra}
      <button className="btn-a" onClick={() => { if (s.live.status === 'live') live.stop(); store.set((x) => { x.session = undefined; x.focusShopId = undefined; x.transcript = []; }); }}>
        {t('logout')}
      </button>
      <p className="muted small center">Team {brand.team} · {brand.company}</p>
    </div>
  );
}

export function Login() {
  const t = useT();
  const [role, setRole] = useState<'rep' | 'shop' | 'owner' | null>(null);
  const [user, setUser] = useState('');
  const [phone, setPhone] = useState('');
  const [otpSent, setOtpSent] = useState<string | null>(null);
  const [otp, setOtp] = useState('');
  const [reg, setReg] = useState(false);
  const [shopName, setShopName] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [area, setArea] = useState('');
  const [err, setErr] = useState('');
  const lang = useStore((s) => s.settings.lang);

  const go = (s: Session) => store.set((x) => { x.session = s; });
  const digits = phone.replace(/\D/g, '').slice(-10);

  const sendOtp = () => {
    if (digits.length !== 10) { setErr(t('phone_hint')); return; }
    setErr('');
    setOtpSent(String(1000 + Math.floor(Math.random() * 9000)));
  };
  const verify = () => {
    if (otp !== otpSent) { setErr('OTP ✗'); return; }
    const sh = store.get().shops.find((x) => x.phone === digits);
    if (sh) go({ role: 'shop', shopId: sh.id, name: sh.owner });
    else setReg(true);
  };
  const register = () => {
    if (!shopName.trim()) return;
    const r = addShop({ name: shopName, owner: ownerName, area, phone: digits, source: 'self' });
    go({ role: 'shop', shopId: r.shop.id, name: r.shop.owner });
  };

  return (
    <div className="login">
      <div className="login-top">
        <select className="lang-sel" aria-label={t('language')} value={lang} onChange={(e) => store.set((s) => { s.settings.lang = e.target.value as LangKey; })}>
          {Object.entries(LANGS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
        </select>
      </div>
      <img src={brand.logo} alt="" className="login-logo" />
      <h1>{brand.name} <span className="native">{brand.nameNative}</span></h1>
      <p className="tag">{t('hero')}</p>

      {!role && (
        <>
          <h2>{t('login_title')}</h2>
          <div className="roles">
            <button onClick={() => { setRole('rep'); setUser('ramesh'); }}><span>🛵</span><b>{t('rep')}</b></button>
            <button onClick={() => setRole('shop')}><span>🏪</span><b>{t('shopkeeper')}</b></button>
            <button onClick={() => { setRole('owner'); setUser('owner'); }}><span>👤</span><b>{t('owner')}</b></button>
          </div>
          <p className="muted small">{t('login_sub')}</p>
        </>
      )}

      {(role === 'rep' || role === 'owner') && (
        <form className="form" onSubmit={(e) => { e.preventDefault(); if (!user.trim()) return; const name = user.trim()[0].toUpperCase() + user.trim().slice(1); go(role === 'rep' ? { role: 'rep', userId: user.trim().toLowerCase(), name: role === 'rep' && user === 'ramesh' ? brand.repName : name } : { role: 'owner', userId: user.trim().toLowerCase(), name: brand.ownerName }); }}>
          <label>{t('username')}<input autoFocus value={user} onChange={(e) => setUser(e.target.value)} autoCapitalize="none" /></label>
          <button className="btn-a ok big">{t('continue')}</button>
          <button type="button" className="link" onClick={() => setRole(null)}>← </button>
        </form>
      )}

      {role === 'shop' && !reg && (
        <form className="form" onSubmit={(e) => { e.preventDefault(); otpSent ? verify() : sendOtp(); }}>
          <label>{t('phone')}<input autoFocus inputMode="tel" placeholder="98230 41231" value={phone} onChange={(e) => { setPhone(e.target.value); setOtpSent(null); }} /></label>
          {otpSent && (
            <>
              <label>{t('otp')}<input inputMode="numeric" maxLength={4} value={otp} onChange={(e) => setOtp(e.target.value)} autoFocus /></label>
              <div className="note">{t('demo_otp')}: <b>{otpSent}</b> <span className="muted">(SMS in production)</span></div>
            </>
          )}
          <button className="btn-a ok big">{otpSent ? t('verify') : t('send_otp')}</button>
          <p className="muted small">Demo shops: 98230 41231 (Sharma) · 99220 73453 (Gupta)</p>
          <button type="button" className="link" onClick={() => setRole(null)}>← </button>
        </form>
      )}
      {role === 'shop' && reg && (
        <form className="form" onSubmit={(e) => { e.preventDefault(); register(); }}>
          <p><b>{t('new_shop_q')}</b></p>
          <label>{t('shop_name')}<input autoFocus value={shopName} onChange={(e) => setShopName(e.target.value)} /></label>
          <label>{t('owner_name')}<input value={ownerName} onChange={(e) => setOwnerName(e.target.value)} /></label>
          <label>{t('area')}<input value={area} onChange={(e) => setArea(e.target.value)} /></label>
          <button className="btn-a ok big">{t('register')}</button>
        </form>
      )}
      {err && <div className="err">{err}</div>}
      <a className="demo-link" href="?demo">▶ Demo view (rep + shopkeeper + owner side by side)</a>
    </div>
  );
}
