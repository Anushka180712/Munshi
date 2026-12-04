// App labels. English, Hinglish and Hindi are written by hand; every other language is
// translated once by Gemini (api/gemini → translate-ui) and cached on the phone.
import { useEffect, useState } from 'react';
import { useStore } from './backend/store';
import type { LangKey } from './i18n';

export const EN = {
  rep: 'Sales rep', shopkeeper: 'Shopkeeper', owner: 'Owner',
  login_title: 'Who are you?', login_sub: 'One app for the rep, the shopkeeper and the owner.',
  username: 'Username', continue: 'Continue', phone: 'Mobile number', send_otp: 'Send OTP', otp: 'Enter OTP', verify: 'Verify',
  demo_otp: 'Demo OTP', new_shop_q: 'New to Munshi? Register your shop', shop_name: 'Shop name', owner_name: 'Your name', area: 'Area', register: 'Register',
  logout: 'Log out', language: 'Language', auto_lang: 'Switch language automatically when I speak', big_text: 'Bigger text',
  tab_munshi: 'Munshi', tab_shops: 'Shops', tab_orders: 'Orders', tab_me: 'Me', tab_inbox: 'Inbox', tab_khata: 'Khata', tab_items: 'My items',
  search_shops: 'Search shops', add_shop: 'Add shop', from_map: 'Search map', by_phone: 'By phone number',
  map_hint: 'Search the shop on the map (OpenStreetMap)', phone_hint: "Shopkeeper's mobile number", send_request: 'Send request',
  pending: 'Pending', connected: 'Connected', denied: 'Denied', blocked: 'Blocked', balance: 'Balance', due: 'Due', last_order: 'Last order',
  order_here: 'Order by voice', no_orders: 'No orders yet.',
  connect_req: 'wants to connect with you', accept: 'Accept', deny: 'Deny', block: 'Block',
  confirm: 'Confirm', reject: 'Something is wrong', voice_yes: 'Say “haan” to confirm', edit_price: 'Change price', discount: 'Discount',
  final_say: 'You have the final say on price.', waiting_orders: 'Orders waiting for you', nothing_waiting: 'Nothing waiting. New orders from your rep will appear here.',
  all: 'All', orders: 'Orders', payments: 'Payments', pending_dues: 'Pending', total_due: 'Total due', paid: 'Paid', pay_upi: 'Pay by UPI',
  my_items: 'My items and prices', save: 'Save', saved: 'Saved', rate: 'Rate / peti', list_price: 'List price',
  voice_setup: 'One-time voice setup', voice_setup_sub: 'Your “haan” will be accepted only in your voice. Speak for 5 seconds:', record: 'Record voice sample', re_enrol: 'Record again',
  voice_on_file: 'Voice sample saved on this phone',
  noise_quiet: 'Quiet', noise_normal: 'Normal', noise_noisy: 'Noisy — I will double-check numbers', noise_very: 'Very noisy — speak close to the phone',
  hero: 'Just say it. The books are done.', hint: 'Tap the mic and talk the way you do at the shop:', tap: 'Tap to talk to Munshi',
  connecting: 'Connecting…', listening: 'Listening… you can interrupt', speaking: 'Munshi is speaking — interrupt anytime', type: 'Or type…', photo: 'Diary photo',
  sync_live: 'Live sync', sync_local: 'This device only', status_awaiting: 'Waiting for shopkeeper', status_saved: 'Saved', status_draft: 'Reading back',
  status_disputed: 'Not confirmed', status_cancelled: 'Cancelled', status_owner: 'Waiting for owner', status_confirmed: 'Confirmed',
  next_visit: 'Next visit', receipt: 'Receipt', from_rep: 'From your rep', items: 'items', search: 'Search',
} as const;

export type StrKey = keyof typeof EN;
type Dict = Partial<Record<StrKey, string>>;

const HINGLISH: Dict = {
  rep: 'Sales rep', shopkeeper: 'Dukaandaar', owner: 'Maalik',
  login_title: 'Aap kaun hain?', login_sub: 'Rep, dukaandaar aur maalik — sab ke liye ek app.',
  continue: 'Aage badhein', phone: 'Mobile number', send_otp: 'OTP bhejo', otp: 'OTP daalo', verify: 'Verify karo',
  new_shop_q: 'Munshi pe naye ho? Apni dukaan register karo', shop_name: 'Dukaan ka naam', owner_name: 'Aapka naam', area: 'Ilaaka', register: 'Register karo',
  logout: 'Log out', language: 'Bhasha', auto_lang: 'Jis bhasha mein bolun, app khud usi mein ho jaye', big_text: 'Bada text',
  tab_shops: 'Dukaanein', tab_orders: 'Orders', tab_me: 'Main', tab_inbox: 'Inbox', tab_khata: 'Khata', tab_items: 'Mere items',
  search_shops: 'Dukaan dhoondo', add_shop: 'Dukaan jodo', from_map: 'Map pe dhoondo', by_phone: 'Number se',
  map_hint: 'Map pe dukaan dhoondo (OpenStreetMap)', phone_hint: 'Dukaandaar ka mobile number', send_request: 'Request bhejo',
  pending: 'Pending', connected: 'Juda hua', denied: 'Mana kiya', blocked: 'Block', balance: 'Baaki', due: 'Baaki', last_order: 'Pichhla order',
  order_here: 'Bolke order do', no_orders: 'Abhi koi order nahi.',
  connect_req: 'aapse judna chahte hain', accept: 'Haan, jodo', deny: 'Mana karo', block: 'Block karo',
  confirm: 'Confirm', reject: 'Kuch galat hai', voice_yes: '“Haan” bolke confirm karo', edit_price: 'Rate badlo', discount: 'Discount',
  final_say: 'Rate ka aakhri faisla aapka hai.', waiting_orders: 'Aapke liye orders', nothing_waiting: 'Abhi kuch nahi. Rep ka naya order yahan aayega.',
  all: 'Sab', orders: 'Orders', payments: 'Payment', pending_dues: 'Baaki', total_due: 'Kul baaki', paid: 'Diya', pay_upi: 'UPI se do',
  my_items: 'Mere items aur rate', save: 'Save karo', saved: 'Save ho gaya', rate: 'Rate / peti', list_price: 'List rate',
  voice_setup: 'Ek baar awaaz setup', voice_setup_sub: 'Aapki “haan” sirf aapki awaaz se maani jayegi. 5 second boliye:', record: 'Awaaz record karo', re_enrol: 'Dobara record karo',
  voice_on_file: 'Awaaz is phone pe save hai',
  noise_quiet: 'Shaant', noise_normal: 'Normal', noise_noisy: 'Shor hai — main numbers dobara check karunga', noise_very: 'Bahut shor — phone paas rakh ke boliye',
  hero: 'Bolo, aur hisaab ho gaya.', hint: 'Mic dabaiye aur waise hi boliye jaise dukaan pe bolte ho:', tap: 'Munshi se baat karne ke liye dabao',
  connecting: 'Jud raha hai…', listening: 'Sun raha hoon… beech mein tok sakte ho', speaking: 'Munshi bol raha hai — kabhi bhi tok do', type: 'Ya type karo…', photo: 'Diary ki photo',
  sync_live: 'Live sync', sync_local: 'Sirf is phone pe', status_awaiting: 'Dukaandaar ka intezaar', status_saved: 'Save ho gaya', status_draft: 'Padh ke suna raha',
  status_disputed: 'Confirm nahi hua', status_cancelled: 'Cancel', status_owner: 'Maalik ka intezaar', status_confirmed: 'Confirm ho gaya',
  next_visit: 'Agla visit', receipt: 'Rasid', from_rep: 'Aapke rep se', items: 'items', search: 'Dhoondo',
};

const HINDI: Dict = {
  rep: 'सेल्स रेप', shopkeeper: 'दुकानदार', owner: 'मालिक',
  login_title: 'आप कौन हैं?', login_sub: 'रेप, दुकानदार और मालिक — सबके लिए एक ऐप।',
  username: 'यूज़रनेम', continue: 'आगे बढ़ें', phone: 'मोबाइल नंबर', send_otp: 'OTP भेजें', otp: 'OTP डालें', verify: 'वेरिफ़ाई करें',
  demo_otp: 'डेमो OTP', new_shop_q: 'मुंशी पर नए हैं? अपनी दुकान रजिस्टर करें', shop_name: 'दुकान का नाम', owner_name: 'आपका नाम', area: 'इलाका', register: 'रजिस्टर करें',
  logout: 'लॉग आउट', language: 'भाषा', auto_lang: 'जिस भाषा में बोलूँ, ऐप उसी में हो जाए', big_text: 'बड़ा टेक्स्ट',
  tab_munshi: 'मुंशी', tab_shops: 'दुकानें', tab_orders: 'ऑर्डर', tab_me: 'मैं', tab_inbox: 'इनबॉक्स', tab_khata: 'खाता', tab_items: 'मेरे आइटम',
  search_shops: 'दुकान खोजें', add_shop: 'दुकान जोड़ें', from_map: 'मैप पर खोजें', by_phone: 'नंबर से',
  map_hint: 'मैप पर दुकान खोजें (OpenStreetMap)', phone_hint: 'दुकानदार का मोबाइल नंबर', send_request: 'रिक्वेस्ट भेजें',
  pending: 'पेंडिंग', connected: 'जुड़े हुए', denied: 'मना किया', blocked: 'ब्लॉक', balance: 'बाकी', due: 'बाकी', last_order: 'पिछला ऑर्डर',
  order_here: 'बोलकर ऑर्डर दें', no_orders: 'अभी कोई ऑर्डर नहीं।',
  connect_req: 'आपसे जुड़ना चाहते हैं', accept: 'हाँ, जोड़ें', deny: 'मना करें', block: 'ब्लॉक करें',
  confirm: 'कन्फ़र्म', reject: 'कुछ गलत है', voice_yes: '“हाँ” बोलकर कन्फ़र्म करें', edit_price: 'रेट बदलें', discount: 'छूट',
  final_say: 'रेट का आख़िरी फ़ैसला आपका है।', waiting_orders: 'आपके लिए ऑर्डर', nothing_waiting: 'अभी कुछ नहीं। रेप का नया ऑर्डर यहाँ आएगा।',
  all: 'सब', orders: 'ऑर्डर', payments: 'भुगतान', pending_dues: 'बाकी', total_due: 'कुल बाकी', paid: 'दिया', pay_upi: 'UPI से दें',
  my_items: 'मेरे आइटम और रेट', save: 'सेव करें', saved: 'सेव हो गया', rate: 'रेट / पेटी', list_price: 'लिस्ट रेट',
  voice_setup: 'एक बार आवाज़ सेटअप', voice_setup_sub: 'आपकी “हाँ” सिर्फ़ आपकी आवाज़ से मानी जाएगी। 5 सेकंड बोलिए:', record: 'आवाज़ रिकॉर्ड करें', re_enrol: 'दोबारा रिकॉर्ड करें',
  voice_on_file: 'आवाज़ इस फ़ोन पर सेव है',
  noise_quiet: 'शांत', noise_normal: 'सामान्य', noise_noisy: 'शोर है — मैं नंबर दोबारा पूछूँगा', noise_very: 'बहुत शोर — फ़ोन पास रखकर बोलिए',
  hero: 'बोलो, और हिसाब हो गया।', hint: 'माइक दबाइए और वैसे ही बोलिए जैसे दुकान पर बोलते हैं:', tap: 'मुंशी से बात करने के लिए दबाएँ',
  connecting: 'जुड़ रहा है…', listening: 'सुन रहा हूँ… बीच में टोक सकते हैं', speaking: 'मुंशी बोल रहा है — कभी भी टोकें', type: 'या लिखिए…', photo: 'डायरी की फ़ोटो',
  sync_live: 'लाइव सिंक', sync_local: 'सिर्फ़ इस फ़ोन पर', status_awaiting: 'दुकानदार का इंतज़ार', status_saved: 'सेव हो गया', status_draft: 'पढ़कर सुना रहा',
  status_disputed: 'कन्फ़र्म नहीं हुआ', status_cancelled: 'रद्द', status_owner: 'मालिक का इंतज़ार', status_confirmed: 'कन्फ़र्म हो गया',
  next_visit: 'अगली विज़िट', receipt: 'रसीद', from_rep: 'आपके रेप से', items: 'आइटम', search: 'खोजें',
};

const BUILT_IN: Partial<Record<LangKey, Dict>> = { english: {}, hinglish: HINGLISH, hindi: HINDI };
const cacheKey = (l: string) => `munshi-ui-${l}`;
const loading = new Set<string>();

async function loadTranslation(lang: LangKey) {
  if (BUILT_IN[lang] || loading.has(lang)) return;
  if (localStorage.getItem(cacheKey(lang))) return;
  loading.add(lang);
  try {
    const r = await fetch('/api/gemini', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ task: 'translate-ui', lang, strings: EN }) });
    const j = await r.json();
    if (r.ok && j.strings) localStorage.setItem(cacheKey(lang), JSON.stringify(j.strings));
  } catch {}
  loading.delete(lang);
  window.dispatchEvent(new Event('munshi:ui-lang'));
}

function dictFor(lang: LangKey): Dict {
  if (BUILT_IN[lang]) return BUILT_IN[lang]!;
  try { return JSON.parse(localStorage.getItem(cacheKey(lang)) || '{}'); } catch { return {}; }
}

/** t('key') in the current app language (falls back to Hinglish, then English). */
export function useT() {
  const lang = useStore((s) => s.settings.lang);
  const [, bump] = useState(0);
  useEffect(() => {
    loadTranslation(lang);
    const f = () => bump((x) => x + 1);
    window.addEventListener('munshi:ui-lang', f);
    return () => window.removeEventListener('munshi:ui-lang', f);
  }, [lang]);
  const d = dictFor(lang);
  return (k: StrKey) => d[k] ?? (lang === 'english' ? EN[k] : HINGLISH[k] ?? EN[k]);
}
