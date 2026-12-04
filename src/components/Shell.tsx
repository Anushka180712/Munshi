// Mobile app shell: header, bottom navigation, the first page (language, text size, login / sign up) and "Me".
import { useEffect, useState, type ReactNode } from 'react';
import { brand } from '../../brand.config';
import { useStore, store, type Session } from '../backend/store';
import { createShop, normPhone, updateProfile } from '../backend/api';
import type { User } from '../backend/seed';
import { LANGS, type LangKey } from '../i18n';
import { useT, type StrKey } from '../strings';
import { live } from '../lib/live';
import { Icon } from './ui';
import { AreaInput } from './MapView';

export function Header({ title }: { title?: string }) {
  const t = useT();
  const sync = useStore((s) => s.syncStatus);
  const live_ = useStore((s) => s.live.status);
  const who = useStore((s) => s.session?.name);
  return (
    <header className="m-head">
      <img src={brand.logo} alt="" />
      <div className="m-title">
        <strong>{brand.name} <span className="native">{brand.nameNative}</span></strong>
        <span>{who ? `${who} · ` : ''}{title}</span>
      </div>
      <span className={`sync-dot ${sync}`} title={sync === 'live' ? t('sync_live') : t('sync_local')} aria-label={sync === 'live' ? t('sync_live') : t('sync_local')} />
      {live_ === 'live' && <span className="live-pill live"><i /> LIVE</span>}
      {who && <button className="head-logout" onClick={() => { if (confirm(t('logout') + '?')) logout(); }} aria-label={t('logout')} title={t('logout')}>⎋ <span>{t('logout')}</span></button>}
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

export function LangPicker() {
  const lang = useStore((s) => s.settings.lang);
  return (
    <div className="lang-grid" role="radiogroup">
      {(Object.keys(LANGS) as LangKey[]).map((k) => (
        <button key={k} role="radio" aria-checked={lang === k} className={lang === k ? 'on' : ''} onClick={() => store.set((s) => { s.settings.lang = k; s.settings.langChosen = true; })}>
          {LANGS[k].label}
        </button>
      ))}
    </div>
  );
}

export function TextSize() {
  const t = useT();
  const v = useStore((s) => s.settings.textScale);
  return (
    <label className="text-size">
      <span className="a-small">A</span>
      <input type="range" min={0.9} max={1.6} step={0.05} value={v} aria-label={t('text_size')} onChange={(e) => store.set((s) => { s.settings.textScale = +e.target.value; })} />
      <span className="a-big">A</span>
    </label>
  );
}

export function logout() {
  if (store.get().live.status === 'live') live.stop();
  store.set((x) => { x.session = undefined; x.focusShopId = undefined; x.activeDraftId = undefined; x.transcript = []; });
}

export function MeScreen({ extra }: { extra?: ReactNode }) {
  const t = useT();
  const s = useStore((x) => x);
  const who = s.session;
  const u = s.users.find((x) => x.id === who?.userId);
  return (
    <div className="screen pad">
      {u ? <Profile u={u} /> : (
        <div className="card me-card">
          <div className="me-av">{who?.name?.[0] || '?'}</div>
          <div><b>{who?.name}</b><span>{who ? t(who.role === 'shop' ? 'shopkeeper' : who.role) : ''}</span></div>
        </div>
      )}
      <div className="card settings">
        <b>{t('language')}</b>
        <LangPicker />
        <b>{t('text_size')}</b>
        <TextSize />
      </div>
      {extra}
      <button className="btn-a" onClick={logout}>{t('logout')}</button>
      <p className="muted small center">{brand.name} · Team {brand.team}</p>
    </div>
  );
}

/** Your own name and number: set them to whatever you like. */
function Profile({ u }: { u: User }) {
  const t = useT();
  const [edit, setEdit] = useState(false);
  const [f, setF] = useState({ name: u.name, id: u.phone || u.email || '', company: u.company || '', upi: u.upiId || '' });
  const [msg, setMsg] = useState('');
  const role = t(u.role === 'shop' ? 'shopkeeper' : (u.role as StrKey));
  if (!edit) return (
    <div className="card me-card">
      <div className="me-av">{u.name?.[0] || '?'}</div>
      <div><b>{u.name}</b><span>{role}{u.phone ? ` · ${u.phone}` : u.email ? ` · ${u.email}` : ''}{u.company ? ` · ${u.company}` : ''}{u.upiId ? ` · UPI ${u.upiId}` : ''}</span></div>
      <button className="link" onClick={() => { setF({ name: u.name, id: u.phone || u.email || '', company: u.company || '', upi: u.upiId || '' }); setMsg(''); setEdit(true); }}>✎ {t('edit')}</button>
    </div>
  );
  return (
    <form className="card profile-form" onSubmit={(e) => { e.preventDefault(); const r = updateProfile(u.id, f); if (r.ok) setEdit(false); else setMsg(r.error!); }}>
      <label>{t('your_name')}<input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} autoFocus /></label>
      <label>{t('phone_or_email')}<input value={f.id} onChange={(e) => setF({ ...f, id: e.target.value })} inputMode="email" autoCapitalize="none" /></label>
      {u.role === 'owner' && <label>{t('company')}<input value={f.company} onChange={(e) => setF({ ...f, company: e.target.value })} /></label>}
      {u.role !== 'shop' && <label>{t('upi_id')} <span className="muted small">({t('optional')})</span><input value={f.upi} onChange={(e) => setF({ ...f, upi: e.target.value })} placeholder="name@okaxis" autoCapitalize="none" /></label>}
      <div className="row-btns"><button className="btn-a ok">{t('save')}</button><button type="button" className="btn-a" onClick={() => setEdit(false)}>{t('cancel')}</button></div>
      {msg && <div className="err">{msg}</div>}
    </form>
  );
}

type Role = 'rep' | 'shop' | 'owner';

export function Login() {
  const t = useT();
  const users = useStore((s) => s.users);
  const [role, setRole] = useState<Role | null>(null);
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [id, setId] = useState('');
  const [name, setName] = useState('');
  const [shopName, setShopName] = useState('');
  const [area, setArea] = useState('');
  const [company, setCompany] = useState('');
  const [areaGps, setAreaGps] = useState<{ lat: number; lng: number } | null>(null);
  const [demo, setDemo] = useState(false);
  const [otp, setOtp] = useState('');
  const [sent, setSent] = useState<string | null>(null);
  const [err, setErr] = useState<{ text: string; switchTo?: 'login' | 'signup' } | null>(null);

  // Demo OTP: shown on screen and filled in automatically, so it never blocks anyone.
  useEffect(() => {
    if (!sent) return;
    const tm = setTimeout(() => setOtp(sent), 700);
    return () => clearTimeout(tm);
  }, [sent]);

  const reset = (r: Role | null, m: 'login' | 'signup' = 'login') => { setRole(r); setMode(m); setSent(null); setOtp(''); setErr(null); };
  const isEmail = id.includes('@');
  const key = isEmail ? id.trim().toLowerCase() : normPhone(id);
  const find = () => users.find((u) => u.role === role && (isEmail ? u.email?.toLowerCase() === key : u.phone === key));

  const sendOtp = () => {
    setErr(null);
    if (!isEmail && key.length !== 10) return setErr({ text: role === 'rep' ? t('phone_or_email') : t('phone_hint') });
    const u = find();
    const shopByPhone = role === 'shop' && !isEmail ? store.get().shops.find((s) => s.phone === key) : undefined;
    if (mode === 'login' && !u && !shopByPhone) return setErr({ text: t('no_account'), switchTo: 'signup' });
    if (mode === 'signup' && (u || (role === 'shop' && shopByPhone && users.some((x) => x.shopId === shopByPhone.id)))) return setErr({ text: t('already_exists'), switchTo: 'login' });
    if (mode === 'signup' && !name.trim()) return setErr({ text: t('your_name') });
    if (mode === 'signup' && role === 'shop' && !shopName.trim() && !shopByPhone) return setErr({ text: t('shop_name') });
    setSent(String(1000 + Math.floor(Math.random() * 9000)));
  };

  const finish = () => {
    if (otp !== sent) return setErr({ text: 'OTP ✗' });
    let u = find();
    if (!u) {
      const nu: User = { id: store.nextId('U'), role: role!, name: name.trim(), createdAt: Date.now(), ...(isEmail ? { email: key } : { phone: key }), ...(role === 'owner' && company.trim() ? { company: company.trim() } : {}) };
      if (role === 'shop') {
        const sh = store.get().shops.find((s) => s.phone === key) || createShop({ name: shopName, owner: name, area, phone: key, source: 'self', ...(areaGps ? { gps: { lat: areaGps.lat, lng: areaGps.lng } } : {}) });
        nu.shopId = sh.id;
        if (!nu.name) nu.name = sh.owner;
      }
      store.set((s) => { s.users.push(nu); });
      u = nu;
    }
    const sess: Session = u.role === 'shop' ? { role: 'shop', userId: u.id, shopId: u.shopId!, name: u.name } : { role: u.role as 'rep' | 'owner', userId: u.id, name: u.name };
    store.set((s) => { s.session = sess; });
  };

  return (
    <div className="login">
      <img src={brand.logo} alt="" className="login-logo" />
      <h1>{brand.name} <span className="native">{brand.nameNative}</span></h1>
      <p className="tag">{t('hero')}</p>

      {!role && (
        <>
          <div className="first-box">
            <b>{t('choose_lang')}</b>
            <LangPicker />
            <b>{t('text_size')}</b>
            <TextSize />
          </div>
          <h2>{t('login_title')}</h2>
          <div className="roles">
            <button onClick={() => reset('rep')}><span>🛵</span><b>{t('rep')}</b></button>
            <button onClick={() => reset('shop')}><span>🏪</span><b>{t('shopkeeper')}</b></button>
            <button onClick={() => reset('owner')}><span>👤</span><b>{t('owner')}</b></button>
          </div>
        </>
      )}

      {role && (
        <form className="form" onSubmit={(e) => { e.preventDefault(); sent ? finish() : sendOtp(); }}>
          <div className="role-head">
            <button type="button" className="link" onClick={() => reset(null)} aria-label="Back">←</button>
            <b>{role === 'rep' ? '🛵 ' + t('rep') : role === 'shop' ? '🏪 ' + t('shopkeeper') : '👤 ' + t('owner')}</b>
          </div>
          {(
            <div className="filters">
              <button type="button" className={mode === 'login' ? 'on' : ''} onClick={() => reset(role, 'login')}>{t('login')}</button>
              <button type="button" className={mode === 'signup' ? 'on' : ''} onClick={() => reset(role, 'signup')}>{t('signup')}</button>
            </div>
          )}
          {mode === 'signup' && <label>{t('your_name')}<input value={name} onChange={(e) => setName(e.target.value)} disabled={!!sent} autoComplete="name" /></label>}
          <label>
            {role === 'shop' ? t('phone') : t('phone_or_email')}
            <input autoFocus value={id} onChange={(e) => { setId(e.target.value); setSent(null); setOtp(''); }} disabled={!!sent} inputMode={role === 'shop' ? 'tel' : 'email'} autoCapitalize="none" placeholder={role === 'shop' ? t('ph_mobile') : t('ph_mobile_email')} />
          </label>
          {mode === 'signup' && role === 'owner' && <label>{t('company')} <span className="muted small">({t('optional')})</span><input value={company} onChange={(e) => setCompany(e.target.value)} disabled={!!sent} /></label>}
          {mode === 'signup' && role === 'shop' && (
            <>
              <label>{t('shop_name')}<input value={shopName} onChange={(e) => setShopName(e.target.value)} disabled={!!sent} /></label>
              <label>{t('area')}<AreaInput value={area} onChange={setArea} onPick={(g) => setAreaGps(g)} disabled={!!sent} placeholder={t('area_type')} /></label>
            </>
          )}
          {sent && (
            <>
              <label>{t('otp')}<input inputMode="numeric" maxLength={4} value={otp} onChange={(e) => setOtp(e.target.value)} /></label>
              <div className="note">{t('otp_sent_to')} {isEmail ? key : `+91 ${key}`}: <b>{sent}</b> · <span className="muted">{t('otp_auto')}</span></div>
            </>
          )}
          <button className="btn-a ok big">{sent ? (mode === 'signup' ? t('signup') : t('login')) : t('send_otp')}</button>
          {err && (
            <div className="err">
              {err.text}{' '}
              {err.switchTo && <button type="button" className="link" onClick={() => { setMode(err.switchTo!); setErr(null); setSent(null); }}>{t(err.switchTo)}</button>}
            </div>
          )}
          {mode === 'login' && !sent && (
            <div className="muted small">
              <button type="button" className="link small" onClick={() => setDemo(!demo)}>{demo ? '▾' : '▸'} {t('demo_accounts')}</button>
              {demo && (
                <div className="demo-list">
                  {users.filter((u) => u.role === role && u.phone).slice(0, 4).map((u) => <button type="button" key={u.id} onClick={() => setId(u.phone!)}>{u.name}</button>)}
                </div>
              )}
            </div>
          )}
        </form>
      )}
    </div>
  );
}

/** Admin switch on the first page: one password (kept on the server), sees everything. */
// Hidden for now (Udisha asked to keep the first page clean). Kept for later.
export function AdminSwitch() {
  const t = useT();
  const [on, setOn] = useState(false);
  const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const go = async () => {
    setBusy(true); setErr('');
    try {
      const r = await fetch('/api/admin', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ password: pw }) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error === 'Wrong password' ? t('wrong_pw') : j.error);
      store.set((s) => { s.session = { role: 'admin', userId: 'U-ADMIN', name: 'Admin' }; });
    } catch (e: any) { setErr(e.message || t('wrong_pw')); }
    setBusy(false);
  };
  return (
    <div className="admin-switch">
      <label className="sw"><input type="checkbox" role="switch" checked={on} onChange={(e) => setOn(e.target.checked)} /> {t('admin')}</label>
      {on && (
        <form onSubmit={(e) => { e.preventDefault(); go(); }}>
          <input type="password" autoFocus placeholder={t('admin_pw')} value={pw} onChange={(e) => setPw(e.target.value)} aria-label={t('admin_pw')} />
          <button className="btn-a ok" disabled={busy || !pw}>{busy ? '…' : '→'}</button>
          {err && <span className="err">{err}</span>}
        </form>
      )}
    </div>
  );
}
