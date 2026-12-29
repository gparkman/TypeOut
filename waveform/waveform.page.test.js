const assert = require('node:assert/strict');
const { pageTest } = require('../checks/fake-plugin.js');

pageTest('the beat plays, seeks and is freed when removed', async ({ page, $, text, until, start, newBeat, settled, called }) => {
  await start(); await newBeat('one'); await settled();
  const audio = fn => page.evaluate(fn);
  await page.click('#play');
  await until(() => !window.seen.audio.paused && window.seen.audio.currentTime > .3 && Number($('seek').value) > .3);
  await page.click('#play');
  assert(await audio(() => window.seen.audio.paused), 'pause stops the sound');
  const box = await $('#seek').boundingBox();
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2, { button: 'right' });
  await until(() => !window.seen.audio.paused);
  assert(await audio(() => window.seen.audio.currentTime >= 5.9 && window.seen.audio.currentTime < 9), 'right-click plays from that spot');
  await page.mouse.click(box.x + box.width * .8, box.y + box.height / 2);
  await until(() => !window.seen.audio.paused && window.seen.audio.currentTime < 1);
  assert(await page.evaluate(() => {
    const bars = $('wave').firstElementChild.shadowRoot.querySelector('.progress canvas'), all = bars.getContext('2d').getImageData(0, 0, bars.width, bars.height).data;
    return all.some((value, i) => i % 4 === 3 && value === 255 && all[i - 1] === 255 && all[i - 2] === 255 && all[i - 3] === 255);
  }), 'the played part is white');
  await page.mouse.click(box.x + box.width * .97, box.y + box.height / 2, { button: 'right' });
  await until(() => window.seen.audio.paused && $('seek').value === '0' && $('play').textContent.trim() === 'Play');

  const source = await audio(() => window.seen.audio.src);
  await page.click('#play'); await page.click('#remove');
  assert(await audio(() => window.seen.audio.paused && !window.seen.audio.getAttribute('src')), 'remove stops the sound');
  assert((await audio(() => window.seen.revoked)).includes(source), 'remove frees the blob');
  assert.equal(called('removeBeat').length, 1);
  await newBeat('two'); await settled();
  await newBeat('three'); await settled();
  assert.equal(await text('#file'), 'night drive');
  await page.click('#play'); await until(() => window.seen.audio.currentTime > .2); await page.click('#play');
});

pageTest('a sound that cannot be opened is reported', async ({ page, text, until, start, newBeat, settled }) => {
  await start(); await newBeat('one'); await settled();
  assert.equal(await text('#error'), '');
  await page.route('**/beat.wav', route => route.fulfill({ status: 404 }));
  await newBeat('two');
  await until(() => $('error').textContent === 'Couldn’t open the beat’s sound');
});
