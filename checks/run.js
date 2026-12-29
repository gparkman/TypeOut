// node checks/run.js [page | programs] [build folder]
// page runs what needs no build. programs runs only the C++ checks. The folder defaults to build.
'use strict';
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { spawnSync, execFileSync } = require('node:child_process');

const root = path.join(__dirname, '..');
const args = process.argv.slice(2);
const word = ['page', 'programs'].includes(args[0]) ? args.shift() : '';
const build = path.resolve(args[0] ?? path.join(root, 'build'));
const program = name => path.join(build, `${name}_artefacts/Release/${name}.exe`);
const vst3 = path.join(build, 'TypeOut_artefacts/Release/VST3/TypeOut.vst3');

if (word !== 'page') {
  const binary = path.join(vst3, 'Contents/x86_64-win/TypeOut.vst3');
  if (!fs.existsSync(binary) || !fs.readFileSync(binary).includes('TYPEOUT_TEST_DIR')) {
    console.log(`FAIL no testing build in ${build}. Make one with -DTYPEOUT_TESTING=ON, or run: node checks/run.js page`);
    process.exit(1);
  }
}

let failed = false;
function check(name, command, params, options) {
  const began = Date.now();
  const result = spawnSync(command, params, { cwd: root, encoding: 'utf8', maxBuffer: 1 << 26, timeout: 600000, ...options });
  const good = result.status === 0;
  console.log(`${good ? 'ok  ' : 'FAIL'} ${name} (${((Date.now() - began) / 1000).toFixed(1)} s)`);
  if (!good) { failed = true; console.log(`${result.stdout ?? ''}${result.stderr ?? ''}${result.error ?? ''}`); }
}

const tests = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '*.test.js'], { cwd: root, encoding: 'utf8' })
  .split('\n').filter(f => f && fs.existsSync(path.join(root, f)));
const nodeTest = (file, env) => check(file, process.execPath, ['--test', '--test-concurrency=1', file], { env: { ...process.env, ...env } });
const needs = file => (file.endsWith('.page.test.js') ? 'page' : 'node');

function lint() {
  const tools = path.dirname(process.env.TYPEOUT_PLAYWRIGHT ?? ''), eslint = path.join(tools, 'eslint/bin/eslint.js');
  if (fs.existsSync(eslint)) return check('ESLint', process.execPath, [eslint, '.'], { env: { ...process.env, NODE_PATH: tools } });
  failed = true;
  console.log('FAIL ESLint is missing. Install eslint, @eslint/js and globals next to the playwright-core that TYPEOUT_PLAYWRIGHT names');
}

if (word !== 'programs') {
  lint();
  for (const kind of ['node', 'page']) tests.filter(f => needs(f) === kind).forEach(f => nodeTest(f));
}
if (word !== 'page') {
  for (const name of ['ExportCheck', 'ExportWatcherCheck']) check(name, program(name), []);
  const empty = fs.mkdtempSync(path.join(os.tmpdir(), 'typeout-host-'));
  check('HostCheck', program('HostCheck'), [vst3, empty]);
}
process.exitCode = failed ? 1 : 0;
