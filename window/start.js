import { $ } from '../look/elements.js';
import { wireLabels } from '../look/boxes.js';
import { analyze, bpmKeyDraft } from '../bpm-key/bpm-key.js';
import { beatDraft, beforeDraft, beginExport, drawExport, onBeat, onExportFailed, onExporting, onPhase, showBeat } from '../export/export.js';
import { applyDraft, setDraftParts, touch } from '../plugin/draft.js';
import { setPhase } from '../plugin/phase.js';
import { call, onPluginEvent, setReady } from '../plugin/plugin-calls.js';
import { drawPlayer } from '../waveform/waveform.js';
import { refresh, setRefreshSteps } from './refresh.js';
import './shortcuts.js';

setRefreshSteps([touch, drawExport, drawPlayer]);
setDraftParts([beatDraft, bpmKeyDraft, beforeDraft]);

onPluginEvent('phase', onPhase);
onPluginEvent('exporting', onExporting);
onPluginEvent('beat', onBeat);
onPluginEvent('exportFailed', onExportFailed);

wireLabels();
refresh();
const show = () => { setReady(); $('app').removeAttribute('style'); };
// inert ends first, or resume could not focus Export your beat
call('getState').finally(() => { $('app').inert = false; }).then(resume).then(show, e => { console.error(e); show(); });

function resume(state) {
  const d = state.draft, next = state.beat;
  const painted = d ? applyDraft(d) : null;
  setReady();
  if (state.phase === 'exporting') beginExport({}, d ?? undefined);
  else if (next && d?.beatId === next.id) {
    showBeat(next);
    if (!d.analyzed) analyze(next);
  } else if (next) onBeat({ beat: next });
  if (state.phase === 'waiting') setPhase('waiting');
  touch();
  return painted;
}
