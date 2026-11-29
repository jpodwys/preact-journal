// A built copy of the page in a fresh headless Chrome, for the tests and the measurement script.
const { launchChrome } = require('../../../../../test/artifact/cdp.js');

const sleep = ms => new Promise(r => setTimeout(r, ms));
const KEYS = { Enter: 13, Escape: 27, Tab: 9, Backspace: 8, Delete: 46, F2: 113, PageUp: 33, PageDown: 34, End: 35, Home: 36, ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40 };

// `device` is a phone from ../dashboard/targets.js: one tab of its Chrome is used instead of a new headless one here,
// at the phone's own size and speed.
async function withPage(site, { query = '', width = 1600, height = 1000, throttle = 1, mobile = false, device } = {}, fn) {
  if (device) return device.use(query, page => drive(page, fn));
  const chrome = await launchChrome(), page = chrome.page;
  try {
    return await drive(page, fn, async () => {
      await page.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile });
      if (mobile) await page.send('Emulation.setTouchEmulationEnabled', { enabled: true });
      if (throttle > 1) await page.send('Emulation.setCPUThrottlingRate', { rate: throttle });
      await page.send('Page.navigate', { url: `file://${site}/index.html?${query}` });
    });
  } finally { await chrome.close(); }
}

async function drive(page, fn, open = async () => {}) {
  const errors = [];
  const run = async (expression, awaitPromise) => {
    const r = await page.send('Runtime.evaluate', { expression, awaitPromise, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  };
  await page.send('Runtime.enable');
  await page.send('Page.enable');
  page.on('Runtime.exceptionThrown', e => errors.push(e.exceptionDetails.exception?.description || e.exceptionDetails.text));
  await open();
  for (let i = 0; !(await run('!!document.querySelector(".cell")')); i++) {
    if (i > 200 || errors.length) throw new Error('the page did not start: ' + errors.join('\n'));
    await sleep(100);
  }

  // two frames: any pending render has happened
  const settle = () => run('new Promise(r => __raf(() => __raf(() => r(true))))', true);
  // a key through the browser's real input pipeline
  const key = async (name, { shift = false, ctrl = false, wait = true } = {}) => {
    const printable = name.length === 1 && !ctrl;
    const code = KEYS[name] || name.toUpperCase().charCodeAt(0);
    const text = printable ? name : name === 'Enter' ? '\r' : undefined;
    const common = { key: name, windowsVirtualKeyCode: printable ? 0 : code, modifiers: (shift ? 8 : 0) | (ctrl ? 2 : 0) };
    await page.send('Input.dispatchKeyEvent', { type: text ? 'keyDown' : 'rawKeyDown', ...common, text });
    await page.send('Input.dispatchKeyEvent', { type: 'keyUp', ...common });
    if (wait) await settle();
  };
  const type = async text => { for (const ch of text) await key(ch, { wait: false }); await settle(); };
  const mouse = async (x, y, clickCount = 1) => {
    for (let n = 1; n <= clickCount; n++) {
      for (const t of ['mousePressed', 'mouseReleased']) await page.send('Input.dispatchMouseEvent', { type: t, x, y, button: 'left', clickCount: n });
    }
    await settle();
  };
  const centre = selector => run(`(() => { const r = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
  const screenshot = async file => {
    const { data } = await page.send('Page.captureScreenshot', { format: 'png' });
    require('fs').writeFileSync(file, Buffer.from(data, 'base64'));
  };
  await settle();
  const result = await fn({ page, run, key, type, mouse, centre, settle, screenshot, errors });
  if (errors.length) throw new Error('the page raised errors:\n' + errors.join('\n'));
  return result;
}

module.exports = { withPage, sleep };
