const assert = require('node:assert/strict');
const { BEAT, pageTest } = require('../checks/fake-plugin.js');

pageTest('reopening shows the same beat, also one that came meanwhile', async ({ native, page, text, until, open, start, newBeat, settled }) => {
  await start(); await newBeat('one'); await settled();
  const look = () => page.evaluate(() => [$('file').textContent, $('length').textContent, $('seek').max]);
  const first = await look();
  await open();
  await until(() => window.seen.audio.src);
  assert.deepEqual(await look(), first);

  native.beat = { ...BEAT, id: 'four', name: '<img src=x onerror=alert(1)>' };
  await open(); await settled();
  assert.equal(await text('#file'), '<img src=x onerror=alert(1)>', 'the name is text, not HTML');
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
