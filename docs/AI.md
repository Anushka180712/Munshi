# AI in Munshi

All AI runs on the **Google Gemini API** (free tier). The API key never reaches the browser.

## 1. Gemini Live: the voice clerk

- **Client:** `src/lib/live.ts`, a raw WebSocket to `BidiGenerateContentConstrained`.
- **Auth:** the browser asks `/api/session` for an **ephemeral token** (single use, valid 30 min, must start within 2 min). If `DEMO_PASSCODE` is set, the passcode is checked first.
- **Model:** `LIVE_MODEL` (default `gemini-3.8-live`), native audio in and out.
- **Audio:** mic captured at 16 kHz PCM, playback at 24 kHz. If the malik talks over Munshi, playback stops (barge-in).
- **Function calling:** 12 tools, see [AGENTS.md](AGENTS.md).
- **Resilience:** session resumption handles; on a dropped socket or `goAway`, it reconnects quietly into the same conversation (up to 6 tries).
- **Mic etiquette:** the mic turns off by itself after **2 min of silence** (`IDLE_MS`), and about **5 s after an order is sent**, once Munshi finishes speaking (`stopSoon()`).
- **Language:** Munshi replies in the speaker's language. `src/lib/langdetect.ts` reads the live transcript (script + Hinglish word counts) so the app labels can follow too.

## 2. Text tasks: `/api/gemini`

One endpoint, `task` picks the job. Each task returns JSON (schema-constrained where useful).

| Task | Input | Output | Where used |
|---|---|---|---|
| `reply-intent` | Shopkeeper's spoken reply (audio) | yes / no / unclear + transcript | Voice "haan" confirmation |
| `shop-reply` | Shopkeeper's typed/voice note on an order | `qty_changes`, unavailable items, summary | "60 nahi, 40 ho payega" → updates the order |
| `voice-order` | Audio clip | Order lines | Server task only; not wired in the current UI |
| `transcribe` | Audio clip | Text | Offline voice notes, chat voice notes |
| `vision` | Photo of a diary page or bill | Line items | Camera scan |
| `summary` | Today's orders and payments | Short text | Malik's "today's summary" |
| `tts` | Text | Audio | Speaks the summary |
| `route` | Planned stops | Spoken-style briefing | Route briefing in the console |
| `command` | Malik's or shopkeeper's spoken command + list of on-screen items and allowed actions | transcript, action, item ids, reply | Mic bar for malik (approve, reject, final OK, pay cash) and shopkeeper (payment received / not, link requests) |
| `translate-ui` | App labels | Labels in another language | Languages without built-in strings |

## 3. Model fallback

Model lists come from env (`TEXT_MODELS`, `TTS_MODELS`) with built-in defaults appended:

- **TEXT:** gemini-3.8-flash, 3.6-flash, 3.5-flash, 3.7-flash, 3.5-flash-lite, 3.1-flash-lite
- **FAST tasks** (intent, small JSON) try the lite models first.
- **TTS:** gemini-3.8-flash-tts, 3.8-flash-lite-tts, 3.1-flash-tts-preview

If a model is busy, out of quota or missing, the next one is tried. A `RETIRED` filter skips old model names even if an old `.env.local` still lists them. The error shown to the user is the first real (non-404) error.

## 4. On-device: voice match

`src/lib/speaker.ts` makes an MFCC voiceprint of the shopkeeper's one-time sample and scores a later "haan" with a cosine score normalised against a background model (`src/lib/ubm.ts`). No audio leaves the phone for matching. The Voice lab screen (`VoiceLab.tsx`) measures it with added counter noise. Honest numbers: about 12 % equal-error rate clean and about 23 % at 10 dB noise, so voice is only a **second** factor next to the tap, time and GPS stamp. Upgrade path: swap `embed()` for a neural speaker embedding.

## 5. Guardrails

- The model can **propose**; only `api.ts` can **write**. `commit_entry` is refused unless the draft is `confirmed` or the malik accepted the shop's change. Every block is logged to the timeline.
- Prices always come from the shop's own `catalog` or the product list, never from the model.
- Credit limit is only a heads-up; the malik decides.
- Items not in the price list become **special requests** for the shopkeeper instead of being refused or invented.
