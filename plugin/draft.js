import { call, ready } from './plugin-calls.js';

let parts = [];
export const setDraftParts = list => { parts = list; };
export const readDraft = () => Object.assign({}, ...parts.map(p => p.read()));
export const applyDraft = d => Promise.all(parts.map(p => p.apply?.(d)));

let draftTimer = 0, lastDraft = '';

function flushDraft() {
  clearTimeout(draftTimer); draftTimer = 0;
  if (!ready) return;
  const draft = readDraft(), json = JSON.stringify(draft);
  if (json === lastDraft) return;
  lastDraft = json;
  call('saveDraft', draft);
}
export function touch() { if (ready) draftTimer ||= setTimeout(flushDraft, 300); }
for (const type of ['input', 'change', 'click', 'keyup', 'focusout']) document.addEventListener(type, touch, true);
document.addEventListener('visibilitychange', () => { if (document.hidden) flushDraft(); });
addEventListener('pagehide', () => flushDraft());
