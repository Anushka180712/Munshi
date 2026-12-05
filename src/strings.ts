// App labels. English, Hinglish and Hindi are written by hand; every other language is
// translated once by Gemini (api/gemini → translate-ui) and cached on the phone.
import { useEffect, useState } from 'react';
import { useStore } from './backend/store';
import type { LangKey } from './i18n';

export const EN = {
  admin: 'Admin', shop_details: 'Shop details', phone_fixed: 'To change your mobile number, tap ✎ Edit at the top.', my_price: 'My price', team_invite: 'wants to add you to their sales team', your_owner: 'My business', requested_from: 'Sent from', from_shop: 'from your shop', no_team: 'Independent rep', add_rep: 'Add rep', rep_phone: 'Rep mobile or email', choose_lang: 'Choose your language', text_size: 'Text size',
  login: 'Log in', signup: 'Sign up', new_here: 'New here? Sign up', have_acc: 'Already have an account? Log in',
  phone_or_email: 'Mobile number or email', your_name: 'Your name', otp_sent_to: 'OTP sent to', otp_auto: 'filled in automatically for the demo (SMS in the real app)',
  no_account: 'No account with this number. Sign up?', already_exists: 'This number already has an account. Log in instead.', admin_login: 'Admin login',
  my_shops: 'My shops', find_shops: 'Find shops', near_me: 'Near me', by_area: 'Area', by_name: 'Name', by_item: 'Item', by_number: 'Number', phone_search_hint: 'Shop phone number, e.g. 98765 43210', phone_search_help: 'Type the shop\'s number. If the shop is on Munshi it shows here and you can send a link request.', phone_not_found: 'No shop with this number on Munshi yet.',
  area_hint: 'Type an area, e.g. Sitabuldi', name_hint: 'Shop or owner name', item_hint: 'Item, e.g. Parle-G',
  linked: 'Linked', request_sent: 'Request sent', send_link: 'Send link request', remove: 'Remove', open_gmaps: 'Google Maps',
  not_on_munshi: 'Shop not on Munshi? Invite by number', invite: 'Invite', km_away: 'km away', no_shops_here: 'No shops found here.',
  my_shop: 'My shop', pin_shop: 'Shop location', pin_hint: 'Tap the map where your shop is, or use your location.', use_gps: 'Use my location', pin_saved: 'Location saved',
  order_list: 'Order list', add: 'Add', pick_item: 'Pick an item', send_list: 'Send to shop', list_empty: 'Speak or pick items. They appear here as you talk.',
  you_here: 'You', your_loc: 'Your location', tap_map_me: 'Tap the map (or drag 📍) where you are', set_by_hand: 'set by hand', no_loc: 'Location not found. Tap Refresh or set it on the map.', done: 'Done', refresh: 'Refresh', fix_on_map: 'Fix on map',
  special_req: 'Special requests', req_can: 'Can do', req_cant: 'Can\'t', req_ok: 'Shop said yes', req_no: 'Shop said no', req_asked: 'Asked',
  need_malik: 'Orders go to your business first. Join your business: Me → My business.',
  my_reps: 'Businesses linked with my shop', no_reps_yet: 'No business linked yet. When you accept a request, they show here.', unblock: 'Unblock',
  mic_sent: 'List sent. Mic is off; tap to talk again.',
  ok_with_changes: 'OK, chalega', cancel_order: 'Cancel order', pay_qr: 'Payment QR', pay_qr_sub: 'The business scans this to pay you. Press Received when the money arrives.', paid_claims: 'Shops say they paid',
  paid_wait: 'Paid. Waiting for confirmation.', shop_says_paid: 'Shop says it paid', pay_btn: 'Pay', payment_sent: 'Payment sent', paying_to: 'Paying to', open_upi_app: 'Open UPI app',
  in_progress: 'In progress', pending_pay: 'Payment due', paid_past: 'Paid / past', nothing_here: 'Nothing here.', joined_since: 'joined',
  tab_books: 'Khata', upi_id: 'UPI ID (money comes here)', no_upi: 'No UPI ID yet. Your business (or you) can add it in Me → Edit.', area_type: 'Start typing: e.g. Sitabuldi',
  edit: 'Edit', company: 'Company', optional: 'optional', ph_mobile: '10-digit mobile', ph_mobile_email: '10-digit mobile or email', demo_accounts: 'Try a demo account', paid_cash: 'Paid cash', wait_shop_ok: 'Paid. Waiting for the shop to confirm', shop_not_received: 'Shop says not received', paid_by: 'paid', received_q: 'Received?', received_btn: 'Received', not_received_btn: 'Not received', paid_shop_ok: 'Paid · shop confirmed', wait_rep_pay: 'Waiting for payment', you_said_not: 'You said not received', pay_check: 'Payments to check', my_upi_qr: 'My UPI QR', save_changes: 'Save changes', saved_note: 'Saved. New orders will use these prices and stock.', all_saved: 'No unsaved changes', items_help: 'Change a rate, price, pack size or stock, then press Save changes.', stock: 'Stock', out_of_stock: 'out of stock', low_stock: 'low stock', per_peti: 'Packs / peti', shop_no_upi: 'Shop has not added a UPI ID yet. Pay cash or ask them to add it in Me.', over_wait: 'Above the shop\'s credit limit: waiting for your business\'s OK', over_ok: 'Above credit limit: your business approved it',
  join_sent: 'Request sent to', cancel: 'Cancel', leave_team: 'Leave team', no_malik: 'You are not in any business\'s team yet. Find your business and send a request.', find_malik: 'Business name, company or mobile', no_malik_found: 'No business found on Munshi with this.', join_req: 'Send request',
  mic_idled: 'Mic off after 2 min of silence. Tap to talk again.',
  pick_shop: 'Select a shop', cant_supply: 'Cannot supply', comment: 'Note', write_comment: 'Write a note for the business…', voice_msg: 'Voice message', send: 'Send',
  being_prepared: 'An order is being written for you…', link_requests: 'Link requests', wants_link: 'wants to link with your shop',
  untick_hint: 'Untick what you cannot give. The business sees it at once.', people: 'People', demo_shops: 'Place demo shops around me', sent_to_shop: 'Sent to shop',
  rep: 'Sales rep', shopkeeper: 'Shop', owner: 'Business', team: 'Team', admin_pw: 'Admin password', wrong_pw: 'Wrong password',
  login_title: 'Who are you?',
  continue: 'Continue', phone: 'Mobile number', send_otp: 'Send OTP', otp: 'Enter OTP', verify: 'Verify',
  demo_otp: 'Demo OTP', new_shop_q: 'New to Munshi? Register your shop', shop_name: 'Shop name', owner_name: 'Your name', area: 'Area', register: 'Register',
  logout: 'Log out', language: 'Language', auto_lang: 'Switch the app to the language I speak',
  tab_munshi: 'Munshi', tab_shops: 'Shops', tab_orders: 'Orders', tab_me: 'Me', tab_inbox: 'Inbox', tab_khata: 'Khata', tab_items: 'My items',
  search_shops: 'Search shops', add_shop: 'Add shop', from_map: 'Search map', by_phone: 'By phone number',
  map_hint: 'Search the shop on the map (OpenStreetMap)', phone_hint: "Shopkeeper's mobile number", send_request: 'Send request',
  pending: 'Pending', connected: 'Connected', denied: 'Denied', blocked: 'Blocked', balance: 'Balance', due: 'Due', last_order: 'Last order',
  order_here: 'Order by voice', no_orders: 'No orders yet.',
  connect_req: 'wants to connect with you', accept: 'Accept', deny: 'Deny', block: 'Block',
  confirm: 'Confirm', reject: 'Something is wrong', voice_yes: 'Say “haan” to confirm', edit_price: 'Change price', discount: 'Discount',
  final_say: 'You have the final say on price.', waiting_orders: 'Orders waiting for you', nothing_waiting: 'Nothing waiting. New orders will appear here.',
  all: 'All', orders: 'Orders', payments: 'Payments', pending_dues: 'Pending', total_due: 'Total due', paid: 'Paid', pay_upi: 'Pay by UPI',
  my_items: 'My items and prices', go_to_shop: 'Directions', loc_by_shop: 'Location saved by the shop', loc_rough: 'Rough location (shop has not pinned it yet)', add_item_hint: 'Add an item, e.g. Parle-G', required: 'needed', new_item_rate: 'New item: type your price per peti too.', already_added: 'already in your list', no_items_yet: 'No items yet. Add the items you sell. Businesses can only order these.', save: 'Save', saved: 'Saved', rate: 'Rate / peti', list_price: 'Company rate',
  voice_setup: 'Confirm by voice (optional)', voice_setup_sub: 'Record your voice once (5 seconds). After that you can just say “haan” to confirm an order instead of tapping, and Munshi checks on this phone that it really is your voice. Read this aloud:', record: 'Record voice sample', re_enrol: 'Record again',
  voice_on_file: 'Voice sample saved on this phone',
  noise_quiet: 'Quiet', noise_normal: 'Normal', noise_noisy: 'Noisy — I will double-check numbers', noise_very: 'Very noisy — speak close to the phone',
  hero: 'Just say it. The books are done.', hint: 'Tap the mic and talk the way you do at the shop:', tap: 'Tap to talk to Munshi',
  connecting: 'Connecting…', listening: 'Listening… tap to stop', speaking: 'Munshi is speaking — interrupt anytime', type: 'Or type…', photo: 'Diary photo',
  sync_live: 'Live sync', sync_local: 'This device only', status_awaiting: 'Waiting for shop', status_saved: 'Saved', status_draft: 'Writing the list',
  status_disputed: 'Not confirmed', status_cancelled: 'Cancelled', status_owner: 'With business', status_confirmed: 'Confirmed', status_verified: 'Shop checked — give final OK', final_ok: 'Final OK', change_list: 'Change list', shop_changes: 'Shop changes', not_available: 'not available', collect: 'Pay', paid_q: 'I paid', got_money: 'Money received', payment_claims: 'Payments to confirm', amount: 'Amount', confirm_receipt: 'Received ✓', waiting_rep_confirm: 'waiting for confirmation', tell_by_voice: 'Say or type what is missing',
  next_visit: 'Next visit', receipt: 'Receipt', from_rep: 'From the business', items: 'items', search: 'Search',
} as const;

export type StrKey = keyof typeof EN;
type Dict = Partial<Record<StrKey, string>>;

const HINDI: Dict = {
  admin: 'एडमिन', shop_details: 'दुकान की जानकारी', phone_fixed: 'मोबाइल नंबर बदलने के लिए ऊपर ✎ बदलें दबाएँ।', my_price: 'मेरा रेट', team_invite: 'आपको अपनी सेल्स टीम में जोड़ना चाहते हैं', your_owner: 'मेरे खरीदार', requested_from: 'यहाँ से भेजा', from_shop: 'आपकी दुकान से', no_team: 'स्वतंत्र रेप', add_rep: 'रेप जोड़ें', rep_phone: 'रेप का मोबाइल या ईमेल', choose_lang: 'अपनी भाषा चुनें', text_size: 'अक्षर का आकार',
  login: 'लॉग इन', signup: 'साइन अप', new_here: 'नए हैं? साइन अप करें', have_acc: 'पहले से अकाउंट है? लॉग इन करें',
  phone_or_email: 'मोबाइल नंबर या ईमेल', your_name: 'आपका नाम', otp_sent_to: 'OTP भेजा गया', otp_auto: 'डेमो में अपने-आप भर गया (असली ऐप में SMS)',
  no_account: 'इस नंबर से कोई अकाउंट नहीं। साइन अप करें?', already_exists: 'इस नंबर का अकाउंट पहले से है। लॉग इन करें।', admin_login: 'एडमिन लॉग इन',
  my_shops: 'मेरी दुकानें', find_shops: 'दुकान खोजें', near_me: 'मेरे पास', by_area: 'इलाका', by_name: 'नाम', by_item: 'सामान', by_number: 'नंबर', phone_search_hint: 'दुकान का फ़ोन नंबर, जैसे 98765 43210', phone_search_help: 'दुकानदार का नंबर लिखें। दुकान मुंशी पर है तो यहाँ दिखेगी और आप जुड़ने की रिक्वेस्ट भेज सकते हैं।', phone_not_found: 'इस नंबर की कोई दुकान अभी मुंशी पर नहीं है।',
  area_hint: 'इलाका लिखें, जैसे सीताबर्डी', name_hint: 'दुकान या खरीदार का नाम', item_hint: 'सामान, जैसे पारले-जी',
  linked: 'जुड़ी हुई', request_sent: 'रिक्वेस्ट भेजी', send_link: 'जुड़ने की रिक्वेस्ट भेजें', remove: 'हटाएँ', open_gmaps: 'गूगल मैप्स',
  not_on_munshi: 'दुकान मुंशी पर नहीं? नंबर से बुलाएँ', invite: 'बुलाएँ', km_away: 'कि.मी. दूर', no_shops_here: 'यहाँ कोई दुकान नहीं मिली।',
  my_shop: 'मेरी दुकान', pin_shop: 'दुकान की जगह', pin_hint: 'मैप पर अपनी दुकान की जगह दबाएँ, या अपनी लोकेशन लें।', use_gps: 'मेरी लोकेशन लें', pin_saved: 'जगह सेव हो गई',
  order_list: 'ऑर्डर लिस्ट', add: 'जोड़ें', pick_item: 'सामान चुनें', send_list: 'दुकानदार को भेजें', list_empty: 'बोलिए या सामान चुनिए। बोलते-बोलते यहाँ लिस्ट बनेगी।',
  you_here: 'आप', your_loc: 'आपकी लोकेशन', tap_map_me: 'मैप पर जहाँ आप हैं वहाँ टैप करें (या 📍 खींचें)', set_by_hand: 'हाथ से रखी', no_loc: 'लोकेशन नहीं मिली। रिफ्रेश दबाएँ या मैप पर रखें।', done: 'हो गया', refresh: 'रिफ्रेश', fix_on_map: 'मैप पर ठीक करें',
  special_req: 'खास माँग', req_can: 'हो जाएगा', req_cant: 'नहीं होगा', req_ok: 'दुकान ने हाँ कहा', req_no: 'दुकान ने ना कहा', req_asked: 'पूछा गया',
  need_malik: 'ऑर्डर पहले खरीदार के पास जाता है। Me → मेरे खरीदार में जाकर जुड़ें।',
  my_reps: 'मेरी दुकान से जुड़े खरीदार', no_reps_yet: 'अभी कोई खरीदार नहीं जुड़ा। रिक्वेस्ट मानने पर यहाँ दिखेंगे।', unblock: 'अनब्लॉक',
  mic_sent: 'लिस्ट भेज दी। माइक बंद है, बोलने के लिए टैप करें।',
  ok_with_changes: 'ठीक है, चलेगा', cancel_order: 'ऑर्डर रद्द करें', pay_qr: 'पेमेंट QR', pay_qr_sub: 'खरीदार इसे स्कैन करके आपको पैसे भेजते हैं। पैसा आने पर "मिल गए" दबाएँ।', paid_claims: 'दुकानों ने कहा पैसे भेजे',
  paid_wait: 'पैसे भेज दिए। पुष्टि का इंतज़ार।', shop_says_paid: 'दुकान ने कहा पैसे भेजे', pay_btn: 'भुगतान करें', payment_sent: 'पैसे भेज दिए', paying_to: 'किसको', open_upi_app: 'UPI ऐप खोलें',
  in_progress: 'चल रहे', pending_pay: 'पैसा बाकी', paid_past: 'पूरे / पुराने', nothing_here: 'यहाँ कुछ नहीं।', joined_since: 'जुड़े',
  tab_books: 'खाता', upi_id: 'UPI ID (पैसा यहाँ आएगा)', no_upi: 'अभी UPI ID नहीं है। खरीदार (या आप) Me → बदलें में जोड़ सकते हैं।', area_type: 'लिखना शुरू करें: जैसे सीताबर्डी',
  edit: 'बदलें', company: 'कंपनी', optional: 'ज़रूरी नहीं', ph_mobile: '10 अंकों का मोबाइल', ph_mobile_email: '10 अंकों का मोबाइल या ईमेल', demo_accounts: 'डेमो अकाउंट आज़माएँ', paid_cash: 'नकद दिए', wait_shop_ok: 'पैसे दिए। दुकानदार की पुष्टि का इंतज़ार', shop_not_received: 'दुकानदार: पैसे नहीं मिले', paid_by: 'ने दिए', received_q: 'मिल गए?', received_btn: 'मिल गए', not_received_btn: 'नहीं मिले', paid_shop_ok: 'भुगतान हुआ · दुकानदार ने पुष्टि की', wait_rep_pay: 'भुगतान का इंतज़ार', you_said_not: 'आपने कहा नहीं मिले', pay_check: 'जाँचने वाले भुगतान', my_upi_qr: 'मेरा UPI QR', save_changes: 'बदलाव सेव करें', saved_note: 'सेव हो गया। नए ऑर्डर इन्हीं रेट और स्टॉक से बनेंगे।', all_saved: 'सब सेव है', items_help: 'रेट, अपना दाम, पैकेट या स्टॉक बदलें, फिर "बदलाव सेव करें" दबाएँ।', stock: 'स्टॉक', out_of_stock: 'खत्म', low_stock: 'स्टॉक कम', per_peti: 'पैकेट / पेटी', shop_no_upi: 'दुकानदार ने अभी UPI ID नहीं जोड़ी। नकद दें या उन्हें Me में जोड़ने को कहें।', over_wait: 'दुकान की उधार सीमा से ऊपर: खरीदार की मंज़ूरी का इंतज़ार', over_ok: 'उधार सीमा से ऊपर: खरीदार ने मंज़ूर किया',
  join_sent: 'रिक्वेस्ट भेजी', cancel: 'रद्द करें', leave_team: 'टीम छोड़ें', no_malik: 'आप अभी किसी खरीदार की टीम में नहीं हैं। अपने खरीदार को ढूँढकर रिक्वेस्ट भेजें।', find_malik: 'खरीदार का नाम, कंपनी या मोबाइल', no_malik_found: 'इस नाम से कोई खरीदार नहीं मिला।', join_req: 'रिक्वेस्ट भेजें',
  mic_idled: '2 मिनट चुप रहने पर माइक बंद हुआ। बोलने के लिए टैप करें।',
  pick_shop: 'दुकान चुनें', cant_supply: 'नहीं दे सकते', comment: 'नोट', write_comment: 'खरीदार के लिए नोट लिखें…', voice_msg: 'आवाज़ संदेश', send: 'भेजें',
  being_prepared: 'आपका ऑर्डर लिखा जा रहा है…', link_requests: 'जुड़ने की रिक्वेस्ट', wants_link: 'आपकी दुकान से जुड़ना चाहते हैं',
  untick_hint: 'जो नहीं दे सकते उसका टिक हटाएँ। खरीदार को तुरंत दिखेगा।', people: 'लोग', demo_shops: 'मेरे आसपास डेमो दुकानें रखें', sent_to_shop: 'दुकानदार को भेजा',
  rep: 'सेल्स रेप', shopkeeper: 'दुकानदार', owner: 'खरीदार', team: 'टीम', admin_pw: 'एडमिन पासवर्ड', wrong_pw: 'गलत पासवर्ड',
  login_title: 'आप कौन हैं?',
  continue: 'आगे बढ़ें', phone: 'मोबाइल नंबर', send_otp: 'OTP भेजें', otp: 'OTP डालें', verify: 'वेरिफ़ाई करें',
  demo_otp: 'डेमो OTP', new_shop_q: 'मुंशी पर नए हैं? अपनी दुकान रजिस्टर करें', shop_name: 'दुकान का नाम', owner_name: 'आपका नाम', area: 'इलाका', register: 'रजिस्टर करें',
  logout: 'लॉग आउट', language: 'भाषा', auto_lang: 'जिस भाषा में बोलूँ, ऐप उसी में हो जाए',
  tab_munshi: 'मुंशी', tab_shops: 'दुकानें', tab_orders: 'ऑर्डर', tab_me: 'मैं', tab_inbox: 'इनबॉक्स', tab_khata: 'खाता', tab_items: 'मेरे आइटम',
  search_shops: 'दुकान खोजें', add_shop: 'दुकान जोड़ें', from_map: 'मैप पर खोजें', by_phone: 'नंबर से',
  map_hint: 'मैप पर दुकान खोजें (OpenStreetMap)', phone_hint: 'दुकानदार का मोबाइल नंबर', send_request: 'रिक्वेस्ट भेजें',
  pending: 'पेंडिंग', connected: 'जुड़े हुए', denied: 'मना किया', blocked: 'ब्लॉक', balance: 'बाकी', due: 'बाकी', last_order: 'पिछला ऑर्डर',
  order_here: 'बोलकर ऑर्डर दें', no_orders: 'अभी कोई ऑर्डर नहीं।',
  connect_req: 'आपसे जुड़ना चाहते हैं', accept: 'हाँ, जोड़ें', deny: 'मना करें', block: 'ब्लॉक करें',
  confirm: 'कन्फ़र्म', reject: 'कुछ गलत है', voice_yes: '“हाँ” बोलकर कन्फ़र्म करें', edit_price: 'रेट बदलें', discount: 'छूट',
  final_say: 'रेट का आख़िरी फ़ैसला आपका है।', waiting_orders: 'आपके लिए ऑर्डर', nothing_waiting: 'अभी कुछ नहीं। नया ऑर्डर यहाँ आएगा।',
  all: 'सब', orders: 'ऑर्डर', payments: 'भुगतान', pending_dues: 'बाकी', total_due: 'कुल बाकी', paid: 'दिया', pay_upi: 'UPI से दें',
  my_items: 'मेरे आइटम और रेट', go_to_shop: 'रास्ता देखें', loc_by_shop: 'दुकानदार ने लोकेशन सेव की है', loc_rough: 'अंदाज़न लोकेशन (दुकानदार ने अभी पिन नहीं किया)', add_item_hint: 'आइटम जोड़ें, जैसे पारले-जी', required: 'ज़रूरी', new_item_rate: 'नया आइटम: अपना रेट प्रति पेटी भी लिखें।', already_added: 'पहले से लिस्ट में है', no_items_yet: 'अभी कोई आइटम नहीं। जो सामान बेचते हैं वो जोड़ें। खरीदार सिर्फ़ यही ऑर्डर कर पाएँगे।', save: 'सेव करें', saved: 'सेव हो गया', rate: 'रेट / पेटी', list_price: 'लिस्ट रेट',
  voice_setup: 'आवाज़ से कन्फ़र्म (वैकल्पिक)', voice_setup_sub: 'एक बार 5 सेकंड अपनी आवाज़ रिकॉर्ड करें। उसके बाद ऑर्डर कन्फ़र्म करने के लिए बटन की जगह बस “हाँ” बोलिए — मुंशी इसी फ़ोन पर जाँचेगा कि आवाज़ आपकी ही है। यह पढ़िए:', record: 'आवाज़ रिकॉर्ड करें', re_enrol: 'दोबारा रिकॉर्ड करें',
  voice_on_file: 'आवाज़ इस फ़ोन पर सेव है',
  noise_quiet: 'शांत', noise_normal: 'सामान्य', noise_noisy: 'शोर है — मैं नंबर दोबारा पूछूँगा', noise_very: 'बहुत शोर — फ़ोन पास रखकर बोलिए',
  hero: 'बोलो, और हिसाब हो गया।', hint: 'माइक दबाइए और वैसे ही बोलिए जैसे दुकान पर बोलते हैं:', tap: 'मुंशी से बात करने के लिए दबाएँ',
  connecting: 'जुड़ रहा है…', listening: 'सुन रहा हूँ… बंद करने के लिए दबाएँ', speaking: 'मुंशी बोल रहा है — कभी भी टोकें', type: 'या लिखिए…', photo: 'डायरी की फ़ोटो',
  sync_live: 'लाइव सिंक', sync_local: 'सिर्फ़ इस फ़ोन पर', status_awaiting: 'दुकानदार का इंतज़ार', status_saved: 'सेव हो गया', status_draft: 'लिस्ट बन रही है',
  status_disputed: 'कन्फ़र्म नहीं हुआ', status_cancelled: 'रद्द', status_owner: 'खरीदार के पास', status_confirmed: 'कन्फ़र्म हो गया', status_verified: 'दुकानदार ने जाँचा — फ़ाइनल OK दें', final_ok: 'फ़ाइनल OK', change_list: 'लिस्ट बदलें', shop_changes: 'दुकानदार के बदलाव', not_available: 'उपलब्ध नहीं', collect: 'पैसे दें', paid_q: 'मैंने पैसा दिया', got_money: 'पैसा मिल गया', payment_claims: 'पैसे की पुष्टि करें', amount: 'रकम', confirm_receipt: 'मिल गया ✓', waiting_rep_confirm: 'पुष्टि बाकी', tell_by_voice: 'बोलिए या लिखिए क्या नहीं है',
  next_visit: 'अगली विज़िट', receipt: 'रसीद', from_rep: 'खरीदार से', items: 'आइटम', search: 'खोजें',
};

const BUILT_IN: Partial<Record<LangKey, Dict>> = { english: {}, hindi: HINDI };
const cacheKey = (l: string) => `munshi-ui-v3-${l}`;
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

/** t('key') in the current app language (falls back to English). */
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
  return (k: StrKey) => d[k] ?? EN[k];
}
