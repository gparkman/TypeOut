import { $, icon } from '../look/elements.js';
import { beat } from '../plugin/phase.js';

let peaks = new Array(200).fill(0), at = 0, playing = 0;
export function showPeaks(next = new Array(200).fill(0)) { peaks = next; at = 0; }
const waveform = WaveSurfer.create({
  container: $('wave'), height: 62, waveColor: '#6f6f6f', progressColor: '#fff', cursorColor: '#fff',
  cursorWidth: 2, barWidth: 3, barGap: 3, barRadius: 2, interact: false, normalize: true
});
let drawnPeaks;
export const clock = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
export function drawWave() {
  $('seek').value = at; $('seek').ariaValueText = clock(at);
  if (drawnPeaks !== peaks && waveform.replacePeaks([peaks], beat?.secs || 1)) drawnPeaks = peaks;
  waveform.setTime(at);
}

const audio = new Audio();
let url = '', loads = 0;
export let sound = null;
export function loadSound(next) {
  const mine = ++loads;
  audio.pause(); audio.removeAttribute('src'); audio.load();
  if (url) URL.revokeObjectURL(url);
  url = '';
  sound = next?.audio ? fetch(next.audio).then(r => { if (!r.ok) throw Error(r.status); return r.blob(); }) : null;
  sound?.then(blob => {
    if (mine !== loads) return;
    audio.src = url = URL.createObjectURL(blob);
    if (playing) { audio.currentTime = at; audio.play().catch(() => {}); }
  }, () => { if (mine === loads) $('error').textContent = 'Couldn’t open the beat’s sound'; });
}
export function setPlaying(on) {
  clearInterval(playing); playing = 0;
  if (on && !beat) return;
  if (on) {
    if (beat.secs <= 0) { at = 0; on = false; drawWave(); }
    else {
      if (at >= beat.secs) { at = 0; drawWave(); }
      playing = setInterval(() => {
        if (!beat) return setPlaying(false);
        if (url) at = audio.currentTime;
        if (at >= beat.secs || audio.ended) { at = 0; setPlaying(false); }
        drawWave();
      }, 100);
    }
  }
  $('play').replaceChildren(icon(on ? 'pause' : 'play'), on ? 'Pause' : 'Play');
  if (!on) audio.pause();
  else if (url) { audio.currentTime = at; audio.play().catch(() => {}); }
}
$('play').onclick = () => setPlaying(!playing);
$('seek').onmousedown = e => { if (!e.ctrlKey && (e.button === 0 || e.button === 2)) { e.preventDefault(); $('seek').focus({ focusVisible: false }); } };
$('seek').oninput = () => { at = Number($('seek').value); if (url) audio.currentTime = at; drawWave(); };
$('seek').onclick = e => { if (e.ctrlKey) return; at = 0; setPlaying(true); drawWave(); };
$('seek').onkeydown = e => {
  if (beat && (e.key === ' ' || e.key === 'Enter')) {
    e.preventDefault();
    setPlaying(!playing);
  }
};
$('seek').oncontextmenu = e => {
  e.preventDefault();
  if (e.button !== 2 || $('seek').disabled) return;
  const r = $('seek').getBoundingClientRect();
  at = r.width ? Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * beat.secs : 0;
  setPlaying(true); drawWave();
};
export function drawPlayer() {
  $('play').hidden = $('remove').hidden = $('seek').hidden = !beat;
  $('seek').max = beat?.secs ?? 0;
}
drawWave();
setPlaying(false);
