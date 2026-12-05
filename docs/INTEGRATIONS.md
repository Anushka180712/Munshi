# Integrations

| Service | Used for | Code | Key / cost |
|---|---|---|---|
| **Google Gemini API** | Live voice agent, text, vision, TTS | `src/lib/live.ts`, `api/session.ts`, `api/gemini.ts` | `GEMINI_API_KEY`, free tier |
| **Firebase Firestore** (optional) | Live sync of shared data between phones | `src/backend/sync.ts` | `VITE_FIREBASE_CONFIG` (public web config), free Spark plan |
| **Leaflet + OpenStreetMap tiles** | Shop map, malik's location, pin a shop | `src/components/MapView.tsx` | No key, free |
| **Photon (komoot) and Nominatim** | Area autocomplete at signup and shop search | `areaSearch` in `MapView.tsx` | No key; Photon first, Nominatim fallback |
| **Browser Geolocation** | Malik's position (high accuracy, best fix kept), with manual "Fix on map" | `myLocation()` in `MapView.tsx` | Permission prompt |
| **UPI deep link** | Pay QR and "Open UPI app" (`upi://pay?pa=…&am=…`) | `api.upiLink`, `ShopApp.tsx` | No key; mock flow, see [SECURITY.md](SECURITY.md#payments) |
| **qrcode-generator** | Draws the UPI QR | `UpiQr` in `ShopApp.tsx` | npm package |
| **Vercel** | Hosting and serverless `api/` | `vercel.json` | Free Hobby plan |
| **Service worker** | Installable PWA, app shell cache | `public/sw.js` | none |

## Gemini connection details

- Live: WebSocket `wss://generativelanguage.googleapis.com/…/BidiGenerateContentConstrained?access_token=<ephemeral token>`. The token comes from `/api/session`.
- REST: `/api/gemini` calls `generateContent` with the server key and tries the next model on errors (see [AI.md](AI.md#3-model-fallback)).

## Not integrated (yet)

- **WhatsApp Business API:** orders reach the shopkeeper inside the Munshi app, not WhatsApp.
- **Real UPI / payment gateway:** payments are claims confirmed by people.
- **SMS / email OTP.**

## MCP

Munshi does **not** use the Model Context Protocol. The agent's tools are Gemini function declarations handled inside the app (`src/agent/agent.ts`). If the tools ever need to be shared with other AI clients, `api.ts` functions could be wrapped as an MCP server, but nothing like that exists today.
