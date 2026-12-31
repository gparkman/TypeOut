const assert = require('node:assert/strict');
const { pageTest } = require('../checks/fake-plugin.js');

pageTest('a new beat gets its BPM from FL Studio and its key from the sound, but what the user picked stays until Remove', async ({ page, start, newBeat, settled }) => {
  const boxes = () => page.evaluate(() => [$('bpm').value, $('key').value]);
  await start();
  await newBeat('one', { bpm: 87 }); await settled();
  assert.deepEqual(await boxes(), ['87', 'A minor']);
  await page.fill('#bpm', '99');
  await page.selectOption('#key', 'Eb major');
  await newBeat('two', { bpm: 120 }); await settled();
  assert.deepEqual(await boxes(), ['99', 'Eb major']);
  await page.click('#remove');
  assert.deepEqual(await boxes(), ['', '']);
  await newBeat('three', { bpm: 120 }); await settled();
  assert.deepEqual(await boxes(), ['120', 'A minor']);
});

pageTest('the BPM box only takes a number up to 300', async ({ page, start }) => {
  const bpm = () => page.inputValue('#bpm');
  await start();
  await page.click('#bpm');
  await page.keyboard.type('1x4-2');
  assert.equal(await bpm(), '142');
  await page.fill('#bpm', '');
  await page.keyboard.type('999');
  assert.equal(await bpm(), '300');
  const paste = text => page.evaluate(t => {
    const data = new DataTransfer(); data.setData('text', t);
    $('bpm').select();
    return $('bpm').dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
  }, text);
  await paste('BPM: 140');
  assert.equal(await bpm(), '140');
  assert.deepEqual([await paste('no number'), await bpm()], [false, '140'], 'words are not pasted');
});
