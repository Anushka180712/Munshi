// Gemini Live API client (raw WebSocket, ephemeral token from our server).
import { brand } from '../../brand.config';
import { systemInstruction, toolDeclarations, runTool } from '../agent/agent';
import { store, log, metric } from '../backend/store';
import { startMic, f32ToPcm16Base64, base64ToBytes, pcm16ToF32, decodeTo16k, Player, type MicHandle } from './audio';
import { kiranaNoise } from './speaker';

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
  private voiceActive = false;
  private awaitingFirstAudio = false;
  private textSentAt = 0;
  private closedByUser = false;
  private onEvent = (e: Event) => this.sendEvent((e as CustomEvent<string>).detail);
  level = 0; // mic level 0..1 for UI
  onLevel?: (mic: number) => void;

  async start(passcode?: string) {
    this.closedByUser = false;
    store.set((s) => { s.live = { status: 'connecting' }; });
    const t0 = performance.now();
    const r = await fetch('/api/session', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ passcode }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) {
      store.set((s) => { s.live = { status: 'error' }; });
      const err: any = new Error(j.message || j.error || 'Could not start session');
      err.code = j.error;
      throw err;
    }
    log('session', 'Ephemeral token minted on server', { detail: `API key never sent to the browser · model ${j.model}`, ms: j.mintMs, ok: true });

    this.player = new Player(24000);
    this.player.onIdle = () => store.set((s) => { s.live.speaking = false; });

    const ws = new WebSocket(`${j.wsUrl}?access_token=${encodeURIComponent(j.token)}`);
    ws.binaryType = 'arraybuffer';
    this.ws = ws;

    await new Promise<void>((res, rej) => {
      ws.onopen = () => {
        ws.send(JSON.stringify({
          setup: {
            model: `models/${j.model}`,
            generationConfig: {
              responseModalities: ['AUDIO'],
              speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: brand.voice } } },
            },
            systemInstruction: { parts: [{ text: systemInstruction() }] },
            tools: [{ functionDeclarations: toolDeclarations }],
            inputAudioTranscription: {},
            outputAudioTranscription: {},
            contextWindowCompression: { slidingWindow: {} },
          },
        }));
      };
      ws.onmessage = (ev) => {
        const msg = this.parse(ev.data);
        if (msg?.setupComplete !== undefined) {
          const ms = performance.now() - t0;
          metric('setup', ms, 'connect');
          log('session', `Connected to Gemini Live (${j.model})`, { ms: Math.round(ms), ok: true, detail: `voice ${brand.voice} · ${toolDeclarations.length} tools` });
          store.set((s) => { s.live = { status: 'live', model: j.model, listening: true }; });
          ws.onmessage = (e2) => this.handle(this.parse(e2.data));
          res();
        } else if (msg) this.handle(msg);
      };
      ws.onerror = () => rej(new Error('WebSocket error'));
      ws.onclose = (e) => {
        if (!this.closedByUser) {
          log('error', 'Live session closed', { ok: false, detail: `${e.code} ${e.reason || ''}`.trim() });
          store.set((s) => { s.live = { status: e.code === 1000 ? 'idle' : 'error' }; });
        }
        rej(new Error(e.reason || `closed ${e.code}`));
        this.cleanup();
      };
    });

    window.addEventListener('munshi:event', this.onEvent);
    ensureNoise();

    this.mic = await startMic((f, rms) => {
      this.level = Math.min(1, rms * 12);
      this.onLevel?.(this.level);
      const now = performance.now();
      if (rms > VOICE_RMS) { this.lastVoiceAt = now; if (!this.voiceActive) { this.voiceActive = true; } }
      else if (this.voiceActive && now - this.lastVoiceAt > 300) { this.voiceActive = false; this.awaitingFirstAudio = true; }
      if (this.micPaused || this.ws?.readyState !== 1) return;
      let out = f;
      if (store.get().settings.counterNoise && noiseLoop) {
        out = new Float32Array(f.length);
        for (let i = 0; i < f.length; i++) { out[i] = f[i] + noiseLoop[noisePos]; noisePos = (noisePos + 1) % noiseLoop.length; }
      }
      this.ws.send(JSON.stringify({ realtimeInput: { audio: { data: f32ToPcm16Base64(out), mimeType: 'audio/pcm;rate=16000' } } }));
    });
    // Kick off the greeting
    this.sendText('[EVENT] Session started. Greet the rep.', true);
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
    store.set((s) => { const l = s.transcript.find((x) => x.id === line.id); if (l) l.text = line.text; });
  }
  private finalise(who: 'rep' | 'munshi') {
    const line = who === 'rep' ? this.repLine : this.munshiLine;
    if (!line) return;
    const text = line.text.trim();
    store.set((s) => { const l = s.transcript.find((x) => x.id === line.id); if (l) { l.final = true; l.text = text; } });
    if (text) log(who, text);
    if (who === 'rep') this.repLine = undefined; else this.munshiLine = undefined;
  }

  private async handle(m: any) {
    if (!m) return;
    if (m.serverContent) {
      const sc = m.serverContent;
      if (sc.inputTranscription?.text) {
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
      this.textSentAt = performance.now();
      this.ws?.readyState === 1 && this.ws.send(JSON.stringify({ toolResponse: { functionResponses: responses } }));
    }
    if (m.toolCallCancellation) log('interrupt', 'Tool call cancelled (rep interrupted)', { detail: (m.toolCallCancellation.ids || []).join(', ') });
    if (m.goAway) log('session', 'Server will rotate the session soon', { detail: m.goAway.timeLeft });
  }

  /** Send typed text (or a system [EVENT]) to Munshi. */
  sendText(text: string, silent = false) {
    if (this.ws?.readyState !== 1) return false;
    if (!silent) {
      if (text.startsWith('[EVENT]')) this.pushLine('system', text.replace('[EVENT] ', ''));
      else { this.finalise('rep'); const l = this.pushLine('rep', text); store.set((s) => { const x = s.transcript.find((y) => y.id === l.id); if (x) x.final = true; }); log('rep', text, { detail: 'typed' }); }
    }
    this.textSentAt = performance.now();
    this.ws.send(JSON.stringify({ realtimeInput: { text } }));
    return true;
  }

  private sendEvent(text: string) {
    if (!this.sendText(text)) log('error', 'Event could not reach Munshi (session not live)', { detail: text, ok: false });
  }

  stop() {
    this.closedByUser = true;
    try { this.ws?.close(1000); } catch {}
    this.cleanup();
    store.set((s) => { s.live = { status: 'idle' }; });
    log('session', 'Session ended');
  }

  private cleanup() {
    window.removeEventListener('munshi:event', this.onEvent);
    this.mic?.stop();
    this.mic = undefined;
    this.player?.close();
    this.player = undefined;
  }
}

export const live = new LiveSession();
