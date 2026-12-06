// Mock distributor data. In production this comes from Google Sheets / Firestore.
export type Shop = {
  id: string;
  name: string;
  owner: string;
  area: string;
  whatsapp: string;
  gps: { lat: number; lng: number };
  balance: number; // udhaar outstanding (₹)
  creditLimit: number;
  aliases: string[];
  phone: string; // 10-digit mobile: the shopkeeper's login and unique id
  /** true once the shopkeeper has pinned the exact spot on the map */
  pinned?: boolean;
  source?: 'seed' | 'map' | 'phone' | 'self' | 'demo';
  addedBy?: string;
  /** Shopkeeper's own price list: their agreed rate (₹/peti) and discount per item. */
  catalog?: { sku: string; rate: number; discountPct: number; /** company rate as this shopkeeper knows it (when different from the list) */ listRate?: number }[];
  updatedAt?: number;
  history?: { daysAgo: number; lastOrder: string; note?: string; items?: { sku: string; qty: number; cycleDays: number }[] };
};

export type Role = 'rep' | 'shop' | 'owner' | 'admin';
export type User = { id: string; role: Role; name: string; phone?: string; email?: string; shopId?: string; createdAt: number; updatedAt?: number;
  /** Reps: the owner (malik) whose team they are in. teamStatus 'invited' until the rep accepts. */
  ownerId?: string; teamStatus?: 'invited' | 'requested' | 'active'; company?: string;
  /** Maliks who invited this rep and are waiting for an answer (a rep can have several invites, joins one). */
  invites?: string[];
  /** When the rep joined the current malik's team. */
  joinedAt?: number;
  /** UPI ID that collections go to (malik's, or the rep's own if independent). */
  upiId?: string };

/** A rep ↔ shop connection. Both sides must say yes before orders can flow. */
export type Link = { id: string; repId: string; shopId: string; status: 'pending' | 'connected' | 'denied' | 'blocked' | 'removed'; requestedBy: 'rep' | 'shop'; at: number; updatedAt?: number;
  /** Where the rep was when they sent the request (shown to the shopkeeper). */
  from?: { lat: number; lng: number; label?: string } };

export type Product = {
  sku: string;
  name: string;
  brand: string;
  aliases: string[];
  packsPerPeti: number;
  ratePerPeti: number;
  stockPeti: number;
  category?: string;
};

export const SHOPS: Shop[] = [
  { id: 'SH-101', phone: '9823041231', source: 'seed', pinned: true, name: 'Sharma General Store', owner: 'Rajesh Sharma', area: 'Itwari', whatsapp: '+91 98230 4•••1', gps: { lat: 21.15205, lng: 79.11102 }, balance: 3200, creditLimit: 25000, aliases: ['sharma ji', 'sharma general', 'itwari sharma'], history: { daysAgo: 7, lastOrder: '18 peti Parle-G, 2 peti Hide & Seek', note: 'pays cash on time', items: [{ sku: 'BIS-PG50', qty: 18, cycleDays: 7 }, { sku: 'BIS-HS100', qty: 2, cycleDays: 14 }] } },
  { id: 'SH-102', phone: '9765412348', source: 'seed', pinned: true, name: 'Sharma Kirana Bhandar', owner: 'Vinod Sharma', area: 'Sadar', whatsapp: '+91 97654 1•••8', gps: { lat: 21.16420, lng: 79.08150 }, balance: 900, creditLimit: 10000, aliases: ['sharma kirana', 'sadar sharma', 'sharma ji'], history: { daysAgo: 12, lastOrder: '6 peti Krackjack', items: [{ sku: 'BIS-KJ60', qty: 6, cycleDays: 10 }] } },
  { id: 'SH-103', phone: '9922073453', source: 'seed', pinned: true, name: 'Gupta Provision Stores', owner: 'Anil Gupta', area: 'Dharampeth', whatsapp: '+91 99220 7•••3', gps: { lat: 21.13990, lng: 79.06300 }, balance: 17800, creditLimit: 20000, aliases: ['gupta ji', 'gupta provision'], history: { daysAgo: 21, lastOrder: '8 peti Bourbon, 4 peti Good Day', note: '₹17,800 udhaar pending for 3 weeks', items: [{ sku: 'BIS-BB120', qty: 8, cycleDays: 14 }, { sku: 'BIS-GD100', qty: 4, cycleDays: 14 }] } },
  { id: 'SH-104', phone: '9850021236', source: 'seed', pinned: true, name: 'Jain Traders', owner: 'Mahavir Jain', area: 'Mahal', whatsapp: '+91 98500 2•••6', gps: { lat: 21.14310, lng: 79.10820 }, balance: 0, creditLimit: 15000, aliases: ['jain ji', 'jain traders'], history: { daysAgo: 5, lastOrder: '10 peti Aloo Bhujia', items: [{ sku: 'NMK-AB200', qty: 10, cycleDays: 6 }] } },
  { id: 'SH-105', phone: '9011052342', source: 'seed', pinned: true, name: 'Khan Super Mart', owner: 'Imran Khan', area: 'Mominpura', whatsapp: '+91 90110 5•••2', gps: { lat: 21.15640, lng: 79.10010 }, balance: 5400, creditLimit: 20000, aliases: ['khan bhai', 'khan mart', 'khan super'], history: { daysAgo: 9, lastOrder: '12 peti Parle-G, 5 peti Moong Dal', items: [{ sku: 'BIS-PG50', qty: 12, cycleDays: 8 }, { sku: 'NMK-MD150', qty: 5, cycleDays: 12 }] } },
  { id: 'SH-106', phone: '9604083459', source: 'seed', pinned: true, name: 'Patil Kirana', owner: 'Sunita Patil', area: 'Pratap Nagar', whatsapp: '+91 96040 8•••9', gps: { lat: 21.11800, lng: 79.05300 }, balance: 1250, creditLimit: 8000, aliases: ['patil tai', 'patil kirana'], history: { daysAgo: 14, lastOrder: '4 peti Good Day', items: [{ sku: 'BIS-GD100', qty: 4, cycleDays: 18 }] } },
  { id: 'SH-107', phone: '9373011457', source: 'seed', pinned: true, name: 'Deshmukh Kirana', owner: 'Prakash Deshmukh', area: 'Sitabuldi', whatsapp: '', gps: { lat: 21.14590, lng: 79.08480 }, balance: 0, creditLimit: 12000, aliases: ['deshmukh', 'sitabuldi kirana'], catalog: [{ sku: 'BIS-PG50', rate: 576, discountPct: 0 }, { sku: 'BIS-KJ60', rate: 720, discountPct: 0 }, { sku: 'BIS-MON75', rate: 950, discountPct: 0 }] },
  { id: 'SH-108', phone: '9545022168', source: 'seed', pinned: true, name: 'Agrawal Super Bazaar', owner: 'Sanjay Agrawal', area: 'Gandhibagh', whatsapp: '', gps: { lat: 21.15040, lng: 79.10360 }, balance: 2600, creditLimit: 20000, aliases: ['agrawal', 'gandhibagh bazaar'] },
  { id: 'SH-109', phone: '9420033279', source: 'seed', pinned: true, name: 'Meshram General Store', owner: 'Kavita Meshram', area: 'Manish Nagar', whatsapp: '', gps: { lat: 21.08830, lng: 79.07410 }, balance: 0, creditLimit: 8000, aliases: ['meshram', 'manish nagar store'], catalog: [{ sku: 'NMK-AB200', rate: 1850, discountPct: 2 }, { sku: 'NMK-MD150', rate: 1500, discountPct: 0 }] },
  { id: 'SH-110', phone: '9822044380', source: 'seed', pinned: true, name: 'Bhatia Daily Needs', owner: 'Harpreet Bhatia', area: 'Civil Lines', whatsapp: '', gps: { lat: 21.15720, lng: 79.07250 }, balance: 4100, creditLimit: 15000, aliases: ['bhatia', 'daily needs'] },
  { id: 'SH-111', phone: '9763055491', source: 'seed', pinned: true, name: 'Wankhede Provision', owner: 'Nitin Wankhede', area: 'Sadar', whatsapp: '', gps: { lat: 21.16210, lng: 79.08520 }, balance: 0, creditLimit: 10000, aliases: ['wankhede', 'sadar provision'], catalog: [{ sku: 'BIS-BB120', rate: 1150, discountPct: 0 }, { sku: 'BIS-GD100', rate: 1180, discountPct: 0 }, { sku: 'NMK-AB200', rate: 1850, discountPct: 0 }] },
  { id: 'SH-112', phone: '9890066502', source: 'seed', pinned: true, name: 'Ansari Kirana', owner: 'Salim Ansari', area: 'Mominpura', whatsapp: '', gps: { lat: 21.15480, lng: 79.09760 }, balance: 1800, creditLimit: 10000, aliases: ['ansari', 'ansari kirana'], catalog: [{ sku: 'BIS-PG50', rate: 570, discountPct: 0 }, { sku: 'NMK-MD150', rate: 1500, discountPct: 0 }] },
];

export const PRODUCTS: Product[] = [
  { sku: 'BIS-PG50', category: 'biscuits', name: 'Parle-G 50g', brand: 'Parle', aliases: ['parle g', 'parle-g', 'parleg', 'glucose biscuit', 'parle ji'], packsPerPeti: 144, ratePerPeti: 576, stockPeti: 140 },
  { sku: 'BIS-HS100', category: 'biscuits', name: 'Hide & Seek 100g', brand: 'Parle', aliases: ['hide and seek', 'hide n seek', 'hide seek'], packsPerPeti: 48, ratePerPeti: 1080, stockPeti: 6 },
  { sku: 'BIS-MON75', category: 'biscuits', name: 'Monaco 75g', brand: 'Parle', aliases: ['monaco', 'monako'], packsPerPeti: 60, ratePerPeti: 960, stockPeti: 0 },
  { sku: 'BIS-KJ60', category: 'biscuits', name: 'Krackjack 60g', brand: 'Parle', aliases: ['krackjack', 'crackjack', 'krack jack'], packsPerPeti: 96, ratePerPeti: 720, stockPeti: 40 },
  { sku: 'BIS-BB120', category: 'biscuits', name: 'Britannia Bourbon 120g', brand: 'Britannia', aliases: ['bourbon', 'borbon'], packsPerPeti: 40, ratePerPeti: 1150, stockPeti: 22 },
  { sku: 'BIS-GD100', category: 'biscuits', name: 'Britannia Good Day 100g', brand: 'Britannia', aliases: ['good day', 'goodday'], packsPerPeti: 48, ratePerPeti: 1200, stockPeti: 50 },
  { sku: 'NMK-AB200', category: 'namkeen', name: 'Haldiram Aloo Bhujia 200g', brand: "Haldiram's", aliases: ['aloo bhujia', 'bhujia', 'haldiram bhujia'], packsPerPeti: 40, ratePerPeti: 1850, stockPeti: 25 },
  { sku: 'NMK-MD150', category: 'namkeen', name: 'Haldiram Moong Dal 150g', brand: "Haldiram's", aliases: ['moong dal', 'mung dal', 'haldiram moong'], packsPerPeti: 50, ratePerPeti: 1500, stockPeti: 30 },
  { sku: 'ATA-ASH10', category: 'atta', name: 'Aashirvaad Atta 10kg', brand: 'Aashirvaad', aliases: ['aashirvaad atta', 'ashirwad atta', 'aashirwad', 'atta', 'aata', 'gehun ka atta'], packsPerPeti: 1, ratePerPeti: 520, stockPeti: 60 },
  { sku: 'ATA-ASH5', category: 'atta', name: 'Aashirvaad Atta 5kg', brand: 'Aashirvaad', aliases: ['aashirvaad 5 kilo', 'ashirwad 5kg', 'atta 5 kilo'], packsPerPeti: 1, ratePerPeti: 275, stockPeti: 80 },
  { sku: 'ATA-PIL10', category: 'atta', name: 'Pillsbury Chakki Atta 10kg', brand: 'Pillsbury', aliases: ['pillsbury atta', 'pilsbury', 'chakki atta'], packsPerPeti: 1, ratePerPeti: 495, stockPeti: 35 },
  { sku: 'ATA-FOR10', category: 'atta', name: 'Fortune Chakki Fresh Atta 10kg', brand: 'Fortune', aliases: ['fortune atta', 'fortune chakki'], packsPerPeti: 1, ratePerPeti: 470, stockPeti: 40 },
  { sku: 'OIL-FOR1', category: 'oil', name: 'Fortune Soyabean Oil 1L', brand: 'Fortune', aliases: ['fortune oil', 'soyabean tel', 'tel', 'oil'], packsPerPeti: 10, ratePerPeti: 1380, stockPeti: 30 },
  { sku: 'OIL-SAF1', category: 'oil', name: 'Saffola Gold Oil 1L', brand: 'Saffola', aliases: ['saffola', 'saffola tel'], packsPerPeti: 10, ratePerPeti: 1850, stockPeti: 18 },
  { sku: 'SUG-MAD1', category: 'sugar', name: 'Madhur Sugar 1kg', brand: 'Madhur', aliases: ['cheeni', 'shakkar', 'sugar', 'madhur'], packsPerPeti: 20, ratePerPeti: 960, stockPeti: 25 },
  { sku: 'TEA-TAJ250', category: 'tea', name: 'Taj Mahal Tea 250g', brand: 'Brooke Bond', aliases: ['taj mahal chai', 'taj chai', 'chai patti', 'tea'], packsPerPeti: 24, ratePerPeti: 3400, stockPeti: 12 },
  { sku: 'TEA-RL250', category: 'tea', name: 'Red Label Tea 250g', brand: 'Brooke Bond', aliases: ['red label', 'red label chai'], packsPerPeti: 24, ratePerPeti: 2900, stockPeti: 15 },
  { sku: 'SLT-TAT1', category: 'salt', name: 'Tata Salt 1kg', brand: 'Tata', aliases: ['tata namak', 'namak', 'salt'], packsPerPeti: 25, ratePerPeti: 600, stockPeti: 40 },
];

export const USERS: User[] = [
  { id: 'U-O1', role: 'owner', name: 'Agarwal ji', phone: '9000000009', email: 'owner@demo.in', company: 'Shree Ganesh Distributors', createdAt: 0 },
  { id: 'U-R1', role: 'rep', name: 'Ramesh', phone: '9000000001', email: 'ramesh@demo.in', ownerId: 'U-O1', teamStatus: 'active', createdAt: 0 },
  { id: 'U-R2', role: 'rep', name: 'Suresh', phone: '9000000002', email: 'suresh@demo.in', ownerId: 'U-O1', teamStatus: 'active', createdAt: 0 },
  { id: 'U-R3', role: 'rep', name: 'Vikas', phone: '9000000003', email: 'vikas@demo.in', createdAt: 0 },
  ...SHOPS.map((s): User => ({ id: 'U-' + s.id, role: 'shop', name: s.owner, phone: s.phone, shopId: s.id, createdAt: 0 })),
];

const L = (repId: string, shopId: string, status: Link['status'] = 'connected'): Link => ({ id: `${repId}~${shopId}`, repId, shopId, status, requestedBy: 'rep', at: 0 });
export const LINKS: Link[] = [
  L('U-R1', 'SH-101'), L('U-R1', 'SH-102'), L('U-R1', 'SH-103'), L('U-R1', 'SH-104'), L('U-R1', 'SH-105'),
  L('U-R2', 'SH-105'), L('U-R2', 'SH-106'), L('U-R2', 'SH-110'),
];

/** Simulated "where the rep is standing". In production this is the phone's GPS. */
export const LOCATIONS = {
  'at-sharma': { label: 'At Sharma General Store, Itwari', lat: 21.15214, lng: 79.11095 },
  'at-gupta': { label: 'At Gupta Provision, Dharampeth', lat: 21.13996, lng: 79.06292 },
  'on-road': { label: 'On the road (Central Ave)', lat: 21.1530, lng: 79.0900 },
} as const;
export type LocationKey = keyof typeof LOCATIONS;

/** Distributor's godown — the route starts here. */
export const DEPOT = { label: 'Godown, Wardhaman Nagar', lat: 21.1458, lng: 79.1290 };

/** Simulated WhatsApp network conditions at the counter (delivery + read latency in ms). */
export const NETWORKS = {
  '4g': { label: '4G · good', deliverMs: [350, 900], fail: 0 },
  '3g': { label: '3G · crowded market', deliverMs: [1500, 3500], fail: 0 },
  '2g': { label: '2G · basement shop', deliverMs: [5000, 9000], fail: 0.15 },
  offline: { label: 'No signal', deliverMs: [0, 0], fail: 1 },
} as const;
export type NetworkKey = keyof typeof NETWORKS;

/** Demo data for testing: one business and three shops, each with its own items. Log in with these numbers (OTP fills itself). */
const DEMO_AT = Date.UTC(2026, 11, 5);
// Optional 3rd value: the company rate this shop buys at (the shop sells a little above it).
const cat = (rows: ([string, number] | [string, number, number])[]) => rows.map(([sku, rate, listRate]) => ({ sku, rate, discountPct: 0, ...(listRate ? { listRate } : {}) }));
export const DEMO_SHOPS: Shop[] = [
  { id: 'SH-D1', name: 'Apna Stores', owner: 'Ramesh Gupta', phone: '9100000001', area: 'Itwari', whatsapp: '', gps: { lat: 21.15205, lng: 79.11102 }, balance: 0, creditLimit: 25000, aliases: ['apna', 'apna store'], pinned: true, source: 'demo', updatedAt: DEMO_AT,
    catalog: cat([['BIS-PG50', 576], ['BIS-HS100', 1080], ['BIS-MON75', 600, 560], ['ATA-ASH10', 4400], ['SLT-TAT1', 650]]) },
  { id: 'SH-D2', name: 'Sharma Kirana', owner: 'Vinod Sharma', phone: '9100000002', area: 'Sadar', whatsapp: '', gps: { lat: 21.16420, lng: 79.08150 }, balance: 0, creditLimit: 15000, aliases: ['sharma', 'sharma ji', 'sharma kirana'], pinned: true, source: 'demo', updatedAt: DEMO_AT,
    catalog: cat([['BIS-PG50', 570, 540], ['BIS-GD100', 900, 850], ['BIS-BB120', 960, 900], ['OIL-FOR1', 1500], ['SUG-MAD1', 1100]]) },
  { id: 'SH-D3', name: 'Jain Traders', owner: 'Mahavir Jain', phone: '9100000003', area: 'Mahal', whatsapp: '', gps: { lat: 21.14310, lng: 79.10820 }, balance: 0, creditLimit: 20000, aliases: ['jain', 'jain ji', 'jain traders'], pinned: true, source: 'demo', updatedAt: DEMO_AT,
    catalog: cat([['NMK-AB200', 1200, 1120], ['NMK-MD150', 1000, 940], ['TEA-RL250', 2400, 2250], ['TEA-TAJ250', 2600, 2450]]) },
];
export const DEMO_USERS: User[] = [
  { id: 'U-B1', role: 'owner', name: 'Agarwal ji', phone: '9000000001', company: 'Shree Ganesh Distributors', createdAt: DEMO_AT, updatedAt: DEMO_AT },
  { id: 'U-B2', role: 'owner', name: 'Mehta ji', phone: '9000000002', company: 'Mehta Wholesale', createdAt: DEMO_AT, updatedAt: DEMO_AT },
  ...DEMO_SHOPS.map((sh): User => ({ id: 'U-' + sh.id, role: 'shop', name: sh.owner, phone: sh.phone, shopId: sh.id, createdAt: DEMO_AT, updatedAt: DEMO_AT })),
];
/** Apna Stores and Sharma Kirana are already linked; Jain Traders is not, to try "Find shops by number". */
export const DEMO_LINKS: Link[] = ([['U-B1', 'SH-D1'], ['U-B1', 'SH-D2'], ['U-B2', 'SH-D1'], ['U-B2', 'SH-D2'], ['U-B2', 'SH-D3']] as const).map(([repId, shopId]) => ({ id: `${repId}~${shopId}`, repId, shopId, status: 'connected' as const, requestedBy: 'rep' as const, at: DEMO_AT, updatedAt: DEMO_AT }));
/** Mehta ji starts with a few orders: [id, shop, items (sku, peti), status, days ago, payment so far]. */
export const DEMO_ORDERS: [string, string, [string, number][], 'committed' | 'awaiting_shopkeeper', number, 'none' | 'claimed' | 'received'][] = [
  ['ENT-D101', 'SH-D2', [['BIS-PG50', 3], ['BIS-GD100', 1]], 'committed', 1, 'none'],
  ['ENT-D102', 'SH-D3', [['NMK-AB200', 2], ['TEA-RL250', 1]], 'committed', 0, 'none'],
  ['ENT-D103', 'SH-D3', [['TEA-TAJ250', 2]], 'awaiting_shopkeeper', 0, 'none'],
  ['ENT-D104', 'SH-D2', [['OIL-FOR1', 1], ['SUG-MAD1', 2]], 'awaiting_shopkeeper', 0, 'none'],
  // Apna Stores: one fully paid order (all steps green) and one cash payment for the shop to confirm.
  ['ENT-D106', 'SH-D1', [['ATA-ASH10', 1], ['BIS-PG50', 2]], 'committed', 2, 'received'],
  ['ENT-D105', 'SH-D1', [['BIS-HS100', 1], ['SLT-TAT1', 2]], 'committed', 1, 'claimed'],
];
