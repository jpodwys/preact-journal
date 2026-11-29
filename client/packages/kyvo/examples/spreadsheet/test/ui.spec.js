// What a person does with the spreadsheet, with real key and mouse events in headless Chrome. Not a performance
// test (see ../measure.js).   node --test test/ui.spec.js     needs Node >= 22 and Chrome (CHROME_BIN to point at one)
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path');
const { buildApp } = require('../build.js');
const { withPage, sleep } = require('../browser.js');

let site;
before(async () => {
  site = fs.mkdtempSync(path.join(os.tmpdir(), 'kyvo-spreadsheet-test-'));
  await buildApp({ outdir: site });    // dev build: the framework's checks are on
});
after(() => fs.rmSync(site, { recursive: true, force: true }));

// The page, plus what the specs ask of it. Cells are named as on screen.
const open = (options, fn) => withPage(site, options, async b => {
  const { run } = b;
  const id = name => run(`(() => { const m = /([A-Z]+)(\\d+)/.exec('${name}'); let c = 0; for (const ch of m[1]) c = c * 26 + ch.charCodeAt(0) - 64; return (m[2] - 1) * __spreadsheet.sheet.cols + c - 1; })()`);
  const selector = async name => `.cell[data-id="${await id(name)}"]`;
  const text = async name => run(`document.querySelector('${await selector(name)}')?.textContent ?? null`);
  const click = async (name, count) => { const p = await b.centre(await selector(name)); await b.mouse(p.x, p.y, count); };
  const where = () => run(`document.querySelector('.namebox').value`);
  const bar = () => run(`document.querySelector('.bar').value`);
  const editor = () => run(`document.querySelector('.editor').value`);
  const focus = () => run(`document.activeElement.className`);
  const stored = async name => run(`__spreadsheet.sheet.raw(${await id(name)})`);
  const press = async button => { await run(`document.querySelector('[data-do=${button}]').click()`); await b.settle(); };
  const scroll = async (top, left) => { await run(`Object.assign(document.querySelector('.grid'), { scrollTop: ${top}, scrollLeft: ${left} })`); await sleep(150); };
  await fn({ ...b, id, selector, text, click, where, bar, editor, focus, stored, press, scroll });
});

// Every part of the visible grid must be covered by a rendered cell (the last 20px each way are left out: an overlay
// scrollbar may be there).
const COVERED = `(() => {
  const g = document.querySelector('.grid'), r = g.getBoundingClientRect(), missing = [];
  for (let y = r.top + 25; y < r.top + g.clientHeight - 20; y += 23) for (let x = r.left + 49; x < r.left + g.clientWidth - 20; x += 80) {
    if (!document.elementFromPoint(x, y)?.closest('.cell, .editor')) missing.push([x, y]);
  }
  return missing.length;
})()`;

test('only the cells near the screen exist, on both axes, and scrolling brings in others', { timeout: 60000 }, async () => {
  await open({}, async ({ run, text, scroll }) => {
    const count = () => run(`document.querySelectorAll('.cell').length`);
    assert.ok(await count() < 1200, `${await count()} cells rendered`);
    assert.equal(await run(COVERED), 0);
    await scroll(24 * 5000, 88 * 50);
    assert.equal(await text('A1'), null);
    assert.notEqual(await text('AY5001'), null);
    assert.ok(await count() < 1200);
    assert.equal(await run(COVERED), 0);
    await scroll(1e7, 1e7);
    assert.notEqual(await text('CV10000'), null);
    assert.equal(await run(COVERED), 0);
    // the headers stay put and line up with the cells
    const gap = await run(`(() => { const box = e => e.getBoundingClientRect(), cell = box(document.querySelector('.cell[data-id="999999"]')),
      col = [...document.querySelectorAll('.colhead')].find(e => e.textContent === 'CV'), row = [...document.querySelectorAll('.rowhead')].find(e => e.textContent === '10000');
      return [box(col).x - cell.x, box(row).y - cell.y]; })()`);
    assert.deepEqual(gap, [0, 0]);
  });
});

test('clicking and the keyboard move the selection, and the grid follows it', { timeout: 60000 }, async () => {
  await open({}, async ({ run, key, click, where, bar, focus, type }) => {
    assert.equal(await focus(), 'grid');
    await click('C5');
    assert.deepEqual([await where(), await bar()], ['C5', '=B5*$B$1']);
    assert.equal(await run(`document.querySelector('.colhead.on').textContent + document.querySelector('.rowhead.on').textContent`), 'C5');
    for (const [name, options, expected] of [['ArrowDown', {}, 'C6'], ['ArrowRight', {}, 'D6'], ['ArrowLeft', {}, 'C6'], ['ArrowUp', {}, 'C5'],
      ['Tab', {}, 'D5'], ['Tab', { shift: true }, 'C5'], ['Enter', {}, 'C6'], ['Home', {}, 'A6'], ['End', {}, 'CV6'],
      ['ArrowDown', { ctrl: true }, 'CV10000'], ['Home', { ctrl: true }, 'A1'], ['ArrowUp', {}, 'A1']]) {
      await key(name, options);
      assert.equal(await where(), expected, name);
    }
    await key('PageDown');
    await key('PageDown');
    const inView = () => run(`(() => { const g = document.querySelector('.grid').getBoundingClientRect(), e = document.querySelector('.editor').getBoundingClientRect();
      return e.top >= g.top + 24 && e.bottom <= g.bottom + 1 && e.left >= g.left + 48 && e.right <= g.right + 1; })()`);
    assert.ok(await inView(), 'the selection is on screen, clear of the headers');
    await run(`document.querySelector('.namebox').focus()`);
    await type('CA9000');
    await key('Enter');
    assert.deepEqual([await where(), await focus(), await inView()], ['CA9000', 'grid', true]);
    assert.equal(await run(`document.querySelector('.namebox').value`), 'CA9000');
    await run(`document.querySelector('.namebox').focus()`);
    await type('nonsense');
    await key('Escape');
    assert.equal(await where(), 'CA9000');
  });
});

test('typing replaces a cell, Enter commits, and what depends on it follows', { timeout: 60000 }, async () => {
  await open({}, async ({ key, type, click, text, where, bar, focus, stored, editor }) => {
    await click('B2');
    await type('50');
    assert.deepEqual([await focus(), await editor(), await bar()], ['editor editing', '50', '50']);
    assert.equal(await text('C2'), '6', 'nothing recalculates until the edit is committed');
    await key('Enter');
    assert.deepEqual([await text('B2'), await text('C2'), await where(), await focus(), await editor()], ['50', '150', 'B3', 'grid', '']);

    await type('=B2+1');
    await key('Tab');
    assert.deepEqual([await text('B3'), await where()], ['51', 'C3']);

    await key('F2');
    assert.equal(await editor(), '=B3*$B$1');
    await type('+1');
    await key('Enter');
    assert.equal(await text('C3'), '154');

    await click('B2', 2);
    assert.deepEqual([await focus(), await editor()], ['editor editing', '50']);
    await key('Backspace');
    await key('Escape');
    assert.deepEqual([await stored('B2'), await focus(), await editor()], ['50', 'grid', '']);

    await key('Delete');
    assert.deepEqual([await text('B2'), await text('C2'), await stored('B2')], ['', '0', '']);
  });
});

test('keys that arrive before the next render are not lost or applied to stale values', { timeout: 60000 }, async () => {
  await open({}, async ({ run, key, click, where, stored, editor, bar, settle }) => {
    await click('H2');
    const fast = async (...names) => { for (const name of names) await key(name, { wait: false }); await settle(); };
    await fast('ArrowDown', 'ArrowDown', 'ArrowRight');
    assert.equal(await where(), 'I4');
    await fast('1', '2', 'Enter', '3', 'Enter', 'ArrowUp');
    assert.deepEqual([await stored('I4'), await stored('I5'), await where()], ['12', '3', 'I5']);
    // typed and cancelled between two frames: nothing may stay behind in either input
    await fast('9', 'Escape');
    assert.deepEqual([await editor(), await bar(), await stored('I5')], ['', '3', '3']);
    await fast('7', 'Enter');
    assert.equal(await stored('I5'), '7');
    // the same for the formula bar
    await run(`(() => { const bar = document.querySelector('.bar'); bar.focus(); bar.value = 'junk'; bar.dispatchEvent(new Event('input', { bubbles: true }));
      bar.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); })()`);
    await settle();
    assert.equal(await bar(), await stored('I6'));
  });
});

test('the formula bar edits the active cell, and clicking elsewhere commits', { timeout: 60000 }, async () => {
  await open({}, async ({ run, key, type, click, text, bar, editor, focus, stored, where, centre, mouse }) => {
    await click('H1');
    const p = await centre('.bar');
    await mouse(p.x, p.y);
    await run(`document.querySelector('.bar').select()`);
    await type('=2*21');
    assert.deepEqual([await focus(), await editor()], ['bar', '=2*21']);
    await click('H3');
    assert.deepEqual([await text('H1'), await where(), await focus()], ['42', 'H3', 'grid']);

    // from the cell editor into the formula bar and on typing: one edit, not committed on the way
    await type('8');
    const before = await stored('H3');
    await mouse(p.x, p.y);
    assert.deepEqual([await stored('H3'), await focus()], [before, 'bar']);
    await run(`document.querySelector('.bar').setSelectionRange(9, 9)`);
    await type('9');
    await key('Enter');
    assert.deepEqual([await stored('H3'), await where()], ['89', 'H4']);

    // a toolbar button commits too
    await type('5');
    await run(`document.querySelector('[data-do=chain]').focus()`);
    assert.deepEqual([await stored('H4'), await bar()], ['5', '5']);
  });
});

test('scrolling the active cell away keeps the focus, the draft and the target of the edit', { timeout: 60000 }, async () => {
  await open({}, async ({ run, key, type, click, text, focus, editor, stored, scroll, settle }) => {
    await click('H2');
    await type('12');
    await scroll(24 * 3000, 88 * 40);
    assert.equal(await text('H2'), null, 'the cell being edited is not rendered');
    assert.deepEqual([await focus(), await editor()], ['editor editing', '12']);
    await type('3');
    await sleep(100);
    assert.equal(await editor(), '123');
    assert.notEqual(await text('H2'), null, 'typing brings it back');
    await scroll(24 * 3000, 0);
    await key('Enter');
    assert.equal(await stored('H2'), '123');

    // the selection alone: scrolled away, then moved from where it was
    await scroll(24 * 3000, 0);
    await key('ArrowDown');
    await sleep(100);
    assert.equal(await run(`document.querySelector('.namebox').value`), 'H4');
    assert.notEqual(await text('H4'), null);
  });
});

test('the demo buttons cascade, and a cycle shows an error until it is broken', { timeout: 60000 }, async () => {
  await open({}, async ({ run, text, press, click, focus }) => {
    const status = () => run(`document.querySelector('.status').textContent`);
    const recalculated = async () => /Recalculated ([\d,]+) cells/.exec(await status())[1];
    await press('chain');
    assert.deepEqual([await text('A1'), await text('A30'), await recalculated(), await focus()], ['2', '31', '10,000', 'grid']);
    await press('fanOut');
    assert.deepEqual([await text('C5'), await recalculated()], ['20', '10,001']);
    const total = await text('D1');
    await press('ranges');
    assert.deepEqual([+await text('D1') - +total, await recalculated()], [1, '8']);

    await press('cycle');
    assert.deepEqual([await text('A1'), await text('A30')], ['#CYCLE!', '#CYCLE!']);
    await click('A2');
    assert.match(await run(`document.querySelector('[role=status]').textContent`), /#CYCLE! circular reference/);
    await press('cycle');
    assert.deepEqual([await text('A1'), await text('A30')], ['1', '30']);
    assert.equal(await run(`document.querySelector('[role=status]').textContent`), '');
  });
});

test('memo off shows the same values', { timeout: 60000 }, async () => {
  await open({ query: 'rows=500' }, async ({ run, settle, press }) => {
    const screen = () => run(`[...document.querySelectorAll('.cell')].map(c => c.textContent).join()`);
    const toggle = async () => { await run(`document.querySelector('[type=checkbox]').click()`); await settle(); };
    const on = await screen();
    await toggle();
    assert.equal(await screen(), on);
    await press('chain');
    const off = await screen();
    assert.notEqual(off, on);
    await toggle();
    assert.equal(await screen(), off);
  });
  await open({ query: 'rows=500&memo=0&components=0' }, async ({ text }) => {
    assert.equal(await text('A30'), '30');
  });
});

test('edits are saved after a pause or on leaving, restored on reload, and forgotten by Reset', { timeout: 60000 }, async () => {
  await open({}, async ({ run, key, type, click, text, page, press }) => {
    const saved = () => run(`localStorage.getItem('kyvo-spreadsheet')`);
    const reload = async () => {
      await run('window.__old = true');
      await page.send('Page.reload');
      await sleep(200);
      for (let i = 0; i < 100 && !(await run(`!window.__old && !!document.querySelector('.cell')`).catch(() => false)); i++) await sleep(100);
    };
    await click('H1');
    await type('4321');
    await key('Enter');
    assert.equal(await saved(), null, 'saving does not happen inside the edit');
    await sleep(700);
    assert.equal(await saved(), '{"7":"4321"}');
    await type('5');
    await key('Enter');
    await reload();                       // sooner than the pause: saved on the way out
    assert.deepEqual([await text('H1'), await text('H2')], ['4321', '5']);
    await press('reset');
    assert.equal(await saved(), null);
    assert.notEqual(await text('H1'), '4321');
  });
});

test('on a 411px wide phone it fits, a tap selects and a second tap edits', { timeout: 60000 }, async () => {
  await open({ width: 411, height: 800, mobile: true }, async ({ run, page, centre, selector, where, focus, settle, type, key, text }) => {
    assert.equal(await run('innerWidth'), 411);
    assert.equal(await run('document.documentElement.scrollWidth'), 411);
    assert.equal(await run(`[...document.querySelectorAll('.toolbar button, .toolbar label, .formulabar input, .status')].every(e => { const r = e.getBoundingClientRect(); return r.left >= 0 && r.right <= 411 && r.bottom <= 800; })`), true);
    assert.equal(await run(COVERED), 0);
    const tap = async name => {
      const p = await centre(await selector(name));
      await page.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [p] });
      await page.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await sleep(400);
    };
    await tap('B3');
    assert.deepEqual([await where(), await focus()], ['B3', 'grid']);
    await tap('B3');
    assert.equal(await focus(), 'editor editing');
    await run(`document.querySelector('.editor').select()`);
    await type('9');
    await key('Enter');
    await settle();
    assert.equal(await text('C3'), '27');
  });
});
