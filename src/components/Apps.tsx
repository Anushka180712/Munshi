// The role apps. Each person logs in and sees only their own data; Admin sees everything.
import { useEffect, useState } from 'react';
import { store } from '../backend/store';
import { answerInvite, findOwners, requestJoinOwner, removeFromTeam } from '../backend/api';
import { myLocation } from './MapView';
import { useStore } from '../backend/store';
import { RepVoice } from './RepVoice';
import { RepShops, RepOrders } from './RepScreens';
import { ShopInbox, ShopKhata, ShopItems, VoiceSetup, PinShop, ShopDetails, MyReps, PayCard } from './ShopApp';
import { Console, useOwnerBadges } from './Console';
import { Header, BottomNav, MeScreen, AppFrame } from './Shell';
import { useT } from '../strings';
import { LiveMic, useNavTab } from './LiveMic';

export function RepApp() {
  const t = useT();
  const [tab, setTab] = useState<'voice' | 'shops' | 'orders' | 'me'>('voice');
  const rep = useStore((s) => (s.session?.role === 'rep' ? s.session.userId : ''));
  const waiting = useStore((s) => s.drafts.filter((d) => d.repId === rep && d.status === 'awaiting_shopkeeper').length);
  const invited = useStore((s) => { const u = s.users.find((x) => x.id === rep); return u?.teamStatus === 'active' ? 0 : (u?.invites?.length || 0); });
  // Ask for the phone's location once (for nearby shops and link requests). Not tracked continuously.
  useEffect(() => {
    const g = store.get().myGps;
    if (g?.manual && Date.now() - g.at < 3 * 3600_000) return; // the rep set it by hand recently
    myLocation().then((p) => store.set((s) => { s.myGps = { ...p, at: Date.now() }; })).catch(() => {});
  }, []);
  return (
    <AppFrame>
      <Header title={t('rep')} />
      <main className="m-body">
        {tab === 'voice' && <RepVoice />}
        {tab === 'shops' && <RepShops onOrder={() => setTab('voice')} />}
        {tab === 'orders' && <RepOrders />}
        {tab === 'me' && <MeScreen extra={<MyTeam repId={rep} />} />}
      </main>
      <BottomNav
        cur={tab}
        set={setTab}
        tabs={[
          { id: 'voice', label: 'tab_munshi', icon: 'mic' },
          { id: 'shops', label: 'tab_shops', icon: 'pin' },
          { id: 'orders', label: 'tab_orders', icon: 'clock', badge: waiting },
          { id: 'me', label: 'tab_me', icon: 'user', badge: invited },
        ]}
      />
    </AppFrame>
  );
}

/** Rep: which owner's team they are in; accept or decline an invite. */
function MyTeam({ repId }: { repId: string }) {
  const t = useT();
  const me = useStore((s) => s.users.find((u) => u.id === repId));
  const owner = useStore((s) => s.users.find((u) => u.id === me?.ownerId));
  const [q, setQ] = useState('');
  const hits = findOwners(q);
  const st = me?.teamStatus;
  const invitedBy = useStore((s) => (me?.teamStatus === 'active' ? [] : (me?.invites || []).map((id) => s.users.find((u) => u.id === id)).filter(Boolean))) as NonNullable<typeof owner>[];
  const who = owner && <><b>{owner.name}</b>{owner.company ? ` · ${owner.company}` : ''}</>;
  return (
    <div className="card team-card" id="my-malik">
      <div className="card-h">👤 {t('your_owner')}</div>
      {invitedBy.map((o) => (
        <div key={o.id} className="invite-item">
          <p><b>{o.name}</b>{o.company ? ` · ${o.company}` : ''} {t('team_invite')}</p>
          <div className="row-btns">
            <button className="btn-a ok" onClick={() => answerInvite(repId, o.id, true)}>{t('accept')}</button>
            <button className="btn-a" onClick={() => answerInvite(repId, o.id, false)}>{t('deny')}</button>
          </div>
        </div>
      ))}
      {owner && st === 'requested' && (
        <p>⏳ {t('join_sent')} {who} · <button className="link" onClick={() => removeFromTeam(repId)}>{t('cancel')}</button></p>
      )}
      {owner && st === 'active' && (
        <p>✓ {who}{owner.phone ? <span className="muted small"> · {owner.phone}</span> : null}{me?.joinedAt ? <span className="muted small"> · {t('joined_since')} {new Date(me.joinedAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}</span> : null} · <button className="link small" onClick={() => { if (confirm(t('leave_team') + '?')) removeFromTeam(repId); }}>{t('leave_team')}</button></p>
      )}
      {(!owner || !st) && (
        <>
          <p className="muted small">{t('no_malik')}</p>
          <input className="search" placeholder={t('find_malik')} value={q} onChange={(e) => setQ(e.target.value)} />
          {q.trim().length >= 2 && !hits.length && <p className="muted small">{t('no_malik_found')}</p>}
          <ul className="pick-list">
            {hits.map((o) => (
              <li key={o.id}><span><b>{o.name}</b>{o.company ? ` · ${o.company}` : ''}</span>
                <button className="btn-a" onClick={() => { requestJoinOwner(repId, o.id); setQ(''); }}>{t('join_req')}</button></li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

export function ShopkeeperApp({ shopId }: { shopId: string }) {
  const t = useT();
  const [tab, setTab] = useState<'inbox' | 'khata' | 'items' | 'me'>('inbox');
  const shop = useStore((s) => s.shops.find((x) => x.id === shopId));
  const waiting = useStore((s) => s.drafts.filter((d) => d.shopId === shopId && d.status === 'awaiting_shopkeeper').length + s.links.filter((l) => l.shopId === shopId && l.status === 'pending' && l.requestedBy === 'rep').length);
  useNavTab({ inbox: 'inbox', khata: 'khata', items: 'items', me: 'me' } as const, setTab);
  if (!shop) return null;
  return (
    <AppFrame>
      <Header title={shop.name} />
      <main className="m-body">
        {tab === 'inbox' && <ShopInbox shopId={shopId} onPin={() => setTab('me')} />}
        {tab === 'khata' && <ShopKhata shopId={shopId} />}
        {tab === 'items' && <ShopItems shopId={shopId} />}
        {tab === 'me' && <MeScreen extra={<><PayCard userId={store.get().session?.userId || ''} shopIds={[shopId]} /><MyReps shopId={shopId} /><ShopDetails shopId={shopId} /><PinShop shopId={shopId} /><VoiceSetup shopId={shopId} /></>} />}
      </main>
      <LiveMic shopId={shopId} />
      <BottomNav
        cur={tab}
        set={setTab}
        tabs={[
          { id: 'inbox', label: 'tab_inbox', icon: 'bolt', badge: waiting },
          { id: 'khata', label: 'tab_khata', icon: 'book' },
          { id: 'items', label: 'tab_items', icon: 'spark' },
          { id: 'me', label: 'my_shop', icon: 'user' },
        ]}
      />
    </AppFrame>
  );
}

/** Malik: books orders by voice, sees all orders, pays, khata. Admin: everything, plus agent logs, people, voice lab. */
export function OwnerApp({ admin = false }: { admin?: boolean }) {
  const t = useT();
  const [me, setMe] = useState(false);
  const [tab, setTab] = useState<'voice' | 'owner' | 'shops' | 'books' | 'me'>('voice');
  const ownerId = useStore((s) => s.session?.userId || '');
  const b = useOwnerBadges(ownerId);
  useNavTab({ munshi: 'voice', orders: 'owner', shops: 'shops', khata: 'books', me: 'me' } as const, setTab);
  // Ask for the phone's location once (for nearby shops and link requests). Not tracked continuously.
  useEffect(() => {
    if (admin) return;
    const g = store.get().myGps;
    if (g?.manual && Date.now() - g.at < 3 * 3600_000) return;
    myLocation().then((p) => store.set((s) => { s.myGps = { ...p, at: Date.now() }; })).catch(() => {});
  }, [admin]);
  if (admin) return (
    <AppFrame>
      <Header title={t('admin')} />
      <main className="m-body owner-body">{me ? <MeScreen /> : <Console mode="admin" />}</main>
      <button className="owner-me" onClick={() => setMe(!me)} aria-label={t('tab_me')}>{me ? '←' : '👤'}</button>
    </AppFrame>
  );
  return (
    <AppFrame>
      <Header title={t('owner')} />
      <main className={`m-body ${tab === 'voice' || tab === 'shops' ? '' : 'owner-body'}`}>
        {tab === 'voice' && <RepVoice />}
        {tab === 'shops' && <RepShops onOrder={() => setTab('voice')} />}
        {(tab === 'owner' || tab === 'books') && <Console mode="owner" only={tab} />}
        {tab === 'me' && <MeScreen />}
      </main>
      {tab !== 'voice' && <LiveMic />}
      <BottomNav
        cur={tab}
        set={setTab}
        tabs={[
          { id: 'voice', label: 'tab_munshi', icon: 'mic' },
          { id: 'owner', label: 'tab_orders', icon: 'clock', badge: b.orders },
          { id: 'shops', label: 'tab_shops', icon: 'pin' },
          { id: 'books', label: 'tab_books', icon: 'book' },
          { id: 'me', label: 'tab_me', icon: 'user' },
        ]}
      />
    </AppFrame>
  );
}
