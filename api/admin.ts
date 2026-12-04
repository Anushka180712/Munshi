// POST /api/admin → checks the admin password (kept only in the server env, never in the app code).
export async function POST(req: Request): Promise<Response> {
  const pass = process.env.ADMIN_PASSWORD;
  if (!pass) return Response.json({ ok: false, error: 'ADMIN_PASSWORD is not set on the server' }, { status: 500 });
  const b = (await req.json().catch(() => ({}))) as { password?: string };
  await new Promise((r) => setTimeout(r, 400)); // slow down guessing
  if (typeof b.password !== 'string' || b.password !== pass) return Response.json({ ok: false, error: 'Wrong password' }, { status: 401 });
  return Response.json({ ok: true });
}
