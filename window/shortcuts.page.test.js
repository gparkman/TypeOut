const assert = require('node:assert/strict');
const { pageTest } = require('../checks/fake-plugin.js');

pageTest('browser shortcuts never reach the browser', async ({ page, start, called }) => {
  await start();
  await page.evaluate(() => { window.prevented = []; addEventListener('keydown', e => window.prevented.push(e.defaultPrevented)); });
  for (const key of ['Control+r', 'F5', 'Control+p', 'Control+f', 'Control+Minus', 'Alt+ArrowLeft', 'Meta+j', 'Meta+Alt+j']) await page.keyboard.press(key);
  assert.equal(await page.evaluate(() => window.prevented.filter(Boolean).length), 7, 'every browser shortcut is blocked');
  assert.equal(called('exportKey').length, 1, 'Ctrl+R goes to FL Studio');
  assert(await page.evaluate(() => !document.body.dispatchEvent(new WheelEvent('wheel', { ctrlKey: true, bubbles: true, cancelable: true }))), 'Ctrl+wheel is blocked');
});
