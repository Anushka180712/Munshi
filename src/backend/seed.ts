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
  /** Last visit before today (for proactive suggestions) */
  phone: string; // 10-digit mobile the shopkeeper logs in with
  status: 'connected' | 'pending' | 'denied' | 'blocked';
  source?: 'seed' | 'map' | 'phone' | 'self';
  addedBy?: string;
  /** Shopkeeper's own price list: their agreed rate (₹/peti) and discount per item. */
  catalog?: { sku: string; rate: number; discountPct: number }[];
  updatedAt?: number;
  history?: { daysAgo: number; lastOrder: string; note?: string; items?: { sku: string; qty: number; cycleDays: number }[] };
};

export type Product = {
  sku: string;
  name: string;
  brand: string;
  aliases: string[];
  packsPerPeti: number;
  ratePerPeti: number;
  stockPeti: number;
};

export const SHOPS: Shop[] = [
  { id: 'SH-101', phone: '9823041231', status: 'connected', source: 'seed', name: 'Sharma General Store', owner: 'Rajesh Sharma', area: 'Itwari', whatsapp: '+91 98230 4•••1', gps: { lat: 21.15205, lng: 79.11102 }, balance: 3200, creditLimit: 25000, aliases: ['sharma ji', 'sharma general', 'itwari sharma'], history: { daysAgo: 7, lastOrder: '18 peti Parle-G, 2 peti Hide & Seek', note: 'pays cash on time', items: [{ sku: 'BIS-PG50', qty: 18, cycleDays: 7 }, { sku: 'BIS-HS100', qty: 2, cycleDays: 14 }] } },
  { id: 'SH-102', phone: '9765412348', status: 'connected', source: 'seed', name: 'Sharma Kirana Bhandar', owner: 'Vinod Sharma', area: 'Sadar', whatsapp: '+91 97654 1•••8', gps: { lat: 21.16420, lng: 79.08150 }, balance: 900, creditLimit: 10000, aliases: ['sharma kirana', 'sadar sharma', 'sharma ji'], history: { daysAgo: 12, lastOrder: '6 peti Krackjack', items: [{ sku: 'BIS-KJ60', qty: 6, cycleDays: 10 }] } },
  { id: 'SH-103', phone: '9922073453', status: 'connected', source: 'seed', name: 'Gupta Provision Stores', owner: 'Anil Gupta', area: 'Dharampeth', whatsapp: '+91 99220 7•••3', gps: { lat: 21.13990, lng: 79.06300 }, balance: 17800, creditLimit: 20000, aliases: ['gupta ji', 'gupta provision'], history: { daysAgo: 21, lastOrder: '8 peti Bourbon, 4 peti Good Day', note: '₹17,800 udhaar pending for 3 weeks', items: [{ sku: 'BIS-BB120', qty: 8, cycleDays: 14 }, { sku: 'BIS-GD100', qty: 4, cycleDays: 14 }] } },
  { id: 'SH-104', phone: '9850021236', status: 'connected', source: 'seed', name: 'Jain Traders', owner: 'Mahavir Jain', area: 'Mahal', whatsapp: '+91 98500 2•••6', gps: { lat: 21.14310, lng: 79.10820 }, balance: 0, creditLimit: 15000, aliases: ['jain ji', 'jain traders'], history: { daysAgo: 5, lastOrder: '10 peti Aloo Bhujia', items: [{ sku: 'NMK-AB200', qty: 10, cycleDays: 6 }] } },
  { id: 'SH-105', phone: '9011052342', status: 'connected', source: 'seed', name: 'Khan Super Mart', owner: 'Imran Khan', area: 'Mominpura', whatsapp: '+91 90110 5•••2', gps: { lat: 21.15640, lng: 79.10010 }, balance: 5400, creditLimit: 20000, aliases: ['khan bhai', 'khan mart', 'khan super'], history: { daysAgo: 9, lastOrder: '12 peti Parle-G, 5 peti Moong Dal', items: [{ sku: 'BIS-PG50', qty: 12, cycleDays: 8 }, { sku: 'NMK-MD150', qty: 5, cycleDays: 12 }] } },
  { id: 'SH-106', phone: '9604083459', status: 'connected', source: 'seed', name: 'Patil Kirana', owner: 'Sunita Patil', area: 'Pratap Nagar', whatsapp: '+91 96040 8•••9', gps: { lat: 21.11800, lng: 79.05300 }, balance: 1250, creditLimit: 8000, aliases: ['patil tai', 'patil kirana'], history: { daysAgo: 14, lastOrder: '4 peti Good Day', items: [{ sku: 'BIS-GD100', qty: 4, cycleDays: 18 }] } },
];

export const PRODUCTS: Product[] = [
  { sku: 'BIS-PG50', name: 'Parle-G 50g', brand: 'Parle', aliases: ['parle g', 'parle-g', 'parleg', 'glucose biscuit', 'parle ji'], packsPerPeti: 144, ratePerPeti: 576, stockPeti: 140 },
  { sku: 'BIS-HS100', name: 'Hide & Seek 100g', brand: 'Parle', aliases: ['hide and seek', 'hide n seek', 'hide seek'], packsPerPeti: 48, ratePerPeti: 1080, stockPeti: 6 },
  { sku: 'BIS-MON75', name: 'Monaco 75g', brand: 'Parle', aliases: ['monaco', 'monako'], packsPerPeti: 60, ratePerPeti: 960, stockPeti: 0 },
  { sku: 'BIS-KJ60', name: 'Krackjack 60g', brand: 'Parle', aliases: ['krackjack', 'crackjack', 'krack jack'], packsPerPeti: 96, ratePerPeti: 720, stockPeti: 40 },
  { sku: 'BIS-BB120', name: 'Britannia Bourbon 120g', brand: 'Britannia', aliases: ['bourbon', 'borbon'], packsPerPeti: 40, ratePerPeti: 1150, stockPeti: 22 },
  { sku: 'BIS-GD100', name: 'Britannia Good Day 100g', brand: 'Britannia', aliases: ['good day', 'goodday'], packsPerPeti: 48, ratePerPeti: 1200, stockPeti: 50 },
  { sku: 'NMK-AB200', name: 'Haldiram Aloo Bhujia 200g', brand: "Haldiram's", aliases: ['aloo bhujia', 'bhujia', 'haldiram bhujia'], packsPerPeti: 40, ratePerPeti: 1850, stockPeti: 25 },
  { sku: 'NMK-MD150', name: 'Haldiram Moong Dal 150g', brand: "Haldiram's", aliases: ['moong dal', 'mung dal', 'haldiram moong'], packsPerPeti: 50, ratePerPeti: 1500, stockPeti: 30 },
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
