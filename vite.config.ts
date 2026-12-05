import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import fs from 'node:fs';

/** Free local "database" for `npm run dev`: every browser and phone that opens this server shares one copy
 *  of the books (kept in .munshi-sync.json). On Vercel, Firebase does this job instead. */
function localSync(): Plugin {
  const FILE = '.munshi-sync-v9.json'; // new file = fresh data (old .munshi-sync.json is ignored)
  let docs: Record<string, { json: string; by: string; at: number; mode?: string }> = {};
  try { docs = JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch {}
  let t: NodeJS.Timeout | undefined;
  const save = () => { clearTimeout(t); t = setTimeout(() => fs.writeFile(FILE, JSON.stringify(docs), () => {}), 300); };
  return {
    name: 'local-sync',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        if (!req.url?.startsWith('/__sync')) return next();
        res.setHeader('content-type', 'application/json');
        res.setHeader('cache-control', 'no-store');
        if (req.method === 'POST') {
          const chunks: Buffer[] = [];
          for await (const c of req) chunks.push(c as Buffer);
          const { key, doc } = JSON.parse(Buffer.concat(chunks).toString() || '{}');
          if (key && doc) { doc.at = Math.max(Date.now(), (docs[key]?.at || 0) + 1); docs[key] = doc; save(); }
          return res.end(JSON.stringify({ ok: true, at: doc?.at }));
        }
        const since = Number(new URL(req.url, 'http://x').searchParams.get('since') || 0);
        const out: typeof docs = {};
        for (const [k, d] of Object.entries(docs)) if (d.at > since) out[k] = d;
        res.end(JSON.stringify({ docs: out, now: Date.now() }));
      });
    },
  };
}

/** Runs the /api/*.ts serverless functions locally during `npm run dev`, exactly like Vercel does. */
function localApi(): Plugin {
  return {
    name: 'local-api',
    configureServer(server) {
      Object.assign(process.env, loadEnv('development', process.cwd(), ''));
      server.middlewares.use(async (req, res, next) => {
        const url = new URL(req.url || '/', 'http://localhost');
        if (!url.pathname.startsWith('/api/')) return next();
        try {
          const mod = await server.ssrLoadModule(`/api/${url.pathname.slice(5)}.ts`);
          const handler = mod[req.method || 'GET'];
          if (!handler) { res.statusCode = 405; return res.end(); }
          const chunks: Buffer[] = [];
          for await (const c of req) chunks.push(c as Buffer);
          const request = new Request(url, {
            method: req.method,
            headers: req.headers as Record<string, string>,
            body: ['GET', 'HEAD'].includes(req.method || '') ? undefined : Buffer.concat(chunks),
          });
          const response: Response = await handler(request);
          res.statusCode = response.status;
          response.headers.forEach((v, k) => res.setHeader(k, v));
          res.end(Buffer.from(await response.arrayBuffer()));
        } catch (e) {
          console.error(e);
          res.statusCode = 500;
          res.end(JSON.stringify({ error: String(e) }));
        }
      });
    },
  };
}

export default defineConfig({ plugins: [react(), localApi(), localSync()], server: { host: true } });
