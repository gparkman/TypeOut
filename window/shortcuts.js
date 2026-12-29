import { call } from '../plugin/plugin-calls.js';

addEventListener('keydown', e => {
  const key = e.key.toLowerCase(), ctrl = e.ctrlKey || (e.metaKey && !e.altKey);
  if (ctrl && !e.altKey && key === 'r' && !e.shiftKey && !e.repeat) call('exportKey');
  if ((ctrl && ['r', 'p', 'f', 'g', 'j', 'o', 's', 'u', '+', '-', '=', '0', ...(e.altKey ? [] : ['h', 'd', '_'])].includes(key))
    || ['F3', 'F5', 'F7', 'BrowserBack', 'BrowserForward', 'BrowserRefresh'].includes(e.key)
    || (e.altKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight'))) e.preventDefault();
}, true);
addEventListener('wheel', e => { if (e.ctrlKey) e.preventDefault(); }, { passive: false, capture: true });
for (const type of ['mousedown', 'mouseup']) addEventListener(type, e => { if (e.button > 2) e.preventDefault(); }, true);
addEventListener('contextmenu', e => e.preventDefault(), true);
