// The role apps. Each person logs in and sees only their own data; Admin sees everything.
import { useState } from 'react';
import { useStore } from '../backend/store';
import { RepVoice } from './RepVoice';
import { RepShops, RepOrders } from './RepScreens';
import { ShopInbox, ShopKhata, ShopItems, VoiceSetup, PinShop } from './ShopApp';
import { Console } from './Console';
import { Header, BottomNav, MeScreen, AppFrame } from './Shell';
import { useT } from '../strings';

export function RepApp() {
  const t = useT();
  const [tab, setTab] = useState<'voice' | 'shops' | 'orders' | 'me'>('voice');
  const rep = useStore((s) => (s.session?.role === 'rep' ? s.session.userId : ''));
  const waiting = useStore((s) => s.drafts.filter((d) => d.repId === rep && d.status === 'awaiting_shopkeeper').length);
  return (
    <AppFrame>
      <Header title={t('rep')} />
      <main className="m-body">
        {tab === 'voice' && <RepVoice />}
        {tab === 'shops' && <RepShops onOrder={() => setTab('voice')} />}
        {tab === 'orders' && <RepOrders />}
        {tab === 'me' && <MeScreen />}
      </main>
      <BottomNav
        cur={tab}
        set={setTab}
        tabs={[
          { id: 'voice', label: 'tab_munshi', icon: 'mic' },
          { id: 'shops', label: 'tab_shops', icon: 'pin' },
          { id: 'orders', label: 'tab_orders', icon: 'clock', badge: waiting },
          { id: 'me', label: 'tab_me', icon: 'user' },
        ]}
      />
    </AppFrame>
  );
}

export function ShopkeeperApp({ shopId }: { shopId: string }) {
  const t = useT();
  const [tab, setTab] = useState<'inbox' | 'khata' | 'items' | 'me'>('inbox');
  const shop = useStore((s) => s.shops.find((x) => x.id === shopId));
  const waiting = useStore((s) => s.drafts.filter((d) => d.shopId === shopId && d.status === 'awaiting_shopkeeper').length + s.links.filter((l) => l.shopId === shopId && l.status === 'pending' && l.requestedBy === 'rep').length);
  if (!shop) return null;
  return (
    <AppFrame>
      <Header title={shop.name} />
      <main className="m-body">
        {tab === 'inbox' && <ShopInbox shopId={shopId} onPin={() => setTab('me')} />}
        {tab === 'khata' && <ShopKhata shopId={shopId} />}
        {tab === 'items' && <ShopItems shopId={shopId} />}
        {tab === 'me' && <MeScreen extra={<><PinShop shopId={shopId} /><VoiceSetup shopId={shopId} /></>} />}
      </main>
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

/** Owner (Malik): team sales, approvals, books. Admin: everything, plus agent logs, people, voice lab. */
export function OwnerApp({ admin = false }: { admin?: boolean }) {
  const t = useT();
  const [me, setMe] = useState(false);
  return (
    <AppFrame>
      <Header title={admin ? t('admin') : t('owner')} />
      <main className="m-body owner-body">{me ? <MeScreen /> : <Console mode={admin ? 'admin' : 'owner'} />}</main>
      <button className="owner-me" onClick={() => setMe(!me)} aria-label={t('tab_me')}>{me ? '←' : '👤'}</button>
    </AppFrame>
  );
}
