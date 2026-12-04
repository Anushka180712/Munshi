/**
 * ─────────────────────────────────────────────────────────────
 *  BRANDING — change everything about the look & name HERE.
 *  Nothing else in the code needs to change.
 * ─────────────────────────────────────────────────────────────
 *  • name / nameNative / tagline: shown in header, phone, receipts
 *  • logo: put your file in /public/brand/ and point to it here
 *  • colors: the whole theme is built from these
 *  • voice: Gemini voice for Munshi (e.g. Puck, Kore, Charon, Aoede, Fenrir)
 */
export const brand = {
  name: 'Munshi',
  nameNative: 'मुंशी',
  tagline: 'Bolo, aur hisaab ho gaya.',
  team: 'EchoMind',
  company: 'Shree Ganesh Distributors, Nagpur', // the distributor using Munshi
  repName: 'Ramesh',
  ownerName: 'Agarwal ji',
  upiId: 'shreeganesh@okaxis', // UPI ID on receipts (demo value — put the real one here)
  logo: '/brand/logo.svg',
  favicon: '/brand/logo.svg',

  colors: {
    paper: '#F6EFE2', // page background (khata paper)
    paperDeep: '#EDE2CC',
    ink: '#1D1B3A', // main text / dark surfaces
    inkSoft: '#4A4766',
    accent: '#E8871E', // marigold — buttons, mic
    accentDeep: '#B85C00',
    ledgerRed: '#C2412D', // ledger margin lines, warnings
    success: '#1F8A5B',
    whatsapp: '#25D366',
    console: '#14132A', // agent console background
  },

  fonts: {
    display: "'Fraunces', Georgia, serif",
    body: "'Manrope', system-ui, sans-serif",
    mono: "'JetBrains Mono', ui-monospace, monospace",
    native: "'Tiro Devanagari Hindi', serif",
  },

  voice: 'Puck',
} as const;

export type Brand = typeof brand;
