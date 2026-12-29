import { $ } from '../look/elements.js';
import { beginExport, drawExport, onBeat, onExportFailed, onExporting, onPhase, showBeat } from '../export/export.js';
import { setPhase } from '../plugin/phase.js';
import { call, onPluginEvent, setReady } from '../plugin/plugin-calls.js';
import { drawPlayer } from '../waveform/waveform.js';
import { refresh, setRefreshSteps } from './refresh.js';
import './shortcuts.js';

setRefreshSteps([drawExport, drawPlayer]);

onPluginEvent('phase', onPhase);
onPluginEvent('exporting', onExporting);
onPluginEvent('beat', onBeat);
onPluginEvent('exportFailed', onExportFailed);

refresh();
const show = () => { setReady(); $('app').removeAttribute('style'); };
call('getState').finally(() => { $('app').inert = false; }).then(resume).then(show, e => { console.error(e); show(); });

function resume(state) {
  const next = state.beat;
  setReady();
  if (state.phase === 'exporting') beginExport({});
  else if (next) showBeat(next);
  if (state.phase === 'waiting') setPhase('waiting');
}
