// The formula engine: parsing, errors, the dependency graph, cycles, and that an edit recalculates only what depends
// on it.   node --test test/engine.spec.js
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path');
const esbuild = require('esbuild');

let dir, createSheet, parseName, cellName, seed;
before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kyvo-spreadsheet-engine-'));
  await esbuild.build({
    stdin: { contents: "export * from './sheet.js'; export * from './formula.js'; export * from './seed.js';", resolveDir: path.join(__dirname, '../src') },
    outfile: path.join(dir, 'engine.js'), bundle: true, format: 'cjs', logLevel: 'error'
  });
  ({ createSheet, parseName, cellName, seed } = require(path.join(dir, 'engine.js')));
});
after(() => fs.rmSync(dir, { recursive: true, force: true }));

// A small sheet addressed by name.
function make(contents = {}, rows = 300, cols = 30) {
  const s = createSheet(rows, cols);
  const id = name => { const p = parseName(name); return s.id(p.row, p.col); };
  const api = {
    s, id,
    set: (name, text) => s.set(id(name), text),
    get: name => { const v = s.value(id(name)); return v && typeof v == 'object' ? v.error : v; },
    recalculated: () => s.last.cells.map(i => cellName(Math.floor(i / cols), i % cols))
  };
  for (const [name, text] of Object.entries(contents)) api.set(name, text);
  return api;
}

test('names', () => {
  assert.deepEqual(parseName('A1'), { row: 0, col: 0 });
  assert.deepEqual(parseName('cv10000'), { row: 9999, col: 99 });
  assert.equal(cellName(9999, 99), 'CV10000');
  assert.equal(cellName(0, 26), 'AA1');
  assert.equal(parseName('1A'), null);
});

test('arithmetic, references, comparisons and functions', () => {
  const t = make({ A1: '6', A2: '4', A3: 'text', A4: '' });
  const value = formula => { t.set('B1', formula); return t.get('B1'); };
  assert.equal(value('=1+2*3'), 7);
  assert.equal(value('=(1+2)*3'), 9);
  assert.equal(value('=10-2-3'), 5);
  assert.equal(value('=2^3^2'), 512);
  assert.equal(value('=-2+5'), 3);
  assert.equal(value('=a1 / $A$2'), 1.5);
  assert.equal(value('=A4+1'), 1);
  assert.equal(value('=A1>A2'), true);
  assert.equal(value('=A1<>6'), false);
  assert.equal(value('=IF(A1>5, "big", 1/0)'), 'big');
  assert.equal(value('=ROUND(A1/7, 2)'), 0.86);
  assert.equal(value('=ABS(2-A1)'), 4);
  assert.equal(value('=SUM(A1:A4)'), 10);
  assert.equal(value('=sum(A4:A1, 5, A1*2)'), 27);
  assert.equal(value('=AVERAGE(A1:A4)'), 5);
  assert.equal(value('=MIN(A1:A4)'), 4);
  assert.equal(value('=MAX(A1:A4, 100)'), 100);
  assert.equal(value('=COUNT(A1:A4)'), 2);
  assert.equal(value('hello'), 'hello');
  assert.equal(value('3.5'), 3.5);
  assert.equal(value(''), null);
});

test('errors are values, and spread to the formulas that read them', () => {
  const t = make({ A1: 'text' });
  const cases = { '=1/0': '#DIV/0!', '=AVERAGE(C1:C5)': '#DIV/0!', '=A1+1': '#VALUE!', '=NOPE(1)': '#NAME?', '=1+': '#ERROR!', '=A1:A2': '#ERROR!',
    '=(1': '#ERROR!', '=1 2': '#ERROR!', '=SUM()': '#ERROR!', '=ZZ1': '#REF!', '=A999999': '#REF!', '=1;2': '#ERROR!', '=2^9999': '#NUM!', '=constructor(1)': '#NAME?' };
  for (const [formula, error] of Object.entries(cases)) {
    t.set('B1', formula);
    assert.equal(t.get('B1'), error, formula);
  }
  t.set('B1', '=1/0');
  t.set('B2', '=B1+1');
  t.set('B3', '=SUM(B1:B2)');
  assert.equal(t.get('B2'), '#DIV/0!');
  assert.equal(t.get('B3'), '#DIV/0!');
  t.set('B1', '=2');
  assert.equal(t.get('B3'), 5);
});

test('an edit recalculates exactly the cells that depend on it, each once, precedents first', () => {
  const t = make({ A1: '1', B1: '=A1*2', C1: '=A1+1', D1: '=B1+C1', E1: '=D1+A1', F1: '7', G1: '=F1' });
  t.set('A1', '5');
  const order = t.recalculated();
  assert.deepEqual([...order].sort(), ['A1', 'B1', 'C1', 'D1', 'E1']);
  assert.ok(order.indexOf('D1') > order.indexOf('B1') && order.indexOf('D1') > order.indexOf('C1') && order.indexOf('E1') > order.indexOf('D1'));
  assert.equal(t.get('E1'), 21);
  t.set('F1', '8');
  assert.deepEqual(t.recalculated(), ['F1', 'G1']);
  t.set('F1', '8');
  assert.deepEqual(t.recalculated(), [], 'typing the same thing changes nothing');
});

test('replacing a formula drops what it used to read', () => {
  // one small range (kept cell by cell) and one large one (kept as a rectangle)
  const t = make({ A1: '1', B1: '2', C1: '=A1', D1: '=SUM(A1:A5)', E1: '=SUM(A1:A250)' });
  t.set('A1', '3');
  assert.deepEqual([...t.recalculated()].sort(), ['A1', 'C1', 'D1', 'E1']);
  t.set('C1', '=B1');
  t.set('D1', '9');
  t.set('E1', '=SUM(B1:B250)');
  t.set('A1', '4');
  assert.deepEqual(t.recalculated(), ['A1']);
  t.set('B1', '6');
  assert.deepEqual([...t.recalculated()].sort(), ['B1', 'C1', 'E1']);
  assert.equal(t.get('E1'), 6);
});

test('a large range notices changes inside it and only inside it', () => {
  const t = make({ B1: '=SUM(A1:A200)' });
  t.set('A150', '5');
  assert.deepEqual(t.recalculated(), ['A150', 'B1']);
  assert.equal(t.get('B1'), 5);
  t.set('A201', '5');
  assert.deepEqual(t.recalculated(), ['A201']);
});

test('cycles show an error, spread to readers, and clear when broken', () => {
  const t = make({ A1: '=A1+1' });
  assert.equal(t.get('A1'), '#CYCLE!');
  t.set('A1', '1');
  t.set('B1', '=A1+C1');
  t.set('C1', '=B1');
  t.set('D1', '=C1*2');
  t.set('E1', '=A1');
  assert.deepEqual(['B1', 'C1', 'D1', 'E1'].map(t.get), ['#CYCLE!', '#CYCLE!', '#CYCLE!', 1]);
  t.set('A1', '2');                                       // an input of the cycle changes: still a cycle
  assert.deepEqual(['B1', 'D1', 'E1'].map(t.get), ['#CYCLE!', '#CYCLE!', 2]);
  t.set('C1', '3');
  assert.deepEqual(['B1', 'C1', 'D1'].map(t.get), [5, 3, 6]);
});

test('cycles through ranges, small and large', () => {
  const small = make({ A3: '=SUM(A1:A5)' });
  assert.equal(small.get('A3'), '#CYCLE!');
  const large = make({ A1: '=B1', B1: '=SUM(A1:A200)' });
  assert.equal(large.get('A1'), '#CYCLE!');
  assert.equal(large.get('B1'), '#CYCLE!');
  large.set('A1', '4');
  assert.equal(large.get('B1'), 4);
});

for (const memo of [true, false]) {
  test(`a 10,000-cell chain and a cycle that long, memo ${memo ? 'on' : 'off'}`, () => {
    const s = createSheet(10000, 1);
    s.memo = memo;
    s.load(Array.from({ length: 10000 }, (_, r) => (r ? `=A${r}+1` : '1')));
    assert.equal(s.value(9999), 10000);
    s.set(0, '5');
    assert.equal(s.value(9999), 10004);
    if (memo) assert.equal(s.last.cells.length, 10000);
    s.set(0, '=A10000');
    assert.equal(s.value(5000).error, '#CYCLE!');
    s.set(0, '1');
    assert.equal(s.value(9999), 10000);
  });
}

test('random edits give the same values incrementally, from a fresh load, and with memo off', () => {
  const rows = 40, cols = 5, size = rows * cols;
  let n = 11;
  const random = k => (n = (n * 48271) % 2147483647) % k;
  const name = () => cellName(random(rows), random(cols));
  const content = () => [() => String(random(50)), () => '', () => `=${name()}+${name()}`, () => `=SUM(${name()}:${name()})`, () => `=${name()}*2`, () => 'word'][random(6)]();
  const texts = new Array(size).fill('');
  const live = createSheet(rows, cols), lazy = createSheet(rows, cols);
  lazy.memo = false;
  for (let step = 0; step < 600; step++) {
    // mostly small values and forward references, so that not everything ends up in a cycle
    const id = random(size), text = random(3) ? String(random(50)) : content();
    texts[id] = text;
    live.set(id, text);
    lazy.set(id, text);
    if (step % 20) continue;
    const fresh = createSheet(rows, cols);
    fresh.load(texts.slice());
    for (let i = 0; i < size; i++) {
      assert.deepEqual(live.value(i), fresh.value(i), `step ${step}, cell ${i}: ${texts[i]}`);
      assert.deepEqual(lazy.value(i), fresh.value(i), `memo off, step ${step}, cell ${i}: ${texts[i]}`);
    }
  }
});

test('the seed: its cascades reach what the README says they do', () => {
  const s = createSheet(1000, 20);
  s.load(seed(1000, 20));
  const set = (name, text) => { const p = parseName(name); s.set(s.id(p.row, p.col), text); return s.last.cells.length; };
  assert.equal(set('A1', '2'), 1000, 'the chain is all of column A');
  assert.equal(set('B1', '4'), 1001, 'B1 and all of column C');
  assert.equal(set('G1', '1'), 1 + 2 + 1 + 4, 'G1, its row total and average, D1, and the summaries of column G');
  assert.equal(s.value(s.id(999, 0)), 1001);
  assert.equal(s.value(s.id(0, 3)), Array.from({ length: 1000 }, (_, r) => Array.from({ length: 14 }, (_, c) => +s.raw(s.id(r, 6 + c))).reduce((a, b) => a + b)).reduce((a, b) => a + b));
});
