const { backend } = window.__JUCE__;
// JUCE's way of calling a native function: an event out, its answer back with the same number.
const pending = new Map();
let calls = 0;
backend.addEventListener('__juce__complete', ({ promiseId, result }) => { pending.get(promiseId)?.(result); pending.delete(promiseId); });
export const call = (name, ...params) => new Promise(done => {
  const resultId = calls++;
  pending.set(resultId, done);
  backend.emitEvent('__juce__invoke', { name, params, resultId });
});
export let ready = false;
export const setReady = () => { ready = true; };
export const onPluginEvent = (name, on) => backend.addEventListener(name, data => { if (ready) on(data); });
