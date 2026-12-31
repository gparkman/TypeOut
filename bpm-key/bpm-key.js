import { $ } from '../look/elements.js';
import { beat } from '../plugin/phase.js';
import { sound } from '../waveform/waveform.js';
import { refresh } from '../window/refresh.js';
import { KEYS, cleanBpmPaste, detectBpm, detectKey, stripBpmLabel } from './detect.js';

$('key').prepend(...KEYS.map(k => new Option(k.label, k.value)));
$('key').value = '';
let bpmCustom = false, keyCustom = false;
export let analyzed = false;
export const bpmKeyDraft = {
  read: () => ({ bpm: $('bpm').value, bpmCustom, key: $('key').value, keyCustom }),
  apply(d) { ({ bpmCustom, keyCustom, analyzed } = d); $('bpm').value = d.bpm; $('key').value = d.key; },
};
export function clearBpmKey() { $('bpm').value = $('key').value = ''; bpmCustom = keyCustom = false; }
export function startBpmKey(next) {
  analyzed = false;
  if (!bpmCustom) $('bpm').value = next.bpm ? String(Math.min(300, next.bpm)) : '';
  if (!keyCustom) $('key').value = '';
}
async function hear(want) {
  const blob = sound;
  if (!blob || !(want.bpm || want.key)) return {};
  try {
    const decoded = await new OfflineAudioContext(1, 1, 44100).decodeAudioData(await (await blob).arrayBuffer());
    const mono = new Float32Array(decoded.length);
    for (let c = 0; c < decoded.numberOfChannels; c++) decoded.getChannelData(c).forEach((v, i) => { mono[i] += v / decoded.numberOfChannels; });
    await new Promise(done => setTimeout(done, 50));
    return { bpm: want.bpm ? detectBpm(mono, decoded.sampleRate) : 0, key: want.key ? detectKey(mono, decoded.sampleRate) : '' };
  } catch { return {}; }
}
export async function analyze(of) {
  const heard = await hear({ bpm: !bpmCustom && !of.bpm, key: !keyCustom });
  if (beat !== of) return;
  if (!bpmCustom && !of.bpm) $('bpm').value = heard.bpm ? String(heard.bpm) : '';
  if (!keyCustom) $('key').value = heard.key || '';
  analyzed = true;
  refresh();
}
$('key').oninput = () => { keyCustom = true; refresh(); };
$('bpm').onpaste = e => {
  const text = e.clipboardData?.getData('text');
  if (!text) return;
  e.preventDefault();
  const { value, selectionStart: from, selectionEnd: to } = $('bpm');
  const inserted = cleanBpmPaste(text);
  const next = cleanBpmPaste(value.slice(0, from) + stripBpmLabel(text) + value.slice(to));
  if (next === null) return;
  const caret = inserted !== null ? Math.min(next.length, from + inserted.length) : next.length;
  $('bpm').value = next;
  bpmCustom = true;
  $('bpm').setSelectionRange(caret, caret);
  refresh();
};
$('bpm').oninput = () => { if (Number($('bpm').value) > 300) $('bpm').value = '300'; bpmCustom = true; refresh(); };
$('bpm').onbeforeinput = e => {
  if (e.inputType === 'insertFromPaste' || !/\D/.test(e.data ?? '')) return;
  e.preventDefault();
  const digits = (e.data ?? '').replace(/\D/g, '');
  if (!digits) return;
  const { value, selectionStart: from, selectionEnd: to } = $('bpm');
  const next = (value.slice(0, from) + digits + value.slice(to)).slice(0, 3);
  $('bpm').value = Number(next) > 300 ? '300' : next;
  const caret = Math.min($('bpm').value.length, from + digits.length);
  $('bpm').setSelectionRange(caret, caret);
  bpmCustom = true;
  refresh();
};
