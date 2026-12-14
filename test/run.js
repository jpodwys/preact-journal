// Builds one test bundle (test/build.js) and runs it in ChromeHeadless.
//   node test/run.js specs|boot dev|prod
const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const build = require('./build');

const [suite, mode] = process.argv.slice(2);
if(!['specs', 'boot'].includes(suite) || !['dev', 'prod'].includes(mode)) {
  console.error('usage: node test/run.js specs|boot dev|prod');
  process.exit(2);
}

if(!process.env.CHROME_BIN) {
  const found = ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser']
    .find(p => fs.existsSync(p));
  if(found) process.env.CHROME_BIN = found;
}

build(suite, mode).then(bundle => {
  // The boot test imports the app's entry, which runs once per page: one page per scenario.
  const scenarios = suite === 'boot' ? ['in', 'out', 'new'] : [''];
  let failed = false;
  for(const scenario of scenarios) {
    if(scenario) console.log(`\n--- boot (${mode}) scenario=${scenario} ---`);
    const { status } = spawnSync(process.execPath, [require.resolve('karma/bin/karma'), 'start', path.join(__dirname, 'karma.conf.js'), '--single-run'], {
      stdio: 'inherit',
      env: { ...process.env, TEST_BUNDLE: bundle, BOOT_SCENARIO: scenario }
    });
    if(status !== 0) failed = true;
  }
  process.exit(failed ? 1 : 0);
}).catch(e => { console.error(e); process.exit(1); });
