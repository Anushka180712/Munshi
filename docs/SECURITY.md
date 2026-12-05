# Authentication and security

Munshi is a **hackathon prototype**. This page says what is protected today and what a production version must add.

## Login

- Sign up and log in with a 10-digit mobile number or an email, plus a 4-digit **OTP**.
- **Prototype:** the OTP is generated in the browser and shown on screen (and filled in) so the demo never blocks. No SMS or email is sent. Production needs a real OTP provider, for example Firebase Phone Auth.
- Roles: `owner` (malik) and `shop` (shopkeeper). Old `rep` accounts are sent back to the login page. The session is stored on the device (`session` in local state). Logout is in the header.
- **Admin:** the password is sent to `/api/admin`, which compares it with `ADMIN_PASSWORD` on the server (with a short delay against guessing). The password is never in the code or the bundle.

## Who sees what

Each role's screens filter data to that person: a malik sees their own orders and linked shops, a shopkeeper sees orders for their shop and the maliks they connected with. Orders need a **connected link** (both sides said yes), and a shopkeeper can **remove or block** a rep.

**Prototype limit:** filtering is done in the app. All shared data sits in one store (or one Firestore workspace), so a technical user could read it. Production needs Firestore security rules (or a backend) that check `request.auth` against `repId`, `shopId` and `ownerId`.

## API key

- `GEMINI_API_KEY` lives only in `.env.local` (git-ignored) or Vercel env.
- The browser gets a **single-use ephemeral token** from `/api/session` for Gemini Live, valid for 30 minutes and only for starting a session within 2 minutes.
- Text, vision and TTS calls go through `/api/gemini`, so the key is never sent to the client.
- Optional `DEMO_PASSCODE` stops strangers from using the free quota on a public link.

## Order safety

- `commit_entry` is blocked unless the shopkeeper confirmed (tap, voice haan or note) and, if quantities changed, the malik accepted.
- Every order passes the malik first.
- Each confirmation stores time, GPS distance and, for voice, the speaker score. Blocked actions are logged to the timeline.
- Voice match runs on the device; only a number vector is stored, not audio.

## Payments

UPI is a **mock**: the malik presses Pay, which opens a demo sheet with a real `upi://pay` deep link and QR to the shopkeeper's UPI ID. "Paid" is only a claim until the shopkeeper presses **Received** (or **Not received**). No money moves through Munshi.

## Data at rest

- Browser localStorage (per device).
- Dev: `.munshi-sync.json` on the developer's machine (git-ignored).
- Production: Firestore.

## Before production

Real OTP, Firestore rules per role, rate limits on `/api/*`, HTTPS only, data retention and deletion on request, and a privacy notice for voice data.
