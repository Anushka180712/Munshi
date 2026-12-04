// Prototype speaker verification: MFCC voiceprint + background-normalised cosine score.
// Runs fully on-device (no audio leaves the phone for matching).
// Production upgrade path: swap `embed()` for a neural speaker embedding (ECAPA-TDNN / x-vector) — same API.

const SR = 16000;
const FRAME = 400; // 25 ms
const HOP = 160; // 10 ms
const NFFT = 512;
const NMEL = 40;
const NCEP = 20; // c0..c19, c0 dropped

function melFilterbank() {
  const hz2mel = (h: number) => 2595 * Math.log10(1 + h / 700);
  const mel2hz = (m: number) => 700 * (10 ** (m / 2595) - 1);
  const lo = hz2mel(60), hi = hz2mel(7600);
  const pts = Array.from({ length: NMEL + 2 }, (_, i) => mel2hz(lo + ((hi - lo) * i) / (NMEL + 1)));
  const bins = pts.map((h) => Math.floor(((NFFT + 1) * h) / SR));
  const fb: Float32Array[] = [];
  for (let m = 1; m <= NMEL; m++) {
    const f = new Float32Array(NFFT / 2 + 1);
    for (let k = bins[m - 1]; k < bins[m]; k++) f[k] = (k - bins[m - 1]) / Math.max(1, bins[m] - bins[m - 1]);
    for (let k = bins[m]; k < bins[m + 1]; k++) f[k] = (bins[m + 1] - k) / Math.max(1, bins[m + 1] - bins[m]);
    fb.push(f);
  }
  return fb;
}
const FB = melFilterbank();
const HAMM = Float32Array.from({ length: FRAME }, (_, n) => 0.54 - 0.46 * Math.cos((2 * Math.PI * n) / (FRAME - 1)));
const DCT = Array.from({ length: NCEP }, (_, k) => Float32Array.from({ length: NMEL }, (_, n) => Math.cos((Math.PI * k * (n + 0.5)) / NMEL)));

function fftMag(re: Float32Array): Float32Array {
  const n = NFFT;
  const r = new Float32Array(n), im = new Float32Array(n);
  r.set(re);
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [r[i], r[j]] = [r[j], r[i]]; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const a = i + k, b = a + len / 2;
        const tr = r[b] * cr - im[b] * ci, ti = r[b] * ci + im[b] * cr;
        r[b] = r[a] - tr; im[b] = im[a] - ti; r[a] += tr; im[a] += ti;
        const ncr = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = ncr;
      }
    }
  }
  const out = new Float32Array(n / 2 + 1);
  for (let k = 0; k <= n / 2; k++) out[k] = r[k] * r[k] + im[k] * im[k];
  return out;
}

/** MFCC frames for voiced parts of the clip, with spectral-subtraction denoising (helps at noisy counters). */
export function mfccFrames(x: Float32Array, denoise = true): number[][] {
  const pre = new Float32Array(x.length);
  for (let i = 1; i < x.length; i++) pre[i] = x[i] - 0.97 * x[i - 1];
  const specs: Float32Array[] = [];
  const es: number[] = [];
  const buf = new Float32Array(NFFT);
  for (let s = 0; s + FRAME <= pre.length; s += HOP) {
    let e = 0;
    for (let i = 0; i < FRAME; i++) { const v = pre[s + i] * HAMM[i]; buf[i] = v; e += v * v; }
    buf.fill(0, FRAME);
    specs.push(fftMag(buf));
    es.push(10 * Math.log10(e + 1e-12));
  }
  if (!specs.length) return [];
  const sorted = [...es].sort((a, b) => a - b);
  const floor = sorted[Math.floor(sorted.length * 0.1)];
  const peak = sorted[Math.floor(sorted.length * 0.98)];
  // noise spectrum = average of the quietest 15% frames
  const K = specs[0].length;
  const noise = new Float32Array(K);
  if (denoise) {
    const qcut = sorted[Math.floor(sorted.length * 0.15)];
    let n = 0;
    specs.forEach((p, i) => { if (es[i] <= qcut) { n++; for (let k = 0; k < K; k++) noise[k] += p[k]; } });
    if (n) for (let k = 0; k < K; k++) noise[k] /= n;
  }
  const thr = Math.max(floor + 8, peak - 30);
  const out: number[][] = [];
  specs.forEach((p, i) => {
    if (es[i] <= thr) return;
    const clean = denoise ? p.map((v, k) => Math.max(v - 1.5 * noise[k], 0.02 * v)) : p;
    const logmel = FB.map((f) => { let a = 0; for (let k = 0; k < K; k++) a += f[k] * clean[k]; return Math.log(a + 1e-10); });
    const c = DCT.map((d) => { let a = 0; for (let n = 0; n < NMEL; n++) a += d[n] * logmel[n]; return a; });
    out.push(c.slice(1));
  });
  return out;
}

export function voicedSeconds(x: Float32Array) {
  return (mfccFrames(x).length * HOP) / SR;
}

/** Voiceprint = per-coefficient mean & std of voiced MFCC frames. */
export function embed(x: Float32Array): number[] {
  const fr = mfccFrames(x);
  const d = NCEP - 1;
  const mean = new Array(d).fill(0), sd = new Array(d).fill(0);
  if (!fr.length) return [...mean, ...sd];
  fr.forEach((c) => c.forEach((v, i) => (mean[i] += v / fr.length)));
  fr.forEach((c) => c.forEach((v, i) => (sd[i] += (v - mean[i]) ** 2 / fr.length)));
  return [...mean, ...sd.map(Math.sqrt)];
}

// Background model (average voice) — calibrated offline on a set of different voices.
// Scores measure how a voice differs from "average" in the same direction as the enrolled voice.
import { UBM_MEAN, UBM_STD } from './ubm';

function normalise(v: number[]) {
  return v.map((x, i) => (x - UBM_MEAN[i]) / (UBM_STD[i] || 1));
}

/** Similarity in [0,1]: 1 = same voice. */
export function score(a: number[], b: number[]) {
  const A = normalise(a), B = normalise(b);
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < A.length; i++) { dot += A[i] * B[i]; na += A[i] * A[i]; nb += B[i] * B[i]; }
  const cos = dot / (Math.sqrt(na * nb) || 1);
  return Math.max(0, Math.min(1, (cos + 1) / 2));
}

// ───────── noisy kirana counter simulation ─────────
/** Mix noise into speech at a target SNR (dB). */
export function mixAtSnr(speech: Float32Array, noise: Float32Array, snrDb: number) {
  const ps = speech.reduce((a, v) => a + v * v, 0) / speech.length;
  let pn = 0;
  for (let i = 0; i < speech.length; i++) { const v = noise[i % noise.length]; pn += v * v; }
  pn /= speech.length;
  const g = Math.sqrt(ps / (pn * 10 ** (snrDb / 10) || 1));
  const out = new Float32Array(speech.length);
  for (let i = 0; i < speech.length; i++) out[i] = speech[i] + g * noise[i % noise.length];
  return out;
}

/** Synthetic market noise: pink noise + traffic rumble + clanks + optional crowd babble. */
export function kiranaNoise(len: number, babble?: Float32Array[]) {
  const out = new Float32Array(len);
  let b0 = 0, b1 = 0, b2 = 0, rumble = 0;
  let seed = 12345;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff) * 2 - 1;
  for (let i = 0; i < len; i++) {
    const w = rnd();
    b0 = 0.99765 * b0 + w * 0.099; b1 = 0.963 * b1 + w * 0.2965; b2 = 0.57 * b2 + w * 1.0526;
    rumble = 0.995 * rumble + 0.005 * rnd();
    out[i] = (b0 + b1 + b2 + w * 0.1848) * 0.08 + rumble * 2.5;
  }
  // steel utensil clanks / scooter horn blips
  for (let k = 0; k < len / 16000; k++) {
    const at = Math.floor(Math.abs(rnd()) * len), f = 900 + Math.abs(rnd()) * 2500;
    for (let i = 0; i < 2400 && at + i < len; i++) out[at + i] += Math.sin((2 * Math.PI * f * i) / 16000) * Math.exp(-i / 500) * 0.4;
  }
  if (babble?.length) {
    babble.forEach((bb, j) => {
      const off = Math.floor(j * 3000);
      for (let i = 0; i < len; i++) out[i] += 0.35 * bb[(i + off) % bb.length];
    });
  }
  return out;
}

/** Rough signal-to-noise estimate (dB): loud speech frames vs the quiet floor. */
export function estimateSnr(x: Float32Array) {
  const e: number[] = [];
  for (let s = 0; s + FRAME <= x.length; s += HOP) {
    let a = 0;
    for (let i = 0; i < FRAME; i++) a += x[s + i] * x[s + i];
    e.push(10 * Math.log10(a / FRAME + 1e-12));
  }
  if (e.length < 10) return 0;
  e.sort((a, b) => a - b);
  return Math.round(e[Math.floor(e.length * 0.9)] - e[Math.floor(e.length * 0.1)]);
}
