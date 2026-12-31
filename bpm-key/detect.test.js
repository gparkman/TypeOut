const assert = require('node:assert/strict');
const c = require('./detect.js');

function beat(bpm, chords, rate = 11025, seconds = 60) {
  const out = new Float32Array(rate * seconds), step = 60 / bpm / 2;
  for (let i = 0; i < out.length; i++) {
    const at = i / rate, n = Math.floor(at / step), dt = at - n * step;
    for (const m of chords[Math.floor(n / 8) % chords.length]) out[i] += 0.08 * Math.sin(2 * Math.PI * 440 * 2 ** ((m - 69) / 12) * at);
    if (n % 4 === 0) out[i] += 0.8 * Math.exp(-dt * 30) * Math.sin(2 * Math.PI * 55 * dt);
    out[i] += (n % 8 === 4 ? 0.5 : 0.12) * Math.exp(-dt * 50) * Math.sin(i * i * 12.9898);
  }
  return out;
}
const minor = m => [[m, m + 3, m + 7], [m + 8, m + 12, m + 15], [m + 5, m + 8, m + 12], [m, m + 3, m + 7]];
for (const [bpm, root, key] of [[152, 61, 'C# minor'], [140, 57, 'A minor'], [97, 65, 'F minor'], [171, 62, 'D minor']]) {
  const audio = beat(bpm, minor(root));
  assert.equal(c.detectBpm(audio, 11025), bpm);
  assert.equal(c.detectKey(audio, 11025), key);
}
assert.equal(c.detectBpm(new Float32Array(11025 * 20), 11025), null);
assert.equal(c.detectKey(new Float32Array(11025 * 20), 11025), null);
for (const note of ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']) for (const mode of ['major', 'minor']) assert(c.KEYS.some(k => k.value === `${note} ${mode}`), note);
assert.equal(c.KEYS.find(k => k.value === 'C# minor').label, 'C\u266fm');
assert.equal(c.KEYS.map(k => k.label).join(' '), 'A♭m A♭M Am AM A♯m A♯M B♭m B♭M Bm BM C♭M Cm CM C♯m C♯M D♭m D♭M Dm DM D♯m D♯M E♭m E♭M Em EM Fm FM F♯m F♯M G♭M Gm GM G♯m G♯M');
assert.deepEqual([' 140 ', '140 BPM', '140bpm', '999', 'abc'].map(c.cleanBpmPaste), ['140', '140', '140', '300', null]);
assert.deepEqual(['BPM: 140', 'bpm:140', 'BPM 140', 'BPM: 999', 'BPM: abc'].map(c.cleanBpmPaste), ['140', '140', '140', '300', null]);
assert.deepEqual(['140,5', '1,234', '1,23'].map(c.cleanBpmPaste), [null, '300', null]);
for (const rate of [44100, 48000]) {
  const b44 = beat(140, minor(57), rate, 20);
  b44[123] = NaN;
  assert.equal(c.detectBpm(b44, rate), 140);
  assert.equal(c.detectKey(b44, rate), 'A minor');
  assert.equal(c.detectKey(new Float32Array(rate * 10).fill(0.5), rate), null);
}
assert.equal(c.detectBpm(new Float32Array(1000), 50), null);
{
  const noise = new Float32Array(44100 * 15);
  let seed = 12345;
  for (let i = 0; i < noise.length; i++) { seed = (seed * 1664525 + 1013904223) >>> 0; noise[i] = seed / 0xffffffff - 0.5; }
  assert.equal(c.detectBpm(noise, 44100), null);
  const impulse = new Float32Array(44100 * 15);
  impulse[10000] = 1;
  assert.equal(c.detectBpm(impulse, 44100), null);
  const sine = new Float32Array(44100 * 15);
  for (let i = 0; i < sine.length; i++) sine[i] = 0.5 * Math.sin(2 * Math.PI * 440 * i / 44100);
  assert.equal(c.detectBpm(sine, 44100), null);
}
