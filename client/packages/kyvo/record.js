// Experimental. The other way to leave out parts of core.js: record what runs need, instead of working it out from the source.
//
//   record()          a plugin for a test build (with __DEV__ true): the whole core, which logs `KYVO_USED <SWITCH> <why> @<line>:<column>,...`
//                     the first time each place in the bundle needs a part: where the element was made, or else what called
//                     kyvo, innermost first. test/record.js collects those into a list, and maps them to the source.
//   leaveOut(names)   a plugin for any build: switches those parts off. A development build then throws if one is needed.
//                     `{ memo: true }` as a second argument turns MEMO on (see core.js).
//
// The list is only as good as the runs it was recorded from.
const fs = require('fs');
const path = require('path');
const { specialized, SWITCHES } = require('./specialize');

const CORE = path.join(__dirname, 'core.js');
const rewrite = (name, change) => ({
  name,
  setup (build) {
    const core = fs.realpathSync(CORE);
    build.onLoad({ filter: /[\\/]core\.js$/, namespace: 'file' }, a =>
      fs.realpathSync(a.path) == core ? { contents: change(fs.readFileSync(core, 'utf8')), loader: 'js' } : undefined);
  }
});

// Each development check is written `!SWITCH && <the app needs it>`. Recording keeps every part in and asks only the second
// half. [what is there, what replaces it]; a change to core.js that loses one stops the build.
const CHECKS = [
  ['!ODD_KEYS && (el.key', 'true && (el.key'],
  ['if (!WATCH) leftOut', 'if (true) leftOut'],
  ["!INITS && typeof init == 'function'", "typeof init == 'function'"],
  ["!INITS && typeof init != 'function'", "typeof init != 'function'"],
  ['!EFFECT_DEPS && deps', 'deps'],
  ["!ANY_STYLE && name == 'style'", "name == 'style'"],
  ['!SPECIAL_ATTRS && (/', '(/'],
  ["!SVG && vnode.type == 'svg'", "vnode.type == 'svg'"],
  ['!REF_CHANGES && o && !n', 'o && !n'],
  ['if (!LOOSE_STYLES) {\n        const was', '{\n        const was'],
  ['!LATE_VALUES && orderMatters', 'orderMatters'],
  ['!MOVES && was.length', 'was.length'],
  ['!ROOTS && (!vnode', '(!vnode'],
  ['(!STRAYS)', '(true)'],
  ['!MOVES && swapping', 'swapping'],
  ['!UNSET && unset(', 'unset('],
  ['!WATCHERS && fns', 'fns']
];
const MADE = 'Object.freeze(el);';
const LEFT_OUT = /const leftOut = \(name, what\) => .*\n/;

function recording (code) {
  for (const [from, to] of CHECKS) {
    if (code.split(from).length != 2) throw new Error(`kyvo record: expected core.js to have this check once: ${from}`);
    code = code.replace(from, to);
  }
  if (!LEFT_OUT.test(code)) throw new Error('kyvo record: leftOut is not where it was in core.js');
  if (code.split(MADE).length != 2) throw new Error('kyvo record: h does not freeze what it made as it did in core.js');
  return code.replace(MADE, MADE + ' made.set(el, new Error().stack);').replace(LEFT_OUT, () => `const used = {}, made = new WeakMap();
const leftOut = (name, what, el) => {
  const at = [...(made.get(el) || new Error().stack).matchAll(/:(\\d+:\\d+)\\)?$/gm)].map(m => m[1]).join();
  if (!used[name + at]) { used[name + at] = 1; console.log('KYVO_USED ' + name + ' ' + what + ' @' + at); }
};
`);
}

function leaveOut (names, { memo } = {}) {
  const unknown = names.filter(n => !SWITCHES.includes(n));
  if (unknown.length) throw new Error('kyvo: there is no such part to leave out: ' + unknown.join(', '));
  const need = Object.fromEntries(SWITCHES.map(n => [n, !names.includes(n)]));
  return rewrite('kyvo-leave-out', code => specialized(code, need, memo));
}

module.exports = { record: () => rewrite('kyvo-record', recording), recording, leaveOut };
