import { $ } from '../look/elements.js';
import { analyze, analyzed, clearBpmKey, startBpmKey } from '../bpm-key/bpm-key.js';
import { readDraft } from '../plugin/draft.js';
import { beat, locked, phase, setBeat, setPhase } from '../plugin/phase.js';
import { call } from '../plugin/plugin-calls.js';
import { clock, drawWave, loadSound, setPlaying, showPeaks } from '../waveform/waveform.js';
import { refresh } from '../window/refresh.js';

let beforeExport = null;
export const beatDraft = { read: () => ({ beatId: beat?.id ?? '', analyzed }) };
export const beforeDraft = { read: () => (phase === 'exporting' ? { beatId: beforeExport.beatId } : {}) };
export function drawExport() {
  const waiting = phase === 'waiting';
  $('export').textContent = phase === 'exporting' ? 'Exporting…' : waiting ? 'Cancel' : 'Export your beat';
  $('file').textContent = waiting ? 'Press Ctrl+R and export' : beat ? beat.name : 'New beat';
  $('file').title = beat ? $('file').textContent : '';
  $('file').className = beat || waiting ? 'named' : '';
  $('length').textContent = clock(beat?.secs ?? 0);
}
function startBeat(next) {
  setPlaying(false);
  if (!next) setWaiting(false);
  setBeat(next); showPeaks();
  loadSound(next);
  if (!next) clearBpmKey();
  $('error').textContent = '';
  refresh(); drawWave();
}
$('remove').onclick = () => { startBeat(null); call('removeBeat'); $('export').focus(); };
function setWaiting(on) {
  if (on === (phase === 'waiting')) return;
  call('arm', on);
  setPhase(on ? 'waiting' : 'idle');
}
$('export').onclick = () => {
  const next = phase !== 'waiting';
  setWaiting(next);
  if (next) call('exportKey');
};
export function beginExport({ name = 'New beat', secs = 0 }, goBackTo = readDraft()) {
  beforeExport = goBackTo;
  startBeat({ name, secs });
  setPhase('exporting');
}
export function onExporting(data) {
  if (phase !== 'exporting') beginExport(data);
  beat.secs = data.secs; showPeaks(data.peaks);
  $('length').textContent = clock(beat.secs);
  drawWave();
}
export function onBeat({ beat: next }) {
  if (!next || (phase !== 'exporting' && beat?.id === next.id)) return;
  if (phase !== 'exporting') beginExport(next);
  setPhase('idle');
  setBeat(next); showPeaks(next.peaks);
  loadSound(next);
  startBpmKey(next);
  refresh(); drawWave();
  if (document.activeElement === document.body) $('export').focus();
  analyze(next);
}
export function showBeat(next) {
  setBeat(next || null); showPeaks(next?.peaks);
  loadSound(beat);
  refresh(); drawWave();
}
export function onPhase({ phase: next }) {
  if (locked()) return;
  if (next === 'exporting') beginExport({});
  else setPhase(next === 'waiting' ? 'waiting' : 'idle');
}
export async function onExportFailed({ error }) {
  if (phase === 'exporting') {
    const state = await call('getState');
    if (phase !== 'exporting') return;
    setPhase('idle');
    showBeat(state.beat);
  } else setPhase('idle');
  $('error').textContent = error;
}
