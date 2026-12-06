// POST /api/gemini  { task: 'reply-intent' | 'summary' | 'tts', ... }
// One endpoint for all non-realtime Gemini calls. Key stays on the server.
// Retired models (Google turned them off for new keys) are skipped even if an old .env still lists them.
const RETIRED = /^gemini-(1\.|2\.0|2\.5-flash$|2\.5-flash-preview-tts$|2\.5-flash-lite$)/;
const list = (env: string | undefined, defaults: string) =>
  Array.from(new Set([...(env || '').split(','), ...defaults.split(',')].map((x) => x.trim()).filter((x) => x && !RETIRED.test(x))));
const TEXT_MODELS = list(process.env.TEXT_MODELS, 'gemini-3.8-flash,gemini-3.6-flash,gemini-3.5-flash,gemini-3.7-flash,gemini-3.5-flash-lite,gemini-3.1-flash-lite');
// Short yes/no tasks: try the fast lite models first.
const FAST_MODELS = list(process.env.FAST_MODELS, 'gemini-3.5-flash-lite,gemini-3.1-flash-lite,gemini-flash-lite-latest,gemini-3.6-flash').concat(TEXT_MODELS);
// Each TTS model has its own small free daily quota, so we fall back through several.
const TTS_MODELS = list(process.env.TTS_MODELS, 'gemini-3.8-flash-tts,gemini-3.8-flash-lite-tts,gemini-3.1-flash-tts-preview');
const TTS_MODEL = TTS_MODELS[0];
const BASE = 'https://generativelanguage.googleapis.com/v1beta/models';

type Part = { text?: string; inlineData?: { mimeType: string; data: string } };

async function generate(key: string, model: string, body: unknown) {
  const r = await fetch(`${BASE}/${model}:generateContent`, {
    method: 'POST',
    headers: { 'x-goog-api-key': key, 'content-type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15_000),
  });
  const j = (await r.json().catch(() => ({}))) as any;
  if (!r.ok) throw Object.assign(new Error(j?.error?.message || `HTTP ${r.status}`), { status: r.status });
  return j;
}

/** Try each text model in order; skip ones that are overloaded (503/429). */
async function generateWithFallback(key: string, body: unknown, models = TEXT_MODELS) {
  let last: any;
  for (const m of models) {
    try {
      const j = await generate(key, m, body);
      return { j, model: m };
    } catch (e: any) {
      if (!last || e.status !== 404) last = e;
      // overloaded / rate-limited / slow → try the next model
      if (e.status && ![429, 500, 503, 504, 404].includes(e.status)) break;
    }
  }
  throw last;
}

const textOf = (j: any) => (j?.candidates?.[0]?.content?.parts || []).map((p: Part) => p.text || '').join('');

async function tts(key: string, text: string, voice: string) {
  let last: any;
  for (const model of TTS_MODELS) {
    try {
      const j = await generate(key, model, {
        contents: [{ parts: [{ text }] }],
        generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } } } },
      });
      const p = (j?.candidates?.[0]?.content?.parts || []).find((x: Part) => x.inlineData);
      if (!p) throw new Error('No audio returned');
      return { audio: p.inlineData.data as string, mimeType: p.inlineData.mimeType as string, ttsModel: model };
    } catch (e: any) {
      last = e;
    }
  }
  throw last;
}

export async function POST(req: Request): Promise<Response> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) return Response.json({ error: 'GEMINI_API_KEY is not set on the server' }, { status: 500 });
  const t0 = performance.now();
  const b = (await req.json().catch(() => ({}))) as any;
  const ms = () => Math.round(performance.now() - t0);

  try {
    if (b.task === 'reply-intent') {
      // Shopkeeper's WhatsApp voice reply → transcript + yes/no intent
      const { j, model } = await generateWithFallback(key, {
        contents: [
          {
            parts: [
              { inlineData: { mimeType: b.mimeType || 'audio/wav', data: b.audio } },
              {
                text:
                  `A shopkeeper in India was sent this order on WhatsApp to confirm:\n"${b.summary || ''}"\n` +
                  'This audio is the shopkeeper\'s voice reply (Hindi / English / Hinglish, maybe noisy). ' +
                  'Transcribe it exactly (Roman script) and decide if they CONFIRM (yes), REJECT (no), or it is UNCLEAR. ' +
                  'If they reject, put what they say is wrong in "issue".',
              },
            ],
          },
        ],
        generationConfig: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: 'OBJECT',
            properties: {
              transcript: { type: 'STRING' },
              intent: { type: 'STRING', enum: ['yes', 'no', 'unclear'] },
              confidence: { type: 'NUMBER' },
              issue: { type: 'STRING' },
            },
            required: ['transcript', 'intent', 'confidence'],
          },
        },
      }, FAST_MODELS);
      return Response.json({ ...JSON.parse(textOf(j) || '{}'), model, ms: ms() });
    }

    if (b.task === 'summary') {
      const { j, model } = await generateWithFallback(key, {
        contents: [
          {
            parts: [
              {
                text:
                  `You are Munshi, the voice clerk of ${b.company}. Write the 8 PM spoken summary for the owner, ${b.owner}. ` +
                  (b.lang === 'english' ? 'Speak in warm, plain Indian English (no Hindi words; say "rupees", not "rupaye"), max 60 words, short sentences, like a trusted munshi talking. Do not greet. ' : 'Speak in warm, natural Hinglish (Roman script), max 60 words, short sentences, like a trusted munshi talking. ') +
                  'Use the numbers in data.totals exactly as given; never add up amounts yourself. ' +
                  'Cover: total orders and value, which shops, what the owner paid to shops (paidToShops, confirmed by the shopkeeper) and what is still to pay, anything pending/rejected/flagged, and one smart suggestion (stock, credit risk). The owner PAYS shops, never say cash was collected from shops. ' +
                  'Use ONLY facts from the data below; never invent shops, amounts or plans. ' +
                  'No markdown, no bullet points, numbers in Indian style (e.g. 12,500).\n\nToday\'s data (JSON):\n' +
                  JSON.stringify(b.data),
              },
            ],
          },
        ],
      }, FAST_MODELS);
      const text = textOf(j).trim();
      const genMs = ms();
      // Text first: the app shows it at once and asks for the voice separately (task 'tts'), so nothing waits on audio.
      if (b.textOnly) return Response.json({ text, model, genMs, ms: ms() });
      let audio: { audio: string; mimeType: string; ttsModel: string } | null = null;
      let ttsError: string | undefined;
      try {
        audio = await tts(key, text, b.voice || 'Kore');
      } catch (e: any) {
        ttsError = e.message;
      }
      return Response.json({ text, model, ttsModel: TTS_MODEL, genMs, ms: ms(), ...(audio || {}), ttsError: ttsError ? 'Gemini voice quota used up for today' : undefined });
    }

    if (b.task === 'tts') {
      try {
        const audio = await tts(key, String(b.text || '').slice(0, 1500), b.voice || 'Kore');
        return Response.json({ ...audio, ms: ms() });
      } catch (e: any) {
        return Response.json({ ttsError: 'Gemini voice quota used up for today', detail: e.message }, { status: 200 });
      }
    }

    if (b.task === 'vision') {
      // Photo of a handwritten diary page / bill / shelf → structured order
      const { j, model } = await generateWithFallback(key, {
        contents: [
          {
            parts: [
              { inlineData: { mimeType: b.mimeType || 'image/jpeg', data: b.image } },
              {
                text:
                  'This is a photo taken by a field sales rep in India: a handwritten order diary page, a bill, or a shop shelf. ' +
                  'Extract the order exactly as written (Hindi/English/Hinglish, any script). Quantities are in peti (cartons) unless written otherwise. ' +
                  'If it is a shelf photo, list products that look low/empty as suggested items with qty 0. Do not invent anything you cannot read; put doubts in "unclear".',
              },
            ],
          },
        ],
        generationConfig: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: 'OBJECT',
            properties: {
              kind: { type: 'STRING', enum: ['diary', 'bill', 'shelf', 'other'] },
              shop: { type: 'STRING' },
              items: { type: 'ARRAY', items: { type: 'OBJECT', properties: { product: { type: 'STRING' }, qty_peti: { type: 'NUMBER' } }, required: ['product'] } },
              payment_amount: { type: 'NUMBER' },
              payment_mode: { type: 'STRING' },
              next_visit: { type: 'STRING' },
              unclear: { type: 'STRING' },
            },
            required: ['kind', 'items'],
          },
        },
      }, FAST_MODELS);
      return Response.json({ ...JSON.parse(textOf(j) || '{}'), model, ms: ms() });
    }

    if (b.task === 'voice-order') {
      // Voice note recorded OFFLINE, synced later → transcript + order summary
      const { j, model } = await generateWithFallback(key, {
        contents: [{ parts: [
          { inlineData: { mimeType: b.mimeType || 'audio/wav', data: b.audio } },
          { text: 'A field sales rep in India recorded this voice note at a kirana shop while offline (Hindi/English/Hinglish or another Indian language, maybe noisy). Transcribe it in Roman script and summarise the order in one line: shop, items with peti quantities, payment received, next visit. Do not invent anything; mark unclear parts.' },
        ] }],
        generationConfig: {
          responseMimeType: 'application/json',
          responseSchema: { type: 'OBJECT', properties: { transcript: { type: 'STRING' }, order_summary: { type: 'STRING' }, unclear: { type: 'STRING' } }, required: ['transcript', 'order_summary'] },
        },
      }, FAST_MODELS);
      return Response.json({ ...JSON.parse(textOf(j) || '{}'), model, ms: ms() });
    }

    if (b.task === 'shop-reply') {
      // Shopkeeper says / types what they can't supply ("tel aur chai nahi hai") → which list items to untick.
      const list = (b.items || []).map((i: any) => `${i.sku}: ${i.name}`).join('\n');
      const parts: any[] = [];
      if (b.audio) parts.push({ inlineData: { mimeType: b.mimeType || 'audio/webm', data: b.audio } });
      parts.push({ text:
        `An Indian shopkeeper is checking an order list from a sales rep. ${b.audio ? 'Listen to their voice message' : `Their typed message: "${b.text}"`}. ` +
        'People mix languages (Hindi, English, Marathi…). Find which of these list items they say they do NOT have / cannot supply / want removed ("nahi hai", "khatam", "hata do", "tick hata do", "untick"). ' +
        'If they say they can only take/give a different quantity ("40 hi ho payega", "sirf do peti", "only 3 boxes"), put it in qty_changes with that number for the item they mean (if only one item is on the list, it is that item). ' +
        'Only use SKUs from the list. Also give the exact transcript (their own words and language mix) and a very short note for the rep (max 8 words, same language), or empty if nothing else was said.\nList:\n' + list });
      const { j, model } = await generateWithFallback(key, {
        contents: [{ parts }],
        generationConfig: { responseMimeType: 'application/json', responseSchema: { type: 'OBJECT', properties: { transcript: { type: 'STRING' }, unavailable_skus: { type: 'ARRAY', items: { type: 'STRING' } }, qty_changes: { type: 'ARRAY', items: { type: 'OBJECT', properties: { sku: { type: 'STRING' }, qty: { type: 'NUMBER' } }, required: ['sku', 'qty'] } }, note: { type: 'STRING' } }, required: ['transcript', 'unavailable_skus'] } },
      }, FAST_MODELS);
      return Response.json({ ...JSON.parse(textOf(j) || '{}'), model, ms: ms() });
    }

    if (b.task === 'transcribe') {
      // Shopkeeper's short voice message to the rep → text, in the words and language they used.
      const { j, model } = await generateWithFallback(key, {
        contents: [{ parts: [
          { inlineData: { mimeType: b.mimeType || 'audio/webm', data: b.audio } },
          { text: 'Transcribe this short voice message from an Indian shopkeeper to a sales rep exactly as spoken. People mix languages (Hindi, English, Marathi, etc.); keep their words and mix, write Hindi/Marathi words in the script they would usually type (Roman is fine). No translation, no extra words. If nothing clear was said, return an empty string.' },
        ] }],
        generationConfig: { responseMimeType: 'application/json', responseSchema: { type: 'OBJECT', properties: { text: { type: 'STRING' } }, required: ['text'] } },
      }, FAST_MODELS);
      return Response.json({ ...JSON.parse(textOf(j) || '{}'), model, ms: ms() });
    }

    if (b.task === 'command') {
      // Malik / shopkeeper speaks a command → which on-screen action, for which items.
      const actions = (b.actions || []) as { id: string; desc: string }[];
      const items = (b.items || []) as { id: string; label: string }[];
      const { j, model } = await generateWithFallback(key, {
        contents: [{ parts: [
          { inlineData: { mimeType: b.mimeType || 'audio/wav', data: b.audio } },
          { text:
            `This is a ${b.role === 'shop' ? 'shopkeeper' : 'distributor owner (malik)'} in India speaking to the Munshi app (Hindi / English / Hinglish, maybe noisy).\n` +
            'Transcribe it (Roman script), then pick the ONE action they want from this list, or "none":\n' +
            actions.map((a) => `- ${a.id}: ${a.desc}`).join('\n') +
            '\nItems on screen (use their ids in "ids"; match by shop name, rep name, amount; empty ids means all when they say "sab/all"):\n' +
            (items.length ? items.map((i) => `- ${i.id}: ${i.label}`).join('\n') : '(none)') +
            '\nAlso write "reply": one short line in the same language mix that says what you will do, or asks to repeat.' },
        ] }],
        generationConfig: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: 'OBJECT',
            properties: {
              transcript: { type: 'STRING' },
              action: { type: 'STRING', enum: [...actions.map((a) => a.id), 'none'] },
              ids: { type: 'ARRAY', items: { type: 'STRING' } },
              all: { type: 'BOOLEAN' },
              reply: { type: 'STRING' },
            },
            required: ['transcript', 'action', 'reply'],
          },
        },
      }, FAST_MODELS);
      return Response.json({ ...JSON.parse(textOf(j) || '{}'), model, ms: ms() });
    }

    if (b.task === 'translate-ui') {
      // Translate the app's labels once per language (cached on the phone).
      const { j, model } = await generateWithFallback(key, {
        contents: [{ parts: [{ text:
          `Translate these mobile-app UI labels for Indian kirana shopkeepers and sales reps into ${b.lang} (native script, simple everyday words people actually use; keep words like OTP, UPI, Munshi, peti as is). ` +
          'Return a JSON object with exactly the same keys.\n' + JSON.stringify(b.strings) }] }],
        generationConfig: { responseMimeType: 'application/json' },
      });
      return Response.json({ strings: JSON.parse(textOf(j) || '{}'), model, ms: ms() });
    }

    if (b.task === 'route') {
      const { j, model } = await generateWithFallback(key, {
        contents: [{ parts: [{ text:
          `You are Munshi, voice clerk of ${b.company}. Explain tomorrow's visit plan to the rep ${b.rep} in warm, short Hinglish (max 60 words, Roman script, no markdown). ` +
          'Keep the given order, give the main reason for each stop, and one tip (what to carry or collect). Use ONLY these facts:\n' + JSON.stringify(b.plan) }] }],
      });
      return Response.json({ text: textOf(j).trim(), model, ms: ms() });
    }

    if (b.task === 'tts') {
      const a = await tts(key, String(b.text || '').slice(0, 400), b.voice || 'Kore');
      return Response.json({ ...a, ms: ms() });
    }

    return Response.json({ error: 'unknown task' }, { status: 400 });
  } catch (e: any) {
    return Response.json({ error: e.message || 'Gemini call failed' }, { status: 502 });
  }
}
