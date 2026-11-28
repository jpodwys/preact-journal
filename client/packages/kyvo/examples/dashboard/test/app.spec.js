// The app screen: does it scroll, tap, swipe and filter? Not a performance test (see ../measure.js).
//   node --test test/app.spec.js
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path');
const { buildApp } = require('../build.js');
const { desktop, sleep } = require('../targets.js');

let site;
before(async () => {
  site = fs.mkdtempSync(path.join(os.tmpdir(), 'kyvo-app-test-'));
  await buildApp({ outdir: site });    // dev build: the framework's checks are on
});
after(() => fs.rmSync(site, { recursive: true, force: true }));

const open = (query, fn) => desktop(site).use(query, async (page, run) => {
  const errors = [];
  await page.send('Runtime.enable');
  page.on('Runtime.exceptionThrown', e => errors.push(e.exceptionDetails.exception?.description || e.exceptionDetails.text));
  for (let i = 0; i < 100 && !(await run('window.__ready === true')); i++) await sleep(100);
  await sleep(300);
  const touch = (type, x, y) => page.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  const at = selector => run(`(() => { const r = document.querySelector('${selector}').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
  const tap = async selector => { const p = await at(selector); await touch('touchStart', p.x, p.y); await touch('touchEnd'); await sleep(200); };
  const swipe = async (selector, dx) => {
    const p = await at(selector);
    await touch('touchStart', p.x - 80, p.y);
    for (let k = 1; k <= 10; k++) { await touch('touchMove', p.x - 80 + dx * k / 10, p.y); await sleep(20); }
    await touch('touchEnd');
    await sleep(250);
  };
  await fn({ run, tap, swipe, touch, at });
  assert.deepEqual(errors, []);
});

const first = 'document.querySelector(".item")';

test('renders only a screenful of rows, and scrolling brings in others', { timeout: 60000 }, async () => {
  await open('iter=5', async ({ run }) => {
    assert.ok(await run('document.querySelectorAll(".item").length') < 30);
    const ids = () => run('[...document.querySelectorAll(".item")].map(i => +i.dataset.id)');
    await run('document.querySelector(".grid-scroll").scrollTop = 6400');
    await sleep(200);
    assert.ok((await ids()).includes(100));
    assert.ok(!(await ids()).includes(0));
  });
});

test('data arrives, tapping opens a row and stars it, and the tabs filter', { timeout: 60000 }, async () => {
  await open('iter=5&updateMs=100', async ({ run }) => {
    const text = () => run('document.querySelector(".appscreen").textContent');
    const before = await text();
    await sleep(500);
    assert.notEqual(await text(), before, 'the page stopped updating');
  });
  await open('iter=5&updateMs=0', async ({ run, tap }) => {
    await tap('.item .mid');
    assert.equal(await run(`${first}.classList.contains("open")`), true);
    const pressed = () => run('document.querySelector(".star").getAttribute("aria-pressed")');
    const was = await pressed();
    await tap('.star');
    assert.notEqual(await pressed(), was);
    await tap('.tabs button:nth-child(3)');
    assert.ok(await run('document.querySelectorAll(".item").length > 0 && [...document.querySelectorAll(".star")].every(s => s.getAttribute("aria-pressed") === "true")'));
  });
});

test('a swiped row follows the finger, springs back if let go early, and is archived if swiped far', { timeout: 60000 }, async () => {
  await open('iter=5&updateMs=0', async ({ run, swipe, touch, at }) => {
    const offset = () => run(`new DOMMatrix(getComputedStyle(${first}).transform).m41`);
    const p = await at('.item .mid');
    await touch('touchStart', p.x - 40, p.y);
    for (let k = 1; k <= 8; k++) { await touch('touchMove', p.x - 40 + k * 10, p.y); await sleep(20); }
    assert.ok(await offset() > 30, 'the row did not move with the finger');
    await touch('touchEnd');
    await sleep(250);
    assert.equal(await offset(), 0);
    assert.equal(await run(`+${first}.dataset.id`), 0);
    await swipe('.item .mid', 220);
    assert.equal(await run(`+${first}.dataset.id`), 1, 'the first row was not archived');
  });
});
