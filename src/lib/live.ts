// Gemini Live API client (raw WebSocket, ephemeral token from our server).
import { brand } from '../../brand.config';
import { instructionFor, toolsFor, runTool } from '../agent/agent';
import { store, log, metric, currentRepId } from '../backend/store';
import { startMic, f32ToPcm16Base64, base64ToBytes, pcm16ToF32, decodeTo16k, Player, type MicHandle } from './audio';
import { kiranaNoise } from './speaker';
import { detectLang } from './langdetect';

// Pre-built 8 s loop of market noise (traffic, clanks, crowd babble) for "Noisy counter" mode.
let noiseLoop: Float32Array | null = null;
let noisePos = 0;
async function ensureNoise() {
  if (noiseLoop) return;
  let babble: Float32Array[] = [];
  try {
    const names: string[] = await fetch('/lab/index.json').then((r) => r.json());
    babble = await Promise.all(names.slice(0, 4).map((n) => fetch('/lab/' + n).then((r) => r.arrayBuffer()).then((b) => decodeTo16k(new Uint8Array(b)))));
  } catch {}
  noiseLoop = kiranaNoise(16000 * 8, babble);
  let p = 0;
  for (const v of noiseLoop) p += v * v;
  const g = 0.045 / Math.sqrt(p / noiseLoop.length); // ≈ busy market level
  for (let i = 0; i < noiseLoop.length; i++) noiseLoop[i] *= g;
}
export const preloadNoise = ensureNoise;

type Line = { id: string; who: 'rep' | 'munshi' | 'system'; text: string; at: number; final?: boolean };

const VOICE_RMS = 0.018;

export class LiveSession {
  ws?: WebSocket;
  mic?: MicHandle;
  player?: Player;
  micPaused = false;
  private repLine?: Line;
  private munshiLine?: Line;
  private lastVoiceAt = 0;
  private lastActiveAt = 0; // last time the rep spoke, typed or Munshi talked
  static IDLE_MS = 120_000;
  private stopAt = 0; // after the list is sent: switch the mic off once Munshi has said so
  private voiceActive = false;
  private awaitingFirstAudio = false;
  private textSentAt = 0;
  private closedByUser = false;
  get cancelled() { return this.closedByUser; }
  private startedAt = 0;
  private delivered = new Set<string>();
  private unsubEvents?: () => void;
  /** Tell Munshi about something the rep did in the app (tap, Send…). */
  appEvent(text: string) {
    if (store.get().live.status === 'live') this.sendText(`[EVENT] ${text}`, true);
  }
  /** Deliver events from any device (shopkeeper's phone, owner's dashboard) to this live session. */
  private pumpEvents = () => {
    if (store.get().live.status !== 'live') return;
    for (const e of store.get().repEvents) {
      if (e.at < this.startedAt || this.delivered.has(e.id)) continue;
      if (e.repId && e.repId !== currentRepId()) continue;
      this.delivered.add(e.id);
      this.sendEvent(e.text);
    }
  };
  level = 0; // mic level 0..1 for UI
  private rmsHist: number[] = [];
  private lastNoiseUpdate = 0;
  private warnedNoise = false;
  private langVotes: string[] = [];
  onLevel?: (mic: number) => void;

  private resumeHandle?: string;
  private passcode?: string;
  private retries = 0;
  private resuming = false;

  async start(passcode?: string, resume = false) {
    this.stopAt = 0;
    this.closedByUser = false;
    this.resuming = resume;
    if (!resume) { this.resumeHandle = undefined; this.retries = 0; }
    this.passcode = passcode;
    this.warnedNoise = false;
    this.rmsHist = [];
    this.langVotes = [];
    store.set((s) => { s.live = { status: 'connecting' }; });
    const t0 = performance.now();
    this.lastActiveAt = performance.now();
    this.pending = [];
    // Start the mic right away (in parallel with connecting), so the first words are not lost.
    const micP = startMic(this.onMic);
    micP.catch(() => {});
    const stopMicOnFail = () => { micP.then((m) => { if (this.mic !== m) m.stop(); }).catch(() => {}); };
    // A token minted in the background a moment ago makes the start instant.
    const warm = !resume && this.warm && Date.now() - this.warm.at < 90_000 && this.warm.passcode === passcode ? this.warm : undefined;
    this.warm = undefined;
    let r: { ok: boolean }, j: any;
    if (warm) { r = { ok: true }; j = warm.j; }
    else {
      const res = await fetch('/api/session', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ passcode }) }).catch(() => null);
      r = { ok: !!res?.ok }; j = res ? await res.json().catch(() => ({})) : { message: 'Network error' };
    }
    if (!r.ok) {
      stopMicOnFail();
      store.set((s) => { s.live = { status: 'error' }; });
      const err: any = new Error(j.message || j.error || 'Could not start session');
      err.code = j.error;
      throw err;
    }
    if (this.closedByUser) { stopMicOnFail(); const e: any = new Error('cancelled'); e.code = 'cancelled'; throw e; }
    log('session', 'Ephemeral token minted on server', { detail: `API key never sent to the browser · model ${j.model}`, ms: j.mintMs, ok: true });

    this.player = new Player(24000);
    this.player.onIdle = () => store.set((s) => { s.live.speaking = false; });

    const ws = new WebSocket(`${j.wsUrl}?access_token=${encodeURIComponent(j.token)}`);
    ws.binaryType = 'arraybuffer';
    this.ws = ws;

    await new Promise<void>((res, rej) => {
      const rej0 = rej; rej = (e: any) => { stopMicOnFail(); rej0(e); };
      ws.onopen = () => {
        ws.send(JSON.stringify({
          setup: {
            model: `models/${j.model}`,
            generationConfig: {
              responseModalities: ['AUDIO'],
              speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: brand.voice } } },
            },
            systemInstruction: { parts: [{ text: instructionFor() + startContext() }] },
            tools: [{ functionDeclarations: toolsFor() }],
            inputAudioTranscription: {},
            outputAudioTranscription: {},
            contextWindowCompression: { slidingWindow: {} },
            // Lets us reconnect into the same conversation if the connection drops.
            sessionResumption: this.resumeHandle ? { handle: this.resumeHandle } : {},
            // Less jumpy turn-taking in noisy shops: background clatter shouldn't count as speech.
            realtimeInputConfig: { automaticActivityDetection: { startOfSpeechSensitivity: 'START_SENSITIVITY_LOW', endOfSpeechSensitivity: 'END_SENSITIVITY_LOW', prefixPaddingMs: 120, silenceDurationMs: 600 } },
          },
        }));
      };
      ws.onmessage = (ev) => {
        const msg = this.parse(ev.data);
        if (msg?.setupComplete !== undefined) {
          const ms = performance.now() - t0;
          metric('setup', ms, 'connect');
          log('session', `Connected to Gemini Live (${j.model})`, { ms: Math.round(ms), ok: true, detail: `voice ${brand.voice} · ${toolsFor().length} tools` });
          store.set((s) => { s.live = { status: 'live', model: j.model, listening: true }; });
          ws.onmessage = (e2) => this.handle(this.parse(e2.data));
          // Words said while connecting go in now, in order.
          const buf = this.pending; this.pending = [];
          buf.forEach((b) => ws.send(JSON.stringify({ realtimeInput: { audio: { data: f32ToPcm16Base64(b), mimeType: 'audio/pcm;rate=16000' } } })));
          res();
        } else if (msg) this.handle(msg);
      };
      ws.onerror = () => rej(new Error('WebSocket error'));
      ws.onclose = (e) => {
        const wasLive = store.get().live.status === 'live';
        rej(new Error(e.reason || `closed ${e.code}`));
        this.cleanup();
        if (this.closedByUser) return;
        // Keep listening until the rep turns it off: reconnect quietly into the same conversation.
        if (wasLive && this.retries < 6) { this.reconnect(`${e.code} ${e.reason || ''}`.trim()); return; }
        log('error', 'Live session closed', { ok: false, detail: `${e.code} ${e.reason || ''}`.trim() });
        store.set((s) => { s.live = { status: 'error' }; });
      };
    });

    this.startedAt = Date.now() - 60_000; // also pick up anything that happened in the last minute
    this.unsubEvents = store.subscribe(this.pumpEvents);
    ensureNoise();

    this.mic = await micP;
    this.retries = 0;
    this.lastActiveAt = performance.now();
    const focus = store.get().shops.find((x) => x.id === store.get().focusShopId);
    if (resume) {
      // Same conversation continues; only remind Munshi if the server could not resume it.
      if (!this.resumeHandle) this.sendText(`[EVENT] The connection dropped and came back. Do NOT greet. Continue silently.${focus ? ` Shop selected: "${focus.name}" (shop_id ${focus.id}).` : ''}${store.get().activeDraftId ? ` Current list: draft_id ${store.get().activeDraftId}.` : ''}`, true);
      return;
    }
    // No greeting: Munshi stays quiet until spoken to (the app context is in the system instruction).
  }

  /** Every mic chunk: noise handling, voice activity, then send (or keep it until the connection is ready). */
  private onMic = (f: Float32Array, rawRms: number) => {
    // 1) optional simulated market noise (demo / testing)
    let out = f;
    if (store.get().settings.counterNoise && noiseLoop) {
      out = new Float32Array(f.length);
      for (let i = 0; i < f.length; i++) { out[i] = f[i] + noiseLoop[noisePos]; noisePos = (noisePos + 1) % noiseLoop.length; }
    }
    let e = 0;
    for (let i = 0; i < out.length; i++) e += out[i] * out[i];
    const rms = Math.sqrt(e / out.length);
    this.level = Math.min(1, rms * 12);
    this.onLevel?.(this.level);

    // 2) automatic noise detection: the quiet floor over the last ~3 s
    this.rmsHist.push(rms);
    if (this.rmsHist.length > 30) this.rmsHist.shift();
    const floor = [...this.rmsHist].sort((a, b) => a - b)[Math.floor(this.rmsHist.length * 0.1)] || 1e-4;
    const now = performance.now();
    if (now - this.lastNoiseUpdate > 1000 && this.rmsHist.length >= 10) {
      this.lastNoiseUpdate = now;
      const floorDb = Math.round(20 * Math.log10(floor + 1e-6));
      const level = floorDb < -52 ? 'quiet' : floorDb < -42 ? 'normal' : floorDb < -33 ? 'noisy' : 'very-noisy';
      if (store.get().noise?.level !== level) {
        store.set((s) => { s.noise = { floorDb, level }; });
        if ((level === 'noisy' || level === 'very-noisy') && !this.warnedNoise) {
          this.warnedNoise = true;
          log('session', `Noisy place detected automatically (${floorDb} dBFS floor)`, { detail: 'Noise gate on · Munshi will double-check numbers' });
          this.sendText(`[EVENT] The microphone detects a ${level.replace('-', ' ')} environment. From now on, repeat numbers back and ask only for the unclear part. Do not reply to this message.`, true);
        }
      }
    }

    // 3) voice activity on the rep's own voice (raw mic)
    const thr = Math.max(VOICE_RMS, floor * 2.2);
    if (rawRms > thr || rms > thr) { this.lastVoiceAt = now; this.lastActiveAt = now; this.voiceActive = true; }
    if (store.get().live.speaking) { this.lastActiveAt = now; if (this.stopAt) this.stopAt = Math.max(this.stopAt, now + 1200); }
    if (this.stopAt && now > this.stopAt && !store.get().live.speaking) { this.stopAt = 0; this.stop(); store.set((s) => { s.live = { status: 'idle', sent: true }; }); return; }
    // Long silence: switch the mic off to save battery and data. One tap brings it back.
    if (this.lastActiveAt && now - this.lastActiveAt > LiveSession.IDLE_MS && store.get().live.status === 'live') { this.idleStop(); return; }
    else if (this.voiceActive && now - this.lastVoiceAt > 300) { this.voiceActive = false; this.awaitingFirstAudio = true; }

    if (this.micPaused) return;
    if (store.get().live.status !== 'live' || this.ws?.readyState !== 1) { if (store.get().live.status === 'connecting') { this.pending.push(out); if (this.pending.length > 80) this.pending.shift(); } return; }
    // 4) noise gate: between words, turn the background down so it isn't transcribed as random words
    if (!this.voiceActive && rms < floor * 1.8) {
      const g = new Float32Array(out.length);
      for (let i = 0; i < out.length; i++) g[i] = out[i] * 0.15;
      out = g;
    }
    this.ws!.send(JSON.stringify({ realtimeInput: { audio: { data: f32ToPcm16Base64(out), mimeType: 'audio/pcm;rate=16000' } } }));
  };
  private pending: Float32Array[] = [];
  private warm?: { j: any; at: number; passcode?: string };
  /** Mint a session token in the background so the next tap starts at once. */
  async prewarm(passcode?: string) {
    if (store.get().live.status === 'live' || store.get().live.status === 'connecting') return;
    if (this.warm && Date.now() - this.warm.at < 80_000) return;
    try {
      const res = await fetch('/api/session', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ passcode }) });
      if (res.ok) this.warm = { j: await res.json(), at: Date.now(), passcode };
    } catch {}
  }

  private parse(d: unknown): any {
    try {
      const s = typeof d === 'string' ? d : new TextDecoder().decode(d as ArrayBuffer);
      return JSON.parse(s);
    } catch { return null; }
  }

  private pushLine(who: Line['who'], text: string) {
    const line: Line = { id: Math.random().toString(36).slice(2), who, text, at: Date.now() };
    store.set((s) => { s.transcript.push(line); if (s.transcript.length > 120) s.transcript.splice(0, s.transcript.length - 120); });
    return line;
  }
  private appendLine(line: Line, text: string) {
    line.text += text;
    const shown = line.who === 'rep' ? fixShopNames(cleanTranscript(line.text)) : cleanTranscript(line.text);
    store.set((s) => { const l = s.transcript.find((x) => x.id === line.id); if (l) l.text = shown; });
  }
  private finalise(who: 'rep' | 'munshi') {
    const line = who === 'rep' ? this.repLine : this.munshiLine;
    if (!line) return;
    const text0 = who === 'rep' ? fixShopNames(cleanTranscript(line.text)) : cleanTranscript(line.text);
    const text = /[\p{L}\p{N}]/u.test(text0) ? text0 : '';
    // Empty after cleaning (only "<noise>", "{pause}" …): drop the bubble.
    store.set((s) => { if (!text) { s.transcript = s.transcript.filter((x) => x.id !== line.id); return; } const l = s.transcript.find((x) => x.id === line.id); if (l) { l.final = true; l.text = text; } });
    if (text) log(who, text);
    if (who === 'rep' && text && store.get().settings.autoLang) this.voteLanguage(text);
    if (who === 'rep') this.repLine = undefined; else this.munshiLine = undefined;
  }

  private voteLanguage(text: string) {
    const l = detectLang(text);
    if (!l) return;
    this.langVotes.push(l);
    if (this.langVotes.length > 2) this.langVotes.shift();
    const cur = store.get().settings.lang;
    if (l !== cur && this.langVotes.length === 2 && this.langVotes.every((x) => x === l)) {
      store.set((s) => { s.settings.lang = l as any; });
      log('session', `Language detected: ${l} — app switched`, { ok: true });
    }
  }

  private async handle(m: any) {
    if (!m) return;
    if (m.serverContent) {
      const sc = m.serverContent;
      if (sc.inputTranscription?.text) {
        this.stopAt = 0; // the user is still talking: keep the mic on
        if (!this.repLine) this.repLine = this.pushLine('rep', '');
        this.appendLine(this.repLine, sc.inputTranscription.text);
      }
      if (sc.interrupted) {
        this.player?.interrupt();
        store.set((s) => { s.live.speaking = false; });
        log('interrupt', 'Barge-in: rep interrupted Munshi', { detail: 'Playback stopped instantly; Munshi is listening.' });
        this.finalise('munshi');
      }
      for (const p of sc.modelTurn?.parts || []) {
        if (p.inlineData?.data) {
          if (this.repLine) this.finalise('rep');
          if (this.awaitingFirstAudio || this.textSentAt) {
            const from = this.textSentAt || this.lastVoiceAt;
            const ms = performance.now() - from;
            if (ms > 0 && ms < 15000) metric('voice', ms, this.textSentAt ? 'text→voice' : 'voice→voice');
            this.awaitingFirstAudio = false;
            this.textSentAt = 0;
          }
          this.player?.setMuted(!!store.get().settings.muted);
          this.player?.play(pcm16ToF32(base64ToBytes(p.inlineData.data)));
          if (!store.get().live.speaking) store.set((s) => { s.live.speaking = true; });
        }
      }
      if (sc.outputTranscription?.text) {
        if (this.repLine) this.finalise('rep');
        if (!this.munshiLine) this.munshiLine = this.pushLine('munshi', '');
        this.appendLine(this.munshiLine, sc.outputTranscription.text);
      }
      if (sc.turnComplete || sc.generationComplete) this.finalise('munshi');
    }
    if (m.toolCall) {
      if (this.repLine) this.finalise('rep');
      const responses = [];
      for (const fc of m.toolCall.functionCalls || []) {
        const result = await runTool(fc.name, fc.args || {});
        responses.push({ id: fc.id, name: fc.name, response: { result } });
      }
      this.textSentAt = performance.now(); this.lastActiveAt = this.textSentAt;
      this.ws?.readyState === 1 && this.ws.send(JSON.stringify({ toolResponse: { functionResponses: responses } }));
    }
    if (m.toolCallCancellation) log('interrupt', 'Tool call cancelled (rep interrupted)', { detail: (m.toolCallCancellation.ids || []).join(', ') });
    if (m.goAway) log('session', 'Server will rotate the session soon — reconnecting seamlessly', { detail: m.goAway.timeLeft });
    if (m.sessionResumptionUpdate?.resumable && m.sessionResumptionUpdate.newHandle) this.resumeHandle = m.sessionResumptionUpdate.newHandle;
  }

  /** Send typed text (or a system [EVENT]) to Munshi. */
  sendText(text: string, silent = false) {
    if (this.ws?.readyState !== 1) return false;
    if (!silent) {
      if (text.startsWith('[EVENT]')) this.pushLine('system', text.replace('[EVENT] ', ''));
      else { this.finalise('rep'); const l = this.pushLine('rep', text); store.set((s) => { const x = s.transcript.find((y) => y.id === l.id); if (x) x.final = true; }); log('rep', text, { detail: 'typed' }); }
    }
    this.textSentAt = performance.now(); this.lastActiveAt = this.textSentAt;
    this.ws.send(JSON.stringify({ realtimeInput: { text } }));
    return true;
  }

  private sendEvent(text: string) {
    // App events go to Munshi quietly; the rep hears Munshi's short reply instead of reading a system message.
    if (!this.sendText(text, true)) log('error', 'Event could not reach Munshi (session not live)', { detail: text, ok: false });
  }

  private reconnect(why: string) {
    this.retries++;
    log('session', 'Connection dropped — reconnecting', { detail: `${why} · try ${this.retries}` });
    store.set((s) => { s.live = { status: 'connecting' }; });
    setTimeout(() => {
      if (this.closedByUser) return;
      this.start(this.passcode, true).catch(() => {
        if (this.closedByUser) return;
        if (this.retries < 6) { store.set((s) => { s.live = { status: 'live' }; }); this.cleanup(); this.reconnect('retry'); }
        else store.set((s) => { s.live = { status: 'error' }; });
      });
    }, Math.min(4000, 400 * this.retries));
  }

  /** The list went out: let Munshi finish its one-line reply, then switch the mic off. */
  stopSoon() { if (store.get().live.status === 'live') this.stopAt = performance.now() + 5000; }

  private idleStop() {
    log('session', 'Mic switched off after 2 min of silence');
    this.stop();
    store.set((s) => { s.live = { status: 'idle', idled: true }; });
  }

  stop() {
    this.closedByUser = true;
    try { this.ws?.close(1000); } catch {}
    this.cleanup();
    store.set((s) => { s.live = { status: 'idle' }; });
    log('session', 'Session ended');
  }

  private cleanup() {
    this.unsubEvents?.();
    this.unsubEvents = undefined;
    this.mic?.stop();
    this.mic = undefined;
    this.player?.close();
    this.player = undefined;
  }
}

export const live = new LiveSession();

/** What is on screen when the session starts (no greeting is sent, so it goes in the instruction). */
function startContext() {
  const s = store.get();
  const focus = s.shops.find((x) => x.id === s.focusShopId);
  return `\nAT START: Do NOT greet and do not speak first. Wait silently until spoken to.${focus ? ` The shop "${focus.name}" (shop_id ${focus.id}, ${focus.area}) is selected in the app; use it unless another is named.` : ''}${(() => {
    const d = s.drafts.find((x) => x.id === s.activeDraftId);
    if (!d || ['committed', 'cancelled'].includes(d.status)) return '';
    const shop = s.shops.find((x) => x.id === d.shopId)?.name;
    const items = d.items.map((i) => `${i.qty} ${i.unit} ${i.name}`).join(', ');
    if (d.status === 'draft') return ` The current order list is draft_id ${d.id} for ${shop} (${items}); keep adding to it.`;
    return ` The LAST ORDER you sent is draft_id ${d.id} for ${shop}: ${items} (status ${d.status}). If the user corrects it ("make it 4", "change the shop", "cancel that"), act on THIS order (prepare_entry with draft_id ${d.id} and correction true, or cancel_entry). A brand-new order is a new draft without draft_id.`;
  })()}`;
}

/** Speech-to-text often mishears shop names ("Apple Store" for "Apna Stores"). Show the user's own shop name instead:
 *  a two-word phrase whose second word matches the shop's last word (store/stores, kirana, traders) and whose
 *  first word starts like the shop's first word, or any of the shop's aliases. */
export function fixShopNames(t: string) {
  const s = store.get();
  const me = s.session?.userId;
  const mine = new Set(s.links.filter((l) => l.repId === me && l.status === 'connected').map((l) => l.shopId));
  const shops = s.shops.filter((x) => mine.has(x.id) || x.source === 'demo');
  let out = t;
  for (const sh of shops) {
    const [first, ...rest] = sh.name.split(/\s+/);
    const lastW = rest[rest.length - 1];
    if (!first || !lastW) continue;
    const stem = lastW.toLowerCase().replace(/s$/, '');
    const re = new RegExp(`\\b(${first.slice(0, 2)}[a-z]{0,5})\\s+(${stem}s?)\\b`, 'gi');
    out = out.replace(re, (m, w: string) => (w.toLowerCase() === first.toLowerCase() || similar(w, first) ? sh.name : m));
  }
  return out;
}
function similar(a: string, b: string) {
  a = a.toLowerCase(); b = b.toLowerCase();
  const d: number[][] = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length] <= Math.max(3, Math.floor(b.length / 2));
}

/** Speech-to-text sometimes writes markers like "<noise>", "<no speech>", "{pause}", "[inaudible]". Never show them. */
export function cleanTranscript(t: string) {
  return t
    // Noise heard as another language: CJK, Arabic, Cyrillic, Thai, Hebrew letters and common European filler words.
    .replace(/[\u0400-\u04FF\u0590-\u05FF\u0600-\u06FF\u0E00-\u0E7F\u3040-\u30FF\u3400-\u9FFF\uAC00-\uD7AF]+/g, ' ')
    .replace(/\b(merde|gracias|danke|merci|bonjour|obrigad[oa]|ciao|hola|untertitel\w*|sous-titres?|amara\.org|untertitelung)\b[.!?,]*/gi, ' ')
    .replace(/<[^>]{0,40}>/g, ' ').replace(/\{[^}]{0,40}\}/g, ' ').replace(/\[(?:noise|inaudible|music|silence|pause|laughter|no speech)[^\]]{0,20}\]/gi, ' ').replace(/\s{2,}/g, ' ').trim();
}
