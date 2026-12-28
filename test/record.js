// Records which parts of kyvo the app needs while its tests run, and writes the ones none of them needed to
// kyvo-left-out.json, which the build reads.   npm run record:kyvo   (.githooks/pre-push runs it too)
//
// The two runs go at once. Each only prints what it needed; this process alone writes the file.
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const { SWITCHES } = require('../client/packages/kyvo/specialize');

const root = path.resolve(__dirname, '..');
const run = (label, suite) => new Promise((resolve, reject) => {
  const env = { ...process.env, KYVO: 'record' };
  delete env.SPECS; delete env.GREP; delete env.BOOT_ENTRY;   // each would record from less than, or other than, the app
  const child = spawn(process.execPath, [path.join(__dirname, 'run.js'), suite, 'dev'], { env });
  let out = '';
  child.stdout.on('data', d => { out += d; });
  child.stderr.on('data', d => { out += d; });
  child.on('error', reject);
  child.on('close', status => {
    if (status !== 0) { process.stdout.write(out); return reject(new Error(`record: the ${label} failed`)); }
    const used = {};
    for (const [, name, why] of out.matchAll(/KYVO_USED (\w+) ([^\n']*)/g)) used[name] ||= why;
    resolve({ label, used });
  });
});

Promise.all([run('boot tests', 'boot'), run('specs', 'specs')]).then(results => {
  // Specs mount and unmount as they like, so ROOTS is taken from the boot tests alone: only they start the app as it ships.
  delete results[1].used.ROOTS;
  for (const { label, used } of results) {
    console.log(`${label}: need ${Object.keys(used).length} of ${SWITCHES.length}`);
    for (const name in used) console.log(`  ${name.padEnd(14)} ${used[name]}`);
  }
  const leftOut = SWITCHES.filter(n => results.every(r => !r.used[n]));
  fs.writeFileSync(path.join(root, 'kyvo-left-out.json'), JSON.stringify(leftOut, null, 2) + '\n');
  console.log(`left out (${leftOut.length}): ${leftOut.join(' ')}`);
}).catch(e => { console.error(e.message); process.exitCode = 1; });
