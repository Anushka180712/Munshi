// Detect which language the rep is speaking from the live transcript, so the whole app can follow.
import type { LangKey } from '../i18n';

const MARATHI = /(आहे|नाही|झाले|झाला|मिळाले|पुढच्या|बरोबर|आणि|काय|पाहिजे|द्या|हो\b)/;
const HINGLISH_WORDS = /\b(hai|hain|nahi|nahin|haan|ji|peti|kitna|kitne|mila|dena|lena|aur|wala|wali|kal|agle|theek|bhai|baaki|karo|kar|do|se|ka|ki|ke)\b/gi;

export function detectLang(text: string): LangKey | null {
  const t = text.trim();
  if (t.length < 6) return null;
  const count = (re: RegExp) => (t.match(re) || []).length;
  const scripts: [LangKey, number][] = [
    ['hindi', count(/[ऀ-ॿ]/g)],
    ['bengali', count(/[ঀ-৿]/g)],
    ['gujarati', count(/[઀-૿]/g)],
    ['tamil', count(/[஀-௿]/g)],
    ['telugu', count(/[ఀ-౿]/g)],
  ];
  const [best, n] = scripts.sort((a, b) => b[1] - a[1])[0];
  const latin = count(/[a-z]/gi);
  if (n > latin && n >= 4) return best === 'hindi' && MARATHI.test(t) ? 'marathi' : best;
  if (latin < 6) return null;
  const words = t.split(/\s+/).length;
  const hing = (t.match(HINGLISH_WORDS) || []).length;
  // Roman-script Hindi mixed with English is not a separate UI language: keep the user's choice.
  return hing / words > 0.15 ? null : 'english';
}
