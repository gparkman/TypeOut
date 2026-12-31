const { test } = require('node:test');
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');

const root = path.join(__dirname, '..');
const pageFiles = fs.readFileSync(path.join(root, 'page-files.txt'), 'utf8').trim().split(/\r?\n/);
const HOME = 'https://juce.backend/';
function wav() {
  const rate = 44100, n = rate * 12, out = Buffer.alloc(44 + n * 2), beat = rate * 60 / 140;
  out.write('RIFF', 0); out.writeUInt32LE(36 + n * 2, 4); out.write('WAVEfmt ', 8); out.writeUInt32LE(16, 16);
  out.writeUInt16LE(1, 20); out.writeUInt16LE(1, 22); out.writeUInt32LE(rate, 24); out.writeUInt32LE(rate * 2, 28);
  out.writeUInt16LE(2, 32); out.writeUInt16LE(16, 34); out.write('data', 36); out.writeUInt32LE(n * 2, 40);
  let seed = 1;
  for (let i = 0; i < n; i++) {
    const t = i / rate, since = (i % beat) / rate;
    seed = (seed * 48271) % 2147483647;
    const chord = [110, 220, 261.63, 329.63].reduce((s, f) => s + Math.sin(2 * Math.PI * f * t), 0) * .08;
    out.writeInt16LE(Math.round((chord + (seed / 2147483647 - .5) * Math.exp(-since * 40)) * 26000), 44 + i * 2);
  }
  return out;
}
const BEAT = { name: 'night drive', secs: 12, bpm: 0, peaks: Array.from({ length: 200 }, (_, i) => (i % 9 + 2) / 12), audio: '/beat.wav' };

async function fakePlugin() {
  let chromium;
  try { ({ chromium } = require(process.env.TYPEOUT_PLAYWRIGHT)); }
  catch { throw new Error('set TYPEOUT_PLAYWRIGHT to a playwright-core folder, such as %TEMP%\\typeout-check\\node_modules\\playwright-core'); }
  const browser = await chromium.launch({ channel: 'chrome' });
  const native = { phase: 'idle', beat: null, draft: null };
  const calls = [], errors = [];
  const called = name => calls.filter(c => c.name === name);

  const context = await browser.newContext({ viewport: { width: 1080, height: 778 } });
  context.setDefaultTimeout(8000);
  const host = { state: null };
  let current = null;
  const sound = wav();

  await context.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.hostname === 'juce.backend') {
      if (url.pathname === '/beat.wav') return route.fulfill({ contentType: 'audio/wav', body: sound });
      const file = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
      if (!pageFiles.includes(file)) return route.fulfill({ status: 404 });
      const type = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' }[path.extname(file)];
      return route.fulfill({ contentType: type, body: fs.readFileSync(path.join(root, file)) });
    }
    errors.push(`the page asked the internet for ${url}`);
    return route.abort();
  });

  await context.exposeFunction('nativeCall', (name, params) => {
    calls.push({ name, params });
    const [first] = params;
    switch (name) {
      case 'getState': return Promise.resolve(host.state).then(() => native);
      case 'arm': native.phase = first ? 'waiting' : 'idle'; return {};
      case 'removeBeat': native.beat = null; return {};
      case 'saveDraft': native.draft = first; return {};
      default: return {};
    }
  });
  await context.addInitScript(() => {
    window.$ = id => document.getElementById(id);
    const listeners = {};
    window.emit = (name, data) => (listeners[name] ?? []).forEach(fn => fn(JSON.parse(JSON.stringify(data))));
    window.__JUCE__ = { backend: {
      addEventListener: (name, fn) => (listeners[name] ??= []).push(fn),
      emitEvent: (name, payload) => {
        if (name !== '__juce__invoke') return;
        const { name: fn, params, resultId } = JSON.parse(JSON.stringify(payload));
        window.nativeCall(fn, params).then(result => window.emit('__juce__complete', { promiseId: resultId, result }));
      },
    } };
    window.seen = { decodes: 0, revoked: [], audio: null };
    const Sound = window.Audio, Offline = window.OfflineAudioContext, revoke = URL.revokeObjectURL.bind(URL);
    window.Audio = function () { return (window.seen.audio = new Sound()); };
    window.OfflineAudioContext = class extends Offline { decodeAudioData(b) { window.seen.decodes++; return super.decodeAudioData(b); } };
    URL.revokeObjectURL = url => { window.seen.revoked.push(url); revoke(url); };
  });

  const page = new Proxy({}, { get: (_, key) => (typeof current[key] === 'function' ? current[key].bind(current) : current[key]) });
  const $ = selector => page.locator(selector);
  const text = selector => page.textContent(selector);
  const until = (fn, arg) => page.waitForFunction(fn, arg, { timeout: 8000 });
  const emit = (name, data) => page.evaluate(([n, d]) => window.emit(n, d), [name, data]);
  const settle = () => page.waitForTimeout(450);
  const shot = name => (process.env.TYPEOUT_SHOTS ? page.screenshot({ path: path.join(process.env.TYPEOUT_SHOTS, `${name}.png`) }) : null);
  async function open() {
    if (current) await current.close();
    calls.length = 0;
    current = await context.newPage();
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(HOME);
    await until(() => $('app').style.opacity === '');
  }
  const start = open;
  const newBeat = async (id, more) => {
    native.phase = 'exporting';
    await emit('phase', { phase: 'exporting' });
    await emit('exporting', { secs: 3.4, peaks: BEAT.peaks });
    native.beat = { ...BEAT, id, ...more }; native.phase = 'idle';
    await emit('beat', { beat: native.beat });
  };
  const settled = async () => {
    for (let i = 0; !(native.draft?.analyzed && native.draft.beatId === native.beat?.id); i++) {
      assert(i < 160, 'the beat never settled');
      await page.waitForTimeout(50);
    }
  };

  return { browser, errors, host, native, page, $, text, until, emit, shot, open, start, newBeat, settled, settle, called };
}

function pageTest(name, run) {
  test(name, async () => {
    const plugin = await fakePlugin();
    try {
      await run(plugin);
      assert.deepEqual(plugin.errors, []);
    } finally { await plugin.browser.close(); }
  });
}

module.exports = { BEAT, pageTest };
