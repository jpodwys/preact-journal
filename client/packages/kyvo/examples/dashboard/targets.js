// Where a measurement runs: a fresh headless Chrome on this computer, or one tab of Chrome on an Android phone over USB.
const fs = require('fs'), path = require('path'), http = require('http');
const { execFileSync } = require('child_process');
const { launchChrome, CDP } = require('../../../../../test/artifact/cdp.js');

const sleep = ms => new Promise(r => setTimeout(r, ms));
const evaluator = page => async (expression, awaitPromise) => {
  const r = await page.send('Runtime.evaluate', { expression, awaitPromise, returnByValue: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result.value;
};

function desktop(site, throttle = 1) {
  return {
    name: throttle > 1 ? `this computer, ${throttle}x CPU slowdown` : 'this computer',
    phone: false,
    // a fresh browser each time; the app screen is touched, so it gets touch input
    async use(query, fn) {
      const chrome = await launchChrome(), page = chrome.page;
      try {
        await page.send('Emulation.setDeviceMetricsOverride', { width: 1600, height: 1000, deviceScaleFactor: 1, mobile: false });
        await page.send('Emulation.setTouchEmulationEnabled', { enabled: /iter=5/.test(query) });
        if (throttle > 1) await page.send('Emulation.setCPUThrottlingRate', { rate: throttle });
        await page.send('Page.navigate', { url: `file://${site}/index.html?${query}` });
        return await fn(page, evaluator(page));
      } finally { await chrome.close(); }
    },
    async close() {}
  };
}

// Needs USB debugging approved, Chrome in front and the screen on. The page is served from this computer's loopback and
// reaches the phone through the cable (`adb reverse`), not the network. Only the tab created here is touched.
async function phone(site) {
  const adb = (...args) => execFileSync('adb', args).toString();
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
  const server = http.createServer((req, res) => {
    const file = path.join(site, path.normalize(new URL(req.url, 'http://x').pathname));
    if (!file.startsWith(site) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'content-type': types[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
    res.end(fs.readFileSync(file));
  });
  await new Promise(r => server.listen(8099, '127.0.0.1', r));
  adb('reverse', 'tcp:8099', 'tcp:8099');
  adb('forward', 'tcp:9222', 'localabstract:chrome_devtools_remote');
  const version = await (await fetch('http://127.0.0.1:9222/json/version')).json();
  const browser = await new CDP(version.webSocketDebuggerUrl).connect();
  const { targetId } = await browser.send('Target.createTarget', { url: 'about:blank' });
  const page = await new CDP(`ws://127.0.0.1:9222/devtools/page/${targetId}`).connect();
  await browser.send('Target.activateTarget', { targetId });
  await page.send('Page.enable'); await page.send('Runtime.enable');
  return {
    name: `${adb('shell', 'getprop', 'ro.product.model').trim()} (${version.Browser})`,
    phone: true,
    temperature: () => (adb('shell', 'dumpsys', 'battery').match(/temperature: (\d+)/)[1] / 10).toFixed(1),
    async use(query, fn) {
      await page.send('Page.navigate', { url: 'about:blank' });
      await page.send('Page.navigate', { url: `http://localhost:8099/index.html?${query}&_=${Date.now()}` });
      await sleep(300);
      return fn(page, evaluator(page));
    },
    async close() {
      try { await browser.send('Target.closeTarget', { targetId }); } catch (e) {}
      page.close(); browser.close(); server.close();
      adb('reverse', '--remove', 'tcp:8099');
      adb('forward', '--remove', 'tcp:9222');
    }
  };
}

module.exports = { desktop, phone, sleep };
