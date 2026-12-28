// Records which parts of kyvo the app needs while its tests run, and writes the ones none of them needed to
// kyvo-left-out.json.   node test/record.js
//
// Specs mount, unmount and make elements of their own, so what each source needed is reported separately. ROOTS is taken from
// the boot tests alone: only they start the app the way it ships.
const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const { SWITCHES } = require('../client/packages/kyvo/specialize');

const root = path.resolve(__dirname, '..');
const run = (label, suite, specs) => {
  const env = { ...process.env, KYVO: 'record' };
  delete env.SPECS; delete env.GREP;
  if (specs) env.SPECS = specs;
  const { status, stdout, stderr } = spawnSync(process.execPath, [path.join(__dirname, 'run.js'), suite, 'dev'],
    { env, encoding: 'utf8', maxBuffer: 1 << 26 });
  if (status !== 0) { process.stdout.write(stdout + stderr); throw new Error(`record: the ${label} tests failed`); }
  const used = {};
  for (const [, name, why] of stdout.matchAll(/KYVO_USED (\w+) ([^\n']*)/g)) used[name] ||= why;
  console.log(`\n${label}: needs ${Object.keys(used).length} of ${SWITCHES.length}`);
  for (const name in used) console.log(`  ${name.padEnd(14)} ${used[name]}`);
  return used;
};

const boot = run('boot tests', 'boot');
const app = run('whole-app specs', 'specs', 'components/app');
const all = run('all specs', 'specs');
delete app.ROOTS; delete all.ROOTS;

const used = new Set([boot, app, all].flatMap(Object.keys));
const leftOut = SWITCHES.filter(n => !used.has(n));
fs.writeFileSync(path.join(root, 'kyvo-left-out.json'), JSON.stringify(leftOut, null, 2) + '\n');
console.log(`\nleft out (${leftOut.length}): ${leftOut.join(' ')}`);
