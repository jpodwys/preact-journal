// Runs the bundle test/run.js built. GREP=<text> runs the tests whose names match.
const path = require('path');

module.exports = function(config) {
  const boot = process.env.BOOT_SCENARIO;
  config.set({
    basePath: '../',
    files: [ path.relative(path.resolve(__dirname, '..'), process.env.TEST_BUNDLE) ],
    frameworks: [ 'mocha', 'chai', 'sinon' ],
    // Chrome silently ignores history.pushState/replaceState after ~200 calls
    // in 10s ("Throttling navigation to prevent the browser from hanging"),
    // which the full suite exceeds; route() assertions then see a stale URL.
    browsers: [ 'ChromeHeadlessNoThrottle' ],
    customLaunchers: {
      ChromeHeadlessNoThrottle: { base: 'ChromeHeadless', flags: [ '--disable-ipc-flooding-protection' ] }
    },
    client: boot ? { args: [ boot ], mocha: { timeout: 5000 } } : { mocha: { grep: process.env.GREP || undefined } },
    reporters: [ 'mocha' ]
  });
};
