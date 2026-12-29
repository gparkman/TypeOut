import { refresh } from '../window/refresh.js';

export let phase = 'idle', beat = null;
export const setBeat = next => { beat = next; };
export const locked = () => phase === 'exporting';
export function setPhase(next) {
  const was = locked();
  phase = next;
  if (locked() !== was) setControlsLocked(!was);
  refresh();
}
function setControlsLocked(on) {
  document.querySelectorAll('button, input, select, textarea').forEach(n => { n.disabled = on; });
}
