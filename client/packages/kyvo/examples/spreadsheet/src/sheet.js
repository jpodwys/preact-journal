// The sheet: what was typed in each cell, the computed values, and who depends on whom. Plain JavaScript, no kyvo.
//
// Memoization is one array: values[id] is the computed value of a cell, and reading it costs an index. An edit
// recalculates only the cells that depend on what changed, each once, precedents first.
// With memo off (for comparison) nothing is kept between renders: values are worked out when read.
import { compile, CYCLE, isError } from './formula.js';

// A range of up to this many cells is entered in the graph cell by cell. Larger ones are kept as rectangles and checked
// one by one, so SUM(A1:A10000) does not cost 10,000 graph entries.
const SMALL_RANGE = 100;

const literal = text => {
  if (text === '') return null;
  const n = Number(text);
  return Number.isFinite(n) && text.trim() !== '' ? n : text;
};
const area = r => (r.r1 - r.r0 + 1) * (r.c1 - r.c0 + 1);

export function createSheet(rows, cols) {
  const size = rows * cols;
  let raws = new Array(size).fill('');
  let values = new Array(size).fill(null);
  const formulas = new Map();        // id -> compiled formula
  const dependents = new Map();      // id -> Set of formula cells that read it directly
  let wide = [];                     // { r0, r1, c0, c1, id }: large ranges and the formula that reads each
  let memo = true;
  let cache = new Map();             // memo off: values worked out since the last newPass()
  let cycles = false;                // has any cell ever been circular? Until then there is nothing to look for

  // ---------------------------------------------------------------- the graph
  const eachSmallPrecedent = (f, fn) => {
    for (const p of f.refs) fn(p);
    for (const r of f.ranges) {
      if (area(r) > SMALL_RANGE) continue;
      for (let row = r.r0; row <= r.r1; row++) for (let col = r.c0; col <= r.c1; col++) fn(row * cols + col);
    }
  };

  function link(id, f) {
    eachSmallPrecedent(f, p => {
      let set = dependents.get(p);
      if (!set) dependents.set(p, (set = new Set()));
      set.add(id);
    });
    for (const r of f.ranges) if (area(r) > SMALL_RANGE) wide.push({ ...r, id });
  }

  function unlink(id, f) {
    eachSmallPrecedent(f, p => dependents.get(p)?.delete(id));
    if (f.ranges.some(r => area(r) > SMALL_RANGE)) wide = wide.filter(w => w.id !== id);
  }

  function eachDependent(id, fn) {
    const set = dependents.get(id);
    if (set) for (const d of set) fn(d);
    if (!wide.length) return;
    const row = (id / cols) | 0, col = id % cols;
    for (const w of wide) if (row >= w.r0 && row <= w.r1 && col >= w.c0 && col <= w.c1) fn(w.id);
  }

  // A formula that reads a circular cell is circular too, even if an IF or an earlier error would hide that.
  const readsCycle = (f, get) => {
    if (!cycles) return false;
    const circular = p => formulas.has(p) && get(p) === CYCLE;
    if (f.refs.some(circular)) return true;
    for (const r of f.ranges) {
      for (let row = r.r0; row <= r.r1; row++) for (let col = r.c0; col <= r.c1; col++) if (circular(row * cols + col)) return true;
    }
    return false;
  };

  // ---------------------------------------------------------------- evaluation
  const run = (f, get) => {
    try { return f.run(get); }
    catch (e) { if (isError(e)) return e; throw e; }
  };
  const stored = id => values[id];

  function evaluate(id) {
    const f = formulas.get(id);
    values[id] = !f ? literal(raws[id]) : readsCycle(f, stored) ? CYCLE : run(f, stored);
  }

  // Recalculates `changed` and everything that depends on them. Each cell waits until the affected cells it reads are
  // done (a topological sort); whatever never stops waiting is in a cycle, or reads one.
  function recalculate(changed) {
    const affected = [...changed], seen = new Set(changed), waiting = new Map();
    for (let i = 0; i < affected.length; i++) {
      eachDependent(affected[i], d => {
        waiting.set(d, (waiting.get(d) || 0) + 1);
        if (!seen.has(d)) { seen.add(d); affected.push(d); }
      });
    }
    const ready = affected.filter(id => !waiting.get(id));
    for (let i = 0; i < ready.length; i++) {
      evaluate(ready[i]);
      eachDependent(ready[i], d => {
        const left = waiting.get(d) - 1;
        waiting.set(d, left);
        if (!left) ready.push(d);
      });
    }
    if (ready.length < affected.length) {
      cycles = true;
      for (const id of affected) if (waiting.get(id)) { values[id] = CYCLE; ready.push(id); }
    }
    return ready;                     // in the order they were worked out
  }

  // Memo off: the value of one cell, worked out from its precedents. A stack, not recursion, because chains are long.
  function derive(root) {
    const stack = [root], open = new Set();
    const get = id => (formulas.has(id) ? cache.get(id) : literal(raws[id]));
    while (stack.length) {
      const id = stack[stack.length - 1], f = formulas.get(id);
      if (cache.has(id)) { stack.pop(); continue; }
      if (!open.has(id)) {
        open.add(id);
        let cycle = false;
        const need = p => {
          if (!formulas.has(p) || cache.has(p)) return;
          if (open.has(p)) cycle = true;
          else stack.push(p);
        };
        for (const p of f.refs) need(p);
        for (const r of f.ranges) for (let row = r.r0; row <= r.r1; row++) for (let col = r.c0; col <= r.c1; col++) need(row * cols + col);
        if (cycle) { cycles = true; cache.set(id, CYCLE); }
        continue;
      }
      cache.set(id, readsCycle(f, get) ? CYCLE : run(f, get));
      open.delete(id);
      stack.pop();
    }
    return cache.get(root);
  }

  // ---------------------------------------------------------------- changes
  function put(id, text) {
    const old = formulas.get(id);
    if (old) { unlink(id, old); formulas.delete(id); }
    raws[id] = text;
    if (text[0] === '=') {
      const f = compile(text.slice(1), rows, cols);
      formulas.set(id, f);
      link(id, f);
    }
  }

  function recalculateAll() {
    // everything that holds something is "changed"
    const all = [];
    for (let id = 0; id < size; id++) {
      if (formulas.has(id)) all.push(id);
      else values[id] = literal(raws[id]);
    }
    return recalculate(all);
  }

  const sheet = {
    rows, cols,
    // what the last change did: the cells recalculated and how long that took
    last: { cells: [], ms: 0 },
    id: (row, col) => row * cols + col,
    raw: id => raws[id],
    value(id) {
      if (memo) return values[id];
      return formulas.has(id) ? derive(id) : literal(raws[id]);
    },

    // Applies [[id, text], ...] together, then recalculates once.
    setMany(changes) {
      const start = performance.now(), ids = new Set();
      for (const [id, text] of changes) {
        if (raws[id] === text) continue;
        put(id, text);
        ids.add(id);
      }
      if (memo) sheet.last = { cells: recalculate([...ids]), ms: 0 };
      else { cache = new Map(); sheet.last = { cells: [], ms: 0 }; }
      sheet.last.ms = performance.now() - start;
    },
    set: (id, text) => sheet.setMany([[id, text]]),

    // Replaces the whole content. `texts` has one string per cell.
    load(texts) {
      const start = performance.now();
      formulas.clear(); dependents.clear(); wide = []; cache = new Map(); cycles = false;
      raws = texts;
      values = new Array(size).fill(null);
      for (let id = 0; id < size; id++) {
        if (texts[id][0] !== '=') continue;
        const f = compile(texts[id].slice(1), rows, cols);
        formulas.set(id, f);
        link(id, f);
      }
      const cells = memo ? recalculateAll() : [];
      sheet.last = { cells, ms: performance.now() - start };
    },
    recalculateAll: () => recalculateAll().length,

    get memo() { return memo; },
    set memo(on) {
      memo = !!on;
      cache = new Map();
      if (memo) recalculateAll();
    },
    // Called at the start of each render: with memo off, nothing survives from the last one.
    newPass() { if (!memo) cache = new Map(); },
    formulaCount: () => formulas.size
  };
  return sheet;
}
