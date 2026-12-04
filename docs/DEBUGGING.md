# Debugging

## Quick checks

| Symptom | Look at | Fix |
|---|---|---|
| Order sent but other browser doesn't see it | Sync dot in the header; `syncStatus` | In dev, both browsers must use the same `npm run dev` server. On real phones, set `VITE_FIREBASE_CONFIG`. |
| "models/gemini-x is no longer available" | `.env.local` `TEXT_MODELS` / `TTS_MODELS` | Delete those lines (defaults are used) and restart the dev server |
| Voice doesn't start | Browser console; `/api/session` response | Check `GEMINI_API_KEY`, mic permission, `localhost` or HTTPS, `DEMO_PASSCODE` |
| Old screens after an update | Service worker cache | Hard refresh, or DevTools → Application → Service workers → Unregister. Bump `CACHE` in `public/sw.js` on release. |
| Wrong or stale data | localStorage `munshi-state-v8`, `.munshi-sync.json` | See "Fresh start" below |
| Location far off | Accuracy shown in Find shops | Press Refresh outdoors, or "Fix on map" |
| Admin login fails | `/api/admin` | Set `ADMIN_PASSWORD` and restart |
| "Send" says malik needed | Rep's My malik tab | Rep must join a malik (accepted) before ordering |

## Fresh start (dev)

1. Stop `npm run dev`.
2. Delete `.munshi-sync.json` in the project folder. The server loads it on start, so delete it **before** starting.
3. Start `npm run dev`.
4. In each browser: DevTools → Application → Local storage → delete `munshi-state-v8` (or "Clear site data").

## Logs

- **Admin console** (Admin switch): timeline of tool calls, guards that blocked a commit, latency metrics.
- **Browser console:** Live session messages (connect, reconnect, `goAway`), sync errors.
- **Dev server terminal:** `/api/*` errors, including which Gemini model failed and why.

## Useful in DevTools

```js
JSON.parse(localStorage.getItem('munshi-state-v8')).drafts   // orders on this device
fetch('/__sync?since=0').then(r => r.json())                  // what the dev sync server holds
```
