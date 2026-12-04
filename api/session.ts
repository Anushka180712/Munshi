// POST /api/session → mints a short-lived, single-use Gemini Live token.
// The real API key never leaves the server.
const LIVE_MODEL = process.env.LIVE_MODEL || 'gemini-3.8-live';

export async function POST(req: Request): Promise<Response> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) return Response.json({ error: 'GEMINI_API_KEY is not set on the server' }, { status: 500 });

  const body = (await req.json().catch(() => ({}))) as { passcode?: string };
  const pass = process.env.DEMO_PASSCODE;
  if (pass && body.passcode !== pass) return Response.json({ error: 'passcode', message: 'Wrong passcode' }, { status: 401 });

  const now = Date.now();
  const t0 = performance.now();
  const r = await fetch('https://generativelanguage.googleapis.com/v1beta/auth_tokens', {
    method: 'POST',
    headers: { 'x-goog-api-key': key, 'content-type': 'application/json' },
    body: JSON.stringify({
      uses: 1,
      expireTime: new Date(now + 30 * 60_000).toISOString(),
      newSessionExpireTime: new Date(now + 2 * 60_000).toISOString(),
      // Single use, must be opened within 2 minutes, dies after 30. (We don't lock the setup here,
      // because a locked setup would override the client's tools + system instruction.)
    }),
  });
  const data = (await r.json().catch(() => ({}))) as { name?: string; error?: { message?: string } };
  if (!r.ok || !data.name) {
    return Response.json({ error: 'token', message: data.error?.message || `Token request failed (${r.status})` }, { status: 502 });
  }
  return Response.json({
    token: data.name,
    model: LIVE_MODEL,
    wsUrl:
      'wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained',
    mintMs: Math.round(performance.now() - t0),
    passcodeRequired: !!pass,
  });
}

export async function GET(): Promise<Response> {
  return Response.json({ ok: true, keyConfigured: !!process.env.GEMINI_API_KEY, passcodeRequired: !!process.env.DEMO_PASSCODE, model: LIVE_MODEL });
}
