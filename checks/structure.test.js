const { test } = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), { execFileSync } = require('node:child_process');

const root = path.join(__dirname, '..');
const LIMIT = 300, MOST = 400;
const LONG = {};
const THIRD_PARTY = /^(assets\/|(LICENSE|THIRD_PARTY_NOTICES\.txt)$)/;
const read = f => fs.readFileSync(path.join(root, f), 'utf8');
const pageScripts = () => read('page-files.txt').trim().split(/\r?\n/).filter(f => /\.(js|html)$/.test(f) && !f.startsWith('assets/'));
const imports = () => pageScripts().flatMap(file => [...read(file).matchAll(/^\s*(?:import|export)\s+(?:([\w$\s{},*]*?)\s*from\s*)?["'](\.[^"']+)["']/gm)].map(([, names = '', from]) => ({
  file, from: path.posix.join(path.posix.dirname(file), from), names: names.replace(/[{}]/g, '').split(',').map(n => n.trim().split(/\s+as\s+/)[0]).filter(Boolean),
})));

test('no file is too long', () => {
  const files = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], { cwd: root, encoding: 'utf8' }).split('\n').filter(f => f && !THIRD_PARTY.test(f) && fs.existsSync(path.join(root, f)));
  const lines = Object.fromEntries(files.map(f => [f, fs.readFileSync(path.join(root, f), 'utf8').replace(/\n$/, '').split('\n').length]));
  const wrong = files.filter(f => lines[f] > (LONG[f] ? MOST : LIMIT)).map(f => `${f} has ${lines[f]} lines. Split it by what the code does`);
  const stale = Object.keys(LONG).filter(f => !(lines[f] > LIMIT)).map(f => `${f} is short enough or gone. Take it off its list`);
  assert.deepEqual([...wrong, ...stale], []);
});

test('every page file is listed in page-files.txt', () => {
  const listed = read('page-files.txt').trim().split(/\r?\n/), used = new Set(['index.html']);
  for (const file of used) {
    if (/^assets\/|\.png$/.test(file)) continue;
    const links = file.endsWith('.css') ? /url\(["']?([^)"']+)/g : /<(?:script|img)[^>]*\ssrc="([^"]+)"|<link[^>]*\shref="([^"]+)"|^(?:import|export)\s(?:[^'"]*\sfrom\s)?["']([^"']+)/gm;
    for (const [, a, b, c] of read(file).matchAll(links)) used.add(path.posix.join(path.posix.dirname(file), a ?? b ?? c));
  }
  const names = listed.map(f => path.posix.basename(f));
  assert.deepEqual([
    ...[...used].filter(f => !listed.includes(f)).map(f => `${f} is used but not listed. Add it to page-files.txt`),
    ...listed.filter(f => !used.has(f)).map(f => `${f} is listed but nothing loads it. Remove it or load it`),
    ...names.filter((n, i) => names.indexOf(n) !== i).map(n => `two page files are named ${n}. The plugin finds them by name, so rename one`),
  ], []);
});

test('only export/ changes the beat', () => {
  assert.deepEqual(imports().filter(i => i.names.includes('setBeat') && !i.file.startsWith('export/')).map(i => `${i.file} imports setBeat. Only files in export/ may`), []);
});

test('no import cycles between page modules', () => {
  const all = imports(), done = new Set(), cycles = [];
  const walk = (file, above) => {
    if (above.includes(file)) return cycles.push([...above.slice(above.indexOf(file)), file].join(' -> '));
    if (done.has(file)) return;
    for (const i of all.filter(i => i.file === file)) walk(i.from, [...above, file]);
    done.add(file);
  };
  for (const file of pageScripts()) walk(file, []);
  assert.deepEqual(cycles, []);
});

test('every export is imported by another page file or a test', () => {
  const all = imports();
  const tests = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '*.test.js'], { cwd: root, encoding: 'utf8' }).split('\n').filter(f => f && fs.existsSync(path.join(root, f)))
    .map(file => ({ text: read(file), requires: [...read(file).matchAll(/require\(["'](\.[^"']+)["']\)/g)].map(([, from]) => path.posix.join(path.posix.dirname(file), from)) }));
  const unused = pageScripts().flatMap(file => [...read(file).matchAll(/^export\s+(?:async\s+)?(?:const|let|function\*?|class)\s+([\w$]+)|^export\s*\{([^}]*)\}(?!\s*from)/gm)]
    .flatMap(([, one, many]) => one ?? many.split(',').map(n => n.trim().split(/\s+as\s+/).at(-1)).filter(Boolean))
    .filter(name => !all.some(i => i.from === file && (i.names.includes(name) || i.names.includes('*'))))
    .filter(name => !tests.some(t => t.requires.includes(file) && new RegExp(`\\b${name}\\b`).test(t.text)))
    .map(name => `${file} exports ${name} and nothing imports it. Drop the export`));
  assert.deepEqual(unused, []);
});
