const assert = require('node:assert/strict');
const { BEAT, pageTest } = require('../checks/fake-plugin.js');

pageTest('Export waits, locks the page, takes the beat, and a failed export keeps the last one', async ({ native, page, $, text, until, emit, shot, start, settled, called }) => {
  await start();
  assert.deepEqual([await text('#file'), await text('#length'), await page.isVisible('#play')], ['New beat', '0:00', false]);
  await page.keyboard.press('Control+r');
  await page.click('#export');
  assert.equal(await text('#export'), 'Cancel');
  assert.equal(called('exportKey').length, 2, 'Export your beat presses Ctrl+R in FL Studio');
  await page.click('#export');
  assert.deepEqual(called('arm').map(c => c.params[0]), [true, false]);
  assert.equal(called('exportKey').length, 2, 'Cancel does not press Ctrl+R');
  await page.click('#export');
  assert.equal(called('exportKey').length, 3);
  native.phase = 'exporting';
  await emit('phase', { phase: 'exporting' });
  await emit('exporting', { secs: 63.2, peaks: BEAT.peaks });
  assert.equal(await text('#length'), '1:03');
  assert.equal(await text('#export'), 'Exporting…');
  const controls = off => page.evaluate(off => [...document.querySelectorAll('button, input, select, textarea')].filter(n => n.disabled === off).map(n => n.id), off);
  assert.deepEqual(await controls(false), [], 'everything is locked while exporting');
  native.beat = { ...BEAT, id: 'one' }; native.phase = 'idle';
  await emit('beat', { beat: native.beat });
  await settled();
  assert.deepEqual(await controls(true), [], 'everything unlocks after exporting');
  assert.equal(await text('#file'), 'night drive');
  assert.equal(await text('#length'), '0:12');
  assert(Math.abs(Number(await $('#bpm').inputValue()) - 140) <= 1, `BPM ${await $('#bpm').inputValue()}`);
  assert.equal(await $('#key').inputValue(), 'A minor');
  assert.equal(called('arm').length, 3, 'catching the export never disarms it');
  assert(await page.evaluate(() => {
    const bars = $('wave').firstElementChild.shadowRoot.querySelector('canvas');
    const row = bars.getContext('2d').getImageData(0, Math.floor(bars.height / 3), bars.width, 1);
    return row.data.some((value, i) => i % 4 === 3 && value > 0);
  }), 'exported peaks replace the empty waveform');
  await shot('plugin-beat');

  await emit('exporting', { secs: 2, peaks: BEAT.peaks });
  await emit('exportFailed', { error: 'The export was silent' });
  await until(() => $('export').textContent === 'Export your beat' && $('error').textContent === 'The export was silent');
  assert.equal(await text('#file'), 'night drive');
});

pageTest('a failed export stays locked until the plugin says what is left', async ({ host, page, $, text, until, emit, start, newBeat, settled }) => {
  await start();
  await newBeat('one'); await settled();
  await page.fill('#bpm', '99');
  let answer;
  host.state = new Promise(done => { answer = done; });
  await emit('exporting', { secs: 2, peaks: BEAT.peaks });
  await emit('exportFailed', { error: 'The export was silent' });
  await emit('phase', { phase: 'idle' });
  assert.equal(await text('#export'), 'Exporting…');
  answer();
  await until(() => $('error').textContent === 'The export was silent');
  assert.equal(await text('#file'), 'night drive');
  assert.equal(await $('#bpm').inputValue(), '99');
});

pageTest('waiting shows on the page whoever starts it', async ({ page, text, emit, start, called }) => {
  await start();
  const shown = async () => [await text('#export'), await text('#file')];
  await page.click('#export');
  assert.deepEqual(await shown(), ['Cancel', 'Press Ctrl+R and export']);
  await page.click('#export');
  assert.deepEqual(await shown(), ['Export your beat', 'New beat']);
  await emit('phase', { phase: 'waiting' });
  assert.deepEqual(await shown(), ['Cancel', 'Press Ctrl+R and export']);
  await emit('phase', { phase: 'idle' });
  assert.deepEqual(await shown(), ['Export your beat', 'New beat']);
  assert.equal(called('arm').length, 2, 'the page does not repeat what the plugin said');
});
