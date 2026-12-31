const assert = require('node:assert/strict');
const { BEAT, pageTest } = require('../checks/fake-plugin.js');

pageTest('reopening looks the same and redoes nothing, also for a beat that came meanwhile', async ({ native, page, $, text, until, emit, settle, open, start, newBeat, settled }) => {
  await start(); await newBeat('one'); await settled();
  const decodes = () => page.evaluate(() => window.seen.decodes);
  await page.fill('#bpm', '99');
  await settle();
  const look = () => page.evaluate(() => [$('bpm').value, $('key').value, $('file').textContent, $('length').textContent, $('seek').max]);
  const first = await look();
  await open();
  await until(() => window.seen.audio.src);
  assert.deepEqual(await look(), first);
  assert.equal(await decodes(), 0, 'no second key detection');

  native.phase = 'exporting';
  await emit('exporting', { secs: 2, peaks: BEAT.peaks });
  await settle();
  native.phase = 'idle';
  await open();
  await until(() => window.seen.audio.src);
  assert.deepEqual([await look(), await decodes()], [first, 0], 'an export that failed behind a closed window changes nothing');

  native.beat = { ...BEAT, id: 'four', name: '<img src=x onerror=alert(1)>', bpm: 87 };
  await open(); await settled();
  assert.equal(await text('#file'), '<img src=x onerror=alert(1)>', 'the name is text, not HTML');
  assert.equal(await $('#bpm').inputValue(), '99', 'a typed BPM stays');
  assert.equal(await $('#key').inputValue(), 'A minor');
  assert.equal(await decodes(), 1, 'a new beat gets its own key');
});

pageTest('clicks and keys before the page shows do nothing', async ({ host, page, $, start, called }) => {
  await start();
  host.state = new Promise(() => {});
  const asked = called('getState').length, { x, y } = await $('#export').boundingBox();
  await page.reload();
  while (called('getState').length === asked) await page.waitForTimeout(20);
  await page.mouse.click(x + 9, y + 9);
  await page.keyboard.press('Tab');
  assert.equal(await page.evaluate(() => document.activeElement.tagName), 'BODY');
  await page.waitForTimeout(100);
  assert.equal(called('arm').length, 0);
});
