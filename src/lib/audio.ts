// Microphone capture (→16 kHz PCM16), streaming playback (24 kHz PCM16), WAV helpers.

const WORKLET = `
class Cap extends AudioWorkletProcessor {
  constructor(){ super(); this.buf=[]; this.ratio = sampleRate/16000; this.acc=0; this.out=new Float32Array(1600); this.n=0; }
  process(inputs){
    const ch = inputs[0] && inputs[0][0];
    if (!ch) return true;
    // simple decimating resampler with averaging
    for (let i=0;i<ch.length;i++){
      this.acc += 1;
      this.sum = (this.sum||0) + ch[i]; this.cnt=(this.cnt||0)+1;
      if (this.acc >= this.ratio){ this.acc -= this.ratio; this.out[this.n++] = this.sum/this.cnt; this.sum=0; this.cnt=0;
        if (this.n===this.out.length){ this.port.postMessage(this.out.slice(0)); this.n=0; } }
    }
    return true;
  }
}
registerProcessor('cap', Cap);`;

export type MicHandle = {
  stop(): void;
  stream: MediaStream;
  ctx: AudioContext;
};

/** Starts the mic; calls onChunk with 100 ms of 16 kHz float audio. */
export async function startMic(onChunk: (f32: Float32Array, rms: number) => void): Promise<MicHandle> {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
  });
  const ctx = new AudioContext();
  const url = URL.createObjectURL(new Blob([WORKLET], { type: 'application/javascript' }));
  await ctx.audioWorklet.addModule(url);
  const src = ctx.createMediaStreamSource(stream);
  const node = new AudioWorkletNode(ctx, 'cap');
  node.port.onmessage = (e) => {
    const f = e.data as Float32Array;
    let s = 0;
    for (let i = 0; i < f.length; i++) s += f[i] * f[i];
    onChunk(f, Math.sqrt(s / f.length));
  };
  src.connect(node);
  // keep the graph alive without echoing the mic to the speakers
  const mute = ctx.createGain();
  mute.gain.value = 0;
  node.connect(mute).connect(ctx.destination);
  return {
    stream,
    ctx,
    stop() {
      try { node.disconnect(); src.disconnect(); } catch {}
      stream.getTracks().forEach((t) => t.stop());
      ctx.close();
    },
  };
}

export function f32ToPcm16Base64(f: Float32Array) {
  const b = new ArrayBuffer(f.length * 2);
  const v = new DataView(b);
  for (let i = 0; i < f.length; i++) {
    const s = Math.max(-1, Math.min(1, f[i]));
    v.setInt16(i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return bytesToBase64(new Uint8Array(b));
}

export function bytesToBase64(u: Uint8Array) {
  let s = '';
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000));
  return btoa(s);
}

export function base64ToBytes(b64: string) {
  const s = atob(b64);
  const u = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i);
  return u;
}

export function pcm16ToF32(u: Uint8Array) {
  const v = new DataView(u.buffer, u.byteOffset, u.byteLength);
  const f = new Float32Array(u.byteLength >> 1);
  for (let i = 0; i < f.length; i++) f[i] = v.getInt16(i * 2, true) / 0x8000;
  return f;
}

/** Gapless player for streamed PCM chunks. `interrupt()` stops instantly (barge-in). */
export class Player {
  ctx: AudioContext;
  analyser: AnalyserNode;
  private gain: GainNode;
  private t = 0;
  private sources = new Set<AudioBufferSourceNode>();
  onIdle?: () => void;

  constructor(rate = 24000) {
    this.ctx = new AudioContext({ sampleRate: rate });
    this.gain = this.ctx.createGain();
    this.analyser = this.ctx.createAnalyser();
    this.analyser.fftSize = 256;
    this.gain.connect(this.analyser).connect(this.ctx.destination);
  }
  setMuted(m: boolean) { this.gain.gain.value = m ? 0 : 1; }
  get playing() {
    return this.sources.size > 0;
  }
  play(f: Float32Array, rate = 24000) {
    if (this.ctx.state === 'suspended') this.ctx.resume();
    const buf = this.ctx.createBuffer(1, f.length, rate);
    buf.copyToChannel(f as Float32Array<ArrayBuffer>, 0);
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.connect(this.gain);
    const now = this.ctx.currentTime;
    if (this.t < now + 0.03) this.t = now + 0.03;
    src.start(this.t);
    this.t += buf.duration;
    this.sources.add(src);
    src.onended = () => {
      this.sources.delete(src);
      if (!this.sources.size) this.onIdle?.();
    };
  }
  interrupt() {
    this.sources.forEach((s) => { try { s.stop(); } catch {} });
    this.sources.clear();
    this.t = 0;
  }
  close() {
    this.interrupt();
    this.ctx.close();
  }
}

/** Record a short clip from the mic at 16 kHz (for voice enrolment / WhatsApp voice reply). */
export async function recordClip(maxMs: number, onLevel?: (rms: number) => void, signal?: AbortSignal): Promise<Float32Array> {
  const parts: Float32Array[] = [];
  const mic = await startMic((f, rms) => { parts.push(f); onLevel?.(rms); });
  await new Promise<void>((res) => {
    const t = setTimeout(res, maxMs);
    signal?.addEventListener('abort', () => { clearTimeout(t); res(); });
  });
  mic.stop();
  const n = parts.reduce((a, p) => a + p.length, 0);
  const out = new Float32Array(n);
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

export function wavFromF32(f: Float32Array, rate = 16000) {
  const b = new ArrayBuffer(44 + f.length * 2);
  const v = new DataView(b);
  const w = (o: number, s: string) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  w(0, 'RIFF'); v.setUint32(4, 36 + f.length * 2, true); w(8, 'WAVE'); w(12, 'fmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, rate, true);
  v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, f.length * 2, true);
  for (let i = 0; i < f.length; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, f[i])) * 0x7fff, true);
  return new Uint8Array(b);
}

/** Decode a WAV (PCM16) or any browser-decodable audio to mono Float32 at 16 kHz. */
export async function decodeTo16k(bytes: Uint8Array): Promise<Float32Array> {
  const ctx = new OfflineAudioContext(1, 1, 16000);
  const buf = await ctx.decodeAudioData(bytes.slice().buffer);
  const len = Math.ceil(buf.duration * 16000);
  const off = new OfflineAudioContext(1, len, 16000);
  const src = off.createBufferSource();
  src.buffer = buf;
  src.connect(off.destination);
  src.start();
  const r = await off.startRendering();
  return r.getChannelData(0).slice();
}

export async function playF32(f: Float32Array, rate = 16000, signal?: AbortSignal) {
  if (signal?.aborted) return;
  const ctx = new AudioContext();
  const b = ctx.createBuffer(1, f.length, rate);
  b.copyToChannel(f as Float32Array<ArrayBuffer>, 0);
  const s = ctx.createBufferSource();
  s.buffer = b;
  s.connect(ctx.destination);
  s.start();
  await new Promise((r) => { s.onended = r; signal?.addEventListener('abort', () => { try { s.stop(); } catch { /* already ended */ } r(null); }); });
  ctx.close();
}
