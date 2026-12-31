export const stripBpmLabel = typed => typed.trim().replace(/^bpm\s*:?\s*/i, '').replace(/\s*bpm$/i, '');
export function cleanBpmPaste(typed) {
  const raw = stripBpmLabel(typed).replace(/\s+/g, '');
  if (/^\d{1,3}(,\d{3})+$/.test(raw)) return String(Math.min(300, Number(raw.replace(/,/g, ''))));
  return /^\d+$/.test(raw) ? String(Math.min(300, Number(raw))) : null;
}

const BEATS = [0.25, 0.5, 1, 2, 4, 8, 16];
// shortcut: only answers 90 to 179, so a slower beat comes back doubled
export function detectBpm(samples, rate) {
  if (!samples?.length || !Number.isFinite(rate) || rate < 200) return null;
  const hop = Math.round(rate / 200), fps = rate / hop;
  const span = Math.min(samples.length, Math.floor(rate * 90)), from = Math.floor((samples.length - span) / 2);
  const n = Math.floor(span / hop), onset = new Float32Array(n);
  const brightScale = (rate / 11025) ** 2;
  let lastFull = 0, lastBright = 0, mean = 0;
  for (let i = 0; i < n; i++) {
    let full = 0, bright = 0;
    const base = from + i * hop;
    for (let j = Math.max(1, base); j < base + hop; j++) {
      const cur = Number.isFinite(samples[j]) ? samples[j] : 0;
      const prev = Number.isFinite(samples[j - 1]) ? samples[j - 1] : 0;
      full += cur ** 2;
      bright += (cur - prev) ** 2;
    }
    full = Math.log(1e-4 + full / hop); bright = Math.log(1e-4 + (bright * brightScale) / hop);
    onset[i] = i ? Math.max(0, full - lastFull) + Math.max(0, bright - lastBright) : 0;
    lastFull = full; lastBright = bright;
    mean += onset[i] / n;
  }
  if (n < fps * 8 || mean < 1e-4) return null;
  for (let i = 0; i < n; i++) onset[i] -= mean;
  for (let pass = 0; pass < 3; pass++) {
    let before = onset[0];
    for (let i = 1; i < n - 1; i++) {
      const here = onset[i];
      onset[i] = (before + 2 * here + onset[i + 1]) / 4;
      before = here;
    }
  }
  const corr = new Float32Array(Math.min(n - 1, Math.ceil(16 * 60 * fps / 90) + 2));
  for (let lag = 1; lag < corr.length; lag++) {
    let sum = 0;
    for (let i = lag; i < n; i++) sum += onset[i] * onset[i - lag];
    corr[lag] = sum / (n - lag);
  }
  let energy = 0;
  for (let i = 0; i < n; i++) energy += onset[i] * onset[i];
  const zeroLag = energy / n;
  if (!(zeroLag > 2e-3)) return null;
  let best = null, top = -Infinity;
  for (let bpm = 90; bpm < 180; bpm++) {
    let score = 0, terms = 0;
    for (const beats of BEATS) {
      const lag = beats * 60 * fps / bpm, i = Math.floor(lag);
      if (i + 1 < corr.length) { score += corr[i] + (corr[i + 1] - corr[i]) * (lag - i); terms++; }
    }
    const norm = terms ? score / terms : -Infinity;
    if (norm > top) { top = norm; best = bpm; }
  }
  return top > zeroLag * 0.12 ? best : null;
}

const NOTES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const PROFILES = {
  major: [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88],
  minor: [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17],
};

export const KEYS = ['Ab', 'A', 'A#', 'Bb', 'B', 'Cb', 'C', 'C#', 'Db', 'D', 'D#', 'Eb', 'E', 'F', 'F#', 'Gb', 'G', 'G#'].flatMap(n => [['m', 'minor'], ['M', 'major']]
  .filter(([short]) => !['Cbm', 'Gbm'].includes(n + short))
  .map(([short, long]) => ({ label: n.replace('#', '\u266f').replace(/b$/, '\u266d') + short, value: `${n} ${long}` })));
export function detectKey(samples, rate) {
  if (!samples?.length || !Number.isFinite(rate) || rate < 1000) return null;
  const step = Math.max(1, Math.round(rate / 11025)), effRate = rate / step;
  const effLen = Math.floor(samples.length / step), size = 8192;
  const windows = Math.min(60, Math.floor(effLen / size));
  if (windows < 1) return null;
  const hann = new Float32Array(size);
  for (let i = 0; i < size; i++) hann[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / size);
  const coefs = Array.from({ length: 48 }, (_, k) => 2 * Math.cos(2 * Math.PI * 440 * 2 ** ((k + 36 - 69) / 12) / effRate));
  const chroma = new Array(12).fill(0), frame = new Float32Array(size);
  for (let w = 0; w < windows; w++) {
    const start = Math.floor(w * (effLen - size) / Math.max(1, windows - 1));
    let dc = 0;
    for (let i = 0; i < size; i++) {
      let sum = 0;
      const base = (start + i) * step;
      for (let s = 0; s < step; s++) { const v = samples[base + s]; sum += Number.isFinite(v) ? v : 0; }
      const avg = sum / step;
      frame[i] = avg;
      dc += avg;
    }
    dc /= size;
    for (let i = 0; i < size; i++) frame[i] = (frame[i] - dc) * hann[i];
    for (let k = 0; k < 48; k++) {
      const coef = coefs[k];
      let a = 0, b = 0;
      for (let i = 0; i < size; i++) {
        const c = frame[i] + coef * a - b;
        b = a; a = c;
      }
      chroma[(k + 36) % 12] += Math.sqrt(Math.max(0, a * a + b * b - coef * a * b));
    }
  }
  const mean = chroma.reduce((x, y) => x + y, 0) / 12;
  const spread = Math.hypot(...chroma.map(c => c - mean));
  if (!(spread >= 1e-6)) return null;
  let best = null, top = -Infinity;
  for (const [mode, profile] of Object.entries(PROFILES)) {
    const pm = profile.reduce((x, y) => x + y, 0) / 12, ps = Math.hypot(...profile.map(p => p - pm));
    for (let root = 0; root < 12; root++) {
      const r = profile.reduce((s, p, i) => s + (p - pm) * (chroma[(root + i) % 12] - mean), 0) / (ps * spread);
      if (r > top) { top = r; best = `${NOTES[root]} ${mode}`; }
    }
  }
  return best;
}
