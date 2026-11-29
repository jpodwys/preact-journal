// Formulas: a small recursive-descent parser that turns "=SUM(A1:A9)*2" into a closure. No eval.
// compile() also lists what the formula reads, which is all the dependency graph needs.
// Cells are numbered row * cols + col.

// An error is a value. One object per kind, so it is cheap to throw and easy to compare.
const error = code => Object.freeze({ error: code });
export const CYCLE = error('#CYCLE!'), DIV0 = error('#DIV/0!'), VALUE = error('#VALUE!'), REF = error('#REF!'),
  NAME = error('#NAME?'), SYNTAX = error('#ERROR!'), NUM = error('#NUM!');
export const isError = v => v !== null && typeof v == 'object';

export const colName = c => (c < 26 ? '' : colName(Math.floor(c / 26) - 1)) + String.fromCharCode(65 + (c % 26));
export const cellName = (row, col) => colName(col) + (row + 1);

// "AB12" -> { row: 11, col: 27 }, or null if it is not a cell name.
export function parseName(name) {
  const m = /^\$?([A-Z]{1,3})\$?([0-9]{1,7})$/i.exec(name);
  if (!m) return null;
  let col = 0;
  for (const ch of m[1].toUpperCase()) col = col * 26 + ch.charCodeAt(0) - 64;
  return { row: m[2] - 1, col: col - 1 };
}

const number = v => {
  if (typeof v == 'number') return v;
  if (v === null) return 0;                    // an empty cell
  if (typeof v == 'boolean') return +v;
  throw isError(v) ? v : VALUE;
};
const finite = n => { if (Number.isFinite(n)) return n; throw NUM; };

const OPERATORS = {
  '+': (a, b) => number(a) + number(b),
  '-': (a, b) => number(a) - number(b),
  '*': (a, b) => number(a) * number(b),
  '/': (a, b) => { const d = number(b); if (!d) throw DIV0; return number(a) / d; },
  '^': (a, b) => finite(number(a) ** number(b)),
  '=': (a, b) => (a ?? 0) === (b ?? 0),
  '<>': (a, b) => (a ?? 0) !== (b ?? 0),
  '<': (a, b) => number(a) < number(b),
  '>': (a, b) => number(a) > number(b),
  '<=': (a, b) => number(a) <= number(b),
  '>=': (a, b) => number(a) >= number(b)
};

// Aggregates see every number among their arguments; empty cells and text inside a range are skipped.
const AGGREGATES = {
  SUM: (sum) => sum,
  AVERAGE: (sum, count) => { if (!count) throw DIV0; return sum / count; },
  MIN: (sum, count, min) => (count ? min : 0),
  MAX: (sum, count, min, max) => (count ? max : 0),
  COUNT: (sum, count) => count
};
const SCALARS = {
  ABS: [1, a => Math.abs(number(a))],
  ROUND: [2, (a, d) => { const f = 10 ** number(d); return Math.round(number(a) * f) / f; }]
};

const TOKEN = /\s*(?:([0-9]*\.?[0-9]+(?:e[+-]?[0-9]+)?)|"([^"]*)"|(\$?[A-Z]+\$?[0-9]+)|([A-Z]+)|(<>|<=|>=|[-+*/^=<>():,]))/iy;

function tokenize(text) {
  const out = [];
  TOKEN.lastIndex = 0;
  while (TOKEN.lastIndex < text.length) {
    const at = TOKEN.lastIndex, m = TOKEN.exec(text);
    if (!m) { if (!text.slice(at).trim()) break; throw SYNTAX; }
    if (m[1] !== undefined) out.push({ number: +m[1] });
    else if (m[2] !== undefined) out.push({ string: m[2] });
    else if (m[3]) out.push({ ref: m[3] });
    else if (m[4]) out.push({ name: m[4].toUpperCase() });
    else out.push({ op: m[5] });
  }
  return out;
}

// `source` is the text after "=". Returns { refs, ranges, run(get) }, where get(id) is the value of another cell.
export function compile(source, rows, cols) {
  const refs = [], ranges = [];
  let tokens, at = 0;
  const peek = () => tokens[at] || {};
  const eat = op => (peek().op === op ? ++at : 0);
  const need = op => { if (!eat(op)) throw SYNTAX; };

  const cell = text => {
    const p = parseName(text);
    if (!p || p.row < 0 || p.row >= rows || p.col >= cols) throw REF;
    return p;
  };

  const binary = (next, ops) => () => {
    let left = next();
    while (ops.includes(peek().op)) {
      const apply = OPERATORS[tokens[at++].op], a = left, b = next();
      left = get => apply(a(get), b(get));
    }
    return left;
  };

  // An argument of an aggregate: a range, or any expression (which then must be a number, or an empty cell).
  const argument = () => {
    if (tokens[at]?.ref && tokens[at + 1]?.op === ':' && tokens[at + 2]?.ref) {
      const a = cell(tokens[at].ref), b = cell(tokens[at + 2].ref);
      at += 3;
      const range = { r0: Math.min(a.row, b.row), r1: Math.max(a.row, b.row), c0: Math.min(a.col, b.col), c1: Math.max(a.col, b.col) };
      ranges.push(range);
      return (get, each) => {
        for (let r = range.r0; r <= range.r1; r++) {
          for (let c = range.c0; c <= range.c1; c++) each(get(r * cols + c));
        }
      };
    }
    const value = expression();
    return (get, each) => { const v = value(get); each(v === null ? null : number(v)); };
  };

  const list = item => {
    const items = [];
    need('(');
    if (!eat(')')) { do items.push(item()); while (eat(',')); need(')'); }
    return items;
  };

  const call = name => {
    const reduce = AGGREGATES[name];
    if (reduce) {
      const args = list(argument);
      if (!args.length) throw SYNTAX;
      return get => {
        let sum = 0, count = 0, min = Infinity, max = -Infinity;
        const each = v => {
          if (typeof v == 'number') { sum += v; count++; if (v < min) min = v; if (v > max) max = v; }
          else if (isError(v)) throw v;
        };
        for (const arg of args) arg(get, each);
        return reduce(sum, count, min, max);
      };
    }
    if (name === 'IF') {
      const [test, yes, no, extra] = list(expression);
      if (!no || extra) throw SYNTAX;
      return get => (number(test(get)) ? yes(get) : no(get));
    }
    const scalar = SCALARS[name];
    if (!scalar) throw NAME;
    const args = list(expression);
    if (args.length !== scalar[0]) throw SYNTAX;
    return get => scalar[1](...args.map(a => a(get)));
  };

  const primary = () => {
    const t = tokens[at++];
    if (!t) throw SYNTAX;
    if (t.number !== undefined) { const n = t.number; return () => n; }
    if (t.string !== undefined) { const s = t.string; return () => s; }
    if (t.ref) {
      const p = cell(t.ref), id = p.row * cols + p.col;
      refs.push(id);
      return get => { const v = get(id); if (isError(v)) throw v; return v; };
    }
    if (t.name) return call(t.name);
    if (t.op === '(') { const inner = expression(); need(')'); return inner; }
    throw SYNTAX;
  };

  const power = () => {
    const base = primary();
    if (!eat('^')) return base;
    const exponent = unary();
    return get => OPERATORS['^'](base(get), exponent(get));
  };
  const unary = () => {
    if (eat('+')) return unary();
    if (!eat('-')) return power();
    const value = unary();
    return get => -number(value(get));
  };
  const product = binary(unary, ['*', '/']);
  const sum = binary(product, ['+', '-']);
  const expression = binary(sum, ['=', '<>', '<', '>', '<=', '>=']);

  try {
    tokens = tokenize(source);
    const run = expression();
    if (at < tokens.length) throw SYNTAX;
    return { refs, ranges, run };
  } catch (e) {
    if (!isError(e)) throw e;
    return { refs: [], ranges: [], run: () => { throw e; } };    // a broken formula shows its error and reads nothing
  }
}
