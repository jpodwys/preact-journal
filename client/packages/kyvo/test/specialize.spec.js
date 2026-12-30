// The build plugin that drops the parts of core.js an app cannot need.  node --test client/packages/kyvo/test/specialize.spec.js
// Most of these are the ways an app can need a feature without saying so plainly: a mistake there is a broken app.
const { test } = require('node:test'), assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path'), esbuild = require('esbuild');
const specialize = require('../specialize');
const kyvo = path.resolve(__dirname, '..'), IMPORT = `import { h, render, state, effect, ref } from ${JSON.stringify(kyvo + '/core.js')};\n`;

async function build(files, { define = { __DEV__: 'false' }, plugins = [], ...rest } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kyvo-'));
  if (typeof files == 'string') files = { 'main.js': IMPORT + files };
  for (const f in files) fs.writeFileSync(path.join(dir, f), files[f]);
  let need;
  try {
    const r = await esbuild.build({ entryPoints: [path.join(dir, 'main.js')], bundle: true, write: false, outdir: 'out', minify: true, loader: { '.js': 'jsx' }, jsx: 'transform', jsxFactory: 'h',
      define, plugins: [specialize({ log: n => { need = n; } }), ...plugins], logLevel: 'silent', ...rest });
    return { need, kept: need && Object.keys(need).filter(k => need[k] && !RECORDED.includes(k)), code: r.outputFiles.map(f => f.text).join('\n') };
  } finally { fs.rmSync(dir, { recursive: true }); }
}
// This plugin always keeps these, so no case lists them.
const { RECORDED } = specialize, ANALYZED = specialize.SWITCHES.filter(s => !RECORDED.includes(s));
test('what only a recording can tell is kept', async () => { const { need } = await build("render(<i/>, document.body);"); for (const k of RECORDED) assert.ok(need[k], k); });
const ATTRS = ['ANY_STYLE', 'LATE_VALUES', 'SPECIAL_ATTRS', 'LOOSE_STYLES'];
// The switches that most of these cases are not about have their own, below.
const LATER = ['SVG', 'WATCH', 'ROOTS', 'REF_CHANGES', 'ODD_KEYS'];
const keeps = (name, code, expected) => test(name, async () => assert.deepEqual((await build(code)).kept.filter(k => !LATER.includes(k)), expected));
const keepsAll = (name, code, expected) => test(name, async () => assert.deepEqual((await build(code)).kept, expected));
const app = jsx => `render(${jsx}, document.body);`;

// ---- what may go
keeps('a plain app needs none of them', `const A = ({ n }) => { const s = state({ a: 1 }); effect(() => () => {}); return <div class="x" style={{ top: n + 'px' }} onclick={() => s.a++}>{n}</div>; };` + app('<A n={1}/>'), []);
keeps('props spread from a component are followed to its call sites', `const Icon = props => <svg {...props}><path d="x"/></svg>; const A = () => <div><Icon class="a" key="k"/><Icon onclick={f}/></div>; const f = () => {};` + app('<A/>'), []);
keeps('through two components, and a rest', `const In = ({ a, ...rest }) => <b {...rest}>{a}</b>; const Out = props => <In {...props} class="z"/>;` + app('<Out a="1" id="i"/>'), []);
keeps('a value on a plain text input', app('<div><input type="text" value="a"/><input value="b"/></div>'), []);
keeps('a local variable that shares a name with h or effect', `const size = el => { const h = el.height, effect = [h]; return [h, effect]; }; console.log(size({}));` + app('<div/>'), []);
keeps('a component\'s own props called style, value or form', `const A = ({ style, value, form }) => <i>{style}{value}{form}</i>;` + app('<A style="s" value="v" form="f"/>'), []);

// ---- a `rest` taken out of the props inside the component, as Exit does
const wrap = (body, use) => `const x = window.x; const W = props => { const { tag = 'div', children, ...rest } = props; ${body} };` + app(use);
const make = 'return h(tag, { ...rest, ref: () => {} }, ...children);';
keeps('a rest is followed to the call sites', wrap(make, '<W tag="ul" class="a"/>'), []);
keeps('a rest does not hold what was taken out before it', wrap(make.replace('tag, {', '"i", {'), '<W tag={x}/>'), []);
keeps('a string style in a rest', wrap(make, '<W style="top:0"/>'), ['ANY_STYLE', 'LOOSE_STYLES']);
keeps('innerHTML in a rest', wrap(make, '<W innerHTML={x}/>'), ['SPECIAL_ATTRS']);
keeps('checked in a rest', wrap(make, '<W tag="input" checked/>'), ['LATE_VALUES']);
for (const [name, code] of Object.entries({
  'a rest of unknown props': wrap(make, '<W {...x}/>'),
  'a rest that is written to': wrap('rest.style = x;' + make, '<W/>'),
  'a rest that is handed on': wrap('x.f(rest);' + make, '<W/>'),
  'a rest that is reassigned': wrap(make, '<W/>').replace('const { tag', 'let { tag').replace('return h', 'rest = x; return h'),
  'a rest of something else': wrap(make, '<W/>').replace('} = props', '} = x'),
  'a rest inside a pattern': wrap(make, '<W/>').replace('...rest }', 'more: { ...rest } }'),
  'a rest from a loop': `const x = window.x; const W = () => { for (const { a, ...rest } of x) return <i {...rest}/>; };` + app('<W/>'),
  'a wrapper that is also used as a value': wrap(make, '<W/>') + 'window.f(W);'
})) test(name + ' keeps every attribute feature', async () => { const { need } = await build(code); for (const s of ['ANY_STYLE', 'LATE_VALUES', 'SPECIAL_ATTRS']) assert.ok(need[s], s); });

// ---- Exit and lazy
const helped = (code, more = {}) => build({ ...more, 'main.js': IMPORT + `import { Exit, lazy } from ${JSON.stringify(kyvo + '/helpers.js')}; const x = window.x;` + code }).then(r => r.kept);
test('Exit: only what it is given counts', async () => {
  const list = '{x.map(y => <li key={y}/>)}</Exit>';
  assert.deepEqual(await helped(app('<Exit tag="ul" class="a">' + list)), ['EFFECT_DEPS', 'LOOSE_STYLES', 'MOVES', 'REF_CHANGES', 'ODD_KEYS']);
  assert.deepEqual(await helped(app('<Exit style="top:0">' + list)), ['EFFECT_DEPS', 'ANY_STYLE', 'LOOSE_STYLES', 'MOVES', 'REF_CHANGES', 'ODD_KEYS']);
  assert.ok((await helped(app('<Exit tag="svg">' + list))).includes('SVG'));
  assert.ok((await helped(app('<Exit tag={x}>' + list))).includes('SVG'));
  assert.deepEqual(await helped(app('<Exit {...x}>' + list)), ANALYZED.filter(s => s != 'INITS' && s != 'WATCH'));
});
test('lazy: a page that reads its props needs nothing more, one that spreads them keeps every attribute feature', async () => {
  const page = body => ({ 'page.js': IMPORT + `export default ${body};` });
  for (const use of [`const L = lazy(() => import('./page.js')); ` + app('<L id="1"/>'), `const L = lazy(() => import('./page.js')); const table = [L]; const P = table[x]; ` + app('<P id="1"/>')]) {
    const kept = await helped(use, page('({ id }) => <p>{id}</p>'));
    for (const s of ['ANY_STYLE', 'LATE_VALUES', 'SPECIAL_ATTRS']) assert.ok(!kept.includes(s), s);
    for (const body of ['props => <p {...props}/>', '({ id, ...rest }) => <p {...rest}/>', 'props => { const { id, ...rest } = props; return <p {...rest}/>; }', 'props => h("p", props)']) {
      const spread = await helped(use, page(body));
      for (const s of ATTRS) assert.ok(spread.includes(s), body + ' ' + s);
    }
  }
  assert.ok((await helped(`const Page = p => <p {...p}/>; const L = lazy(() => Promise.resolve(Page)); ` + app('<div><L/><Page/></div>'))).includes('ANY_STYLE'));
});

// ---- effects
keeps('deps', `const A = () => { effect(() => {}, [1]); return <i/>; };` + app('<A/>'), ['EFFECT_DEPS']);
keeps('deps in spread arguments', `const A = () => { const a = [() => {}, [1]]; effect(...a); return <i/>; };` + app('<A/>'), ['EFFECT_DEPS']);
keeps('effect under another name', `const run = effect; const A = () => { run(() => {}, [1]); return <i/>; };` + app('<A/>'), ['EFFECT_DEPS']);
keeps('effect handed to a function', `const use = f => f(() => {}, [1]); const A = () => { use(effect); return <i/>; };` + app('<A/>'), ['EFFECT_DEPS']);
test('deps used only inside a helper: Exit keeps them, listen does not', async () => {
  const main = (name, jsx) => ({ 'main.js': IMPORT + `import { ${name} } from ${JSON.stringify(kyvo + '/helpers.js')};\n` + jsx });
  assert.ok((await build(main('Exit', app('<Exit><i key="a"/></Exit>')))).need.EFFECT_DEPS);
  assert.deepEqual((await build(main('listen', `const A = () => { listen(window, 'x', () => {}); return <i/>; };` + app('<A/>')))).kept, []);
});

// ---- styles
for (const [name, v] of [['a string', '"top:0"'], ['a variable', 'x'], ['a custom property', '{ "--a": 1 }'], ['a spread', '{ ...x }'], ['a computed key', '{ [x]: 1 }'], ['a condition', 'x && { top: 0 }']])
  keeps('a style that is ' + name, `const x = window.x;` + app(`<i style={${v}}/>`), ['ANY_STYLE', 'LOOSE_STYLES']);
keeps('a string style passed through a component', `const A = p => <i {...p}/>;` + app('<A style="top:0"/>'), ['ANY_STYLE', 'LOOSE_STYLES']);
keeps('a style prop used by name', `const A = ({ style }) => <i style={style}/>;` + app('<A style={{ top: 0 }}/>'), ['ANY_STYLE', 'LOOSE_STYLES']);

// ---- a style that can lose keys, or be compared with another element's
const L = ['LOOSE_STYLES'], comp = body => `const x = window.x; const B = () => <b/>; const E = () => { effect(() => {}); return <b/>; }; const F = () => { x.f(); return <b/>; }; const G = p => <b {...p}><u/></b>; const A = () => ${body};` + app('<A/>');
for (const [name, body] of Object.entries({
  'that is always there': `<i><b style={{ top: x + 'px' }}/></i>`,
  'on an element that comes and goes': `<i>{x && <b style={{ top: x + 'px' }}/>}</i>`,
  'next to another type of element': `<i>{x ? <b style={{ top: '1px' }}/> : <u/>}</i>`,
  'in place of a component': `<i>{x ? <u style={{ top: '1px' }}/> : <B/>}</i>`,
  'made by a function called once': `{ const f = () => <b style={{ top: '1px' }}/>; return <i>{f()}</i>; }`,
  'where another element of the type has the same keys': `x ? <b style={{ top: '1px', left: 0 }}/> : <b style={{ left: '1px', top: 0 }}/>`,
  'after text and conditions': `<i>{'a'}{x > 1 && <u/>}<b style={{ top: '1px' }}/></i>`
})) keeps('a style ' + name, comp(body), []);
for (const [name, body] of Object.entries({
  'where another element of the type has none': `<i>{x ? <b style={{ top: '1px' }}/> : <b/>}</i>`,
  'where another element of the type has other keys': `x ? <b style={{ top: '1px' }}/> : <b style={{ left: '1px' }}/>`,
  'with two returns': `{ if (x) return <b/>; return <b style={{ top: '1px' }}/>; }`,
  'that takes turns with something unknown a component returns': `{ if (x) return x.y; return <b style={{ top: '1px' }}/>; }`,
  'that takes turns with a variable that is reassigned': `{ let v = <u/>; if (x) v = x.y; return x.z ? v : <b style={{ top: '1px' }}/>; }`,
  'whose parent can be another element': `x ? <i><b style={{ top: '1px' }}/></i> : <i><b/></i>`,
  'after a child that can be an array': `<i>{x}<b style={{ top: '1px' }}/></i>`,
  'in place of an unknown child': `<i>{x || <b style={{ top: '1px' }}/>}</i>`,
  'in a list': `<i>{x.map(y => <b style={{ top: '1px' }}/>)}</i>`,
  'given to a component as a child': `<B><b style={{ top: '1px' }}/></B>`,
  'made by a function that is handed on': `{ const f = () => <b style={{ top: '1px' }}/>; x.f = f; return <i>{f()}</i>; }`,
  'kept in a variable': `{ const v = <b style={{ top: '1px' }}/>; return <i>{x ? <b/> : v}</i>; }`,
  'with a value that can be null': `<b style={{ top: x }}/>`,
  'with a value that can be missing': `<b style={{ top: x ? '1px' : null }}/>`,
  'that is spread in': `<b {...(x && { style: { top: '1px' } })}/>`
})) keeps('a style ' + name, comp(body), L);

// ---- keys that can move
const M = ['LOOSE_STYLES', 'MOVES'];
for (const [name, body] of Object.entries({
  'in one place': `<i>{x && <b key="a"/>}<u key={x.id}/></i>`.replace('<u key={x.id}/>', '<u key="b"/>'),
  'one of two in the same place': `<i>{x ? <b key="a"/> : <b key={x + '-b'}/>}</i>`,
  'told apart by how they end': `<i><b key={x.id + '-left'}/><b key={x.id + '-right'}/></i>`,
  'told apart by how they start': "<i><b key={'a-' + x}/><b key={`b-${x}`}/></i>",
  'before a component that is only elements': `<i><b key={'a' + x}/><G key={'b' + x} class="c"/></i>`,
  'after an element with a ref': `<i><b key={'a' + x} ref={() => {}}/><b key={'b' + x}/></i>`,
  'before an element with a ref that stays': `<i><b key={'a' + x}/><u ref={() => {}}/></i>`,
  'before another with content that can only be text': `<i><b key={'a' + x}/><b key={'b' + x}>{x}</b></i>`,
  'before a component that calls something': `<i><b key={'a' + x}/><F key={'b' + x}/></i>`,
  'that fits another type of element, both with nothing to clean up': `<i><b key={'a' + x}/><u key={x + 'b'}>{x}</u></i>`,
  'made by a function called once': `{ const f = () => <b key="a"/>; return <i>{f()}</i>; }`,
  'in a variable used once': `{ const v = x && <b key="a"/>; return <i><u/>{v}</i>; }`,
  'in an array of fixed length': `<i>{[<u/>, <b key="a"/>]}<b key="b"/></i>`,
  'in a parent that can take another\'s place': `x ? <i><b key="a"/></i> : <i><u/></i>`,
  'in a parent that can take the place of one with a silent list': `x ? <i><b key="a"/></i> : <i>{x.map(() => <u/>)}</i>`,
  'as what a component returns': `<b key={x}/>`,
  'alone in its parent': `<i><b key={x}/></i>`
})) keeps('a key ' + name, comp(body), []);
for (const [name, body] of Object.entries({
  'in a list': `<i>{x.map(y => <b key={y}/>)}</i>`,
  'on a component in a list': `<i>{x.map(y => <B key={y}/>)}</i>`,
  'at two positions': `<i>{x && <b key="a"/>}{!x && <b key="a"/>}</i>`,
  'that may equal another': `<i><b key={x.a}/><b key={x.b}/></i>`,
  'that may equal a fixed one': `<i><b key={x.a}/><b key="b"/></i>`,
  'whose start fits another': `<i><b key={'a' + x}/><b key={'ab' + x}/></i>`,
  'whose text a fixed one fits': `<i><b key={'a' + x}/><b key="ab"/></i>`,
  'at two positions of parents that can take each other\'s place': `x ? <i><b key="a"/></i> : <i><u/><b key="a"/></i>`,
  'after a child that can be an array': `<i>{x}<b key="a"/></i>`,
  'given to a component as a child': `<B><b key="a"/></B>`,
  'made by a function called in two places': `{ const f = () => <b key="a"/>; return <i>{x && f()}{!x && f()}</i>; }`,
  'made by a function called in a list': `{ const f = () => <b key="a"/>; return <i>{x.map(() => f())}</i>; }`,
  'made by a function that is handed on': `{ const f = () => <b key="a"/>; return <i>{x.map(f)}</i>; }`,
  'in a variable that is reassigned': `{ let v = <b key="a"/>; if (x) v = <E/>; return <i>{v}</i>; }`,
  'in an array under a condition': `<i>{x && [<u/>, <b key="a"/>]}</i>`,
  'after an array under a condition': `<i>{x && [<u/>, <u/>]}<b key="a"/></i>`,
  'kept in a variable': `{ const v = <b key="a"/>; return x ? <i>{v}</i> : <i><u/>{v}</i>; }`,
  'before another with a ref': `<i><b key={'a' + x}/><b key={'b' + x} ref={() => {}}/></i>`,
  'before another with a ref inside': `<i><b key={'a' + x}/><b key={'b' + x}><u ref={() => {}}/></b></i>`,
  'before a component with an effect': `<i><b key={'a' + x}/><E key={'b' + x}/></i>`,
  'before a component given a ref to spread': `<i><b key={'a' + x}/><G key={'b' + x} ref={() => {}}/></i>`,
  'before an unkeyed element with a ref that takes turns with a keyed one': `<i><b key={'a' + x}/>{x ? <b key={'b' + x}/> : <u ref={() => {}}/>}</i>`,
  'before an element that listens for blur': `<i><b key={'a' + x}/><b key={'b' + x} onblur={() => {}}/></i>`,
  'that fits another type of element, the first with a ref': `<i><b key={'a' + x} ref={() => {}}/><u key={x + 'b'}/></i>`,
  'that fits another type of element, the second with a ref': `<i><b key={'a' + x}/><u key={x + 'b'} ref={() => {}}/></i>`,
  'before a list': `<i><b key={'a' + x}/>{x.map(y => <E/>)}</i>`,
  'before a custom element': `<i><b key={'a' + x}/><my-tag key={'b' + x}/></i>`,
  'in a parent that can take the place of one with a list of effects': `x ? <i><b key="a"/></i> : <i>{x.map(() => <E/>)}</i>`,
  'in a parent that can take the place of one with something unknown and an effect': `x ? <i><u/><b key="a"/></i> : <i>{x.y}<E/></i>`,
  'in a parent that can take the place of a longer one with an effect': `x ? <i><b key="a"/></i> : <i><u/><E/></i>`,
  'in a parent made in one of two places, one with an effect': `{ const f = () => x ? <i><b key="a"/></i> : <i><u/><E/></i>; return <p>{f()}</p>; }`,
  'spread into a component': `<i>{x.map(y => <B {...y}/>)}</i>`,
  'written later': `{ const v = <b/>; v.key = x; return <i>{v}<u/></i>; }`,
  'put on a copy': `{ const v = <b/>; return <i>{{ ...v, key: x }}<u/></i>; }`
})) keeps('a key ' + name, comp(body), M);
keeps('children taken out of an element', comp(`{ const v = <i><b key="a"/></i>; return x ? v : <i><u/>{v.props.children}</i>; }`), M);
keeps('a list without keys', comp(`<i>{x.map(y => <b>{y}</b>)}</i>`), []);

// ---- where an element with something to clean up can get to: `{x.y}` next to a key is only text if none can be behind it
const two = '<i><b key={"a" + x}/><b key={"b" + x}>{x.y}</b></i>', R = '<u ref={() => {}}/>';
const held = (top, body) => `const x = window.x; const E = () => { effect(() => {}); return <b/>; }; ${top}; const A = () => ${body};` + app('<A/>');
for (const [name, code] of Object.entries({
  'made in place': held('', `<p>${R}${two}</p>`),
  'in a variable that only becomes a child': held('', `{ const v = ${R}; return <p>${two}{x && v}</p>; }`),
  'in a table that is only read for what a component returns': held(`const pages = { a: <E/>, b: ${R} }; const Page = () => pages[x]`, `<p><Page/>${two}</p>`),
  'in an array that is only read by position': held(`const pages = [<E/>]`, `<p>${two}{pages[0]}</p>`),
  'as what a component returns under a condition': held(`const P = () => { if (x) return ${R}; return x ? <E/> : null; }`, `<p><P/>${two}</p>`)
})) keeps('an element with a ref or effect ' + name, code, []);
for (const [name, code] of Object.entries({
  'in a store': held(`x.y = ${R}`, two),
  'in a list': held('', `<p>${two}{x.map(() => ${R})}</p>`),
  'in a table that is handed on': held(`const pages = { a: <E/> }; x.f(pages)`, two),
  'in a table that is written to': held(`const pages = { a: <E/> }; pages.b = x`, two),
  'in a table whose method is called': held(`const pages = [<E/>]`, `<p>${two}{pages.at(0)}</p>`),
  'in a table that is spread': held(`const pages = { a: <E/> }, more = { ...pages }`, two),
  'in a table inside a table': held(`const pages = { a: { b: <E/> } }`, `<p>${two}{pages.a.b}</p>`),
  'in a variable that is reassigned': held(`let v = <E/>; v = x`, two),
  'as a prop': held(`const B = p => <b>{p.icon}</b>`, `<p><B icon={${R}}/>${two}</p>`),
  'as a component\'s child': held(`const B = p => <b>{p.children}</b>`, `<p><B>${R}</B>${two}</p>`),
  'as what a plain function returns': held(`const f = () => ${R}; x.y = f()`, two),
  'inside another one that gets loose': held(`x.y = <p><i>${R}</i></p>`, two),
  'in a component that gets loose': held(`const B = () => <b><E/></b>; x.y = <B/>`, two),
  'in a variable read by the sibling itself': held('', `{ const v = ${R}; return <i><b key={"a" + x}/><b key={"b" + x}>{v}</b></i>; }`),
  'in a table read by the sibling itself': held(`const pages = { a: <E/> }`, `<i><b key={"a" + x}/><b key={"b" + x}>{pages[x]}</b></i>`),
  'in a table read by a component inside the sibling': held(`const pages = { a: <E/> }; const Page = () => pages[x]`, `<i><b key={"a" + x}/><b key={"b" + x}><Page/></b></i>`)
})) keeps('an element with a ref or effect ' + name + ' keeps MOVES', code, M);
// Which functions can run an effect.
const beside = (top) => held(top, '<i><b key={"a" + x}/><C key={"b" + x}/></i>');
keeps('a component that calls things, none of them an effect', beside('const g = () => x.f(); const C = () => { g(); x.h(1); new x.K(); return <b/>; }; const Z = () => { effect(() => {}); return <b/>; }; x.z(<i/>)'), []);
for (const [name, top] of Object.entries({
  'through a function': 'const g = () => { effect(() => {}); }; const C = () => { g(); return <b/>; }',
  'through two': 'const g = () => { effect(() => {}); }; const k = () => { g(); }; const C = () => { k(); return <b/>; }',
  'through a table of functions': 'const g = () => { effect(() => {}); }; const t = { g }; const C = () => { t[x](); return <b/>; }',
  'through a method': 'const t = { g() { effect(() => {}); } }; const C = () => { t[x](); return <b/>; }',
  'through a callback': 'const C = () => { x.forEach(() => { effect(() => {}); }); return <b/>; }',
  'through a function passed along': 'const g = () => { effect(() => {}); }; x.g = g; const C = () => { x.g(); return <b/>; }',
  'in a component it renders': 'const C = () => <b><E/></b>',
  'in a component it renders by another name': 'const D = E; const C = () => <b><D/></b>',
  'in itself, further down': 'const C = () => x ? <b><C/></b> : <E/>'
})) keeps('a component with an effect ' + name + ' keeps MOVES', beside(top), M);

// ---- state and ref
keeps('state and ref given what they usually are', comp(`{ state({ a: 1 }); ref(() => ({})); return <i/>; }`), []);
for (const code of ['state(() => ({ a: 1 }))', 'state(x)', 'ref({})', 'ref(x)', 'const s = state; s(x)', '[1].map(state)'])
  keeps(code, comp(`{ ${code}; return <i/>; }`), ['INITS']);

// ---- value and checked
keeps('checked', app('<input type="checkbox" checked/>'), ['LATE_VALUES']);
keeps('value on a select', app('<select value="b"><option>a</option><option>b</option></select>'), ['LATE_VALUES']);
keeps('value on a range', app('<input type="range" value="200" max="300"/>'), ['LATE_VALUES']);
keeps('value before type', app('<input value="2" type="text"/>'), ['LATE_VALUES']);
keeps('value on an input whose type is not known', app('<input type={window.t} value="2"/>'), ['LATE_VALUES']);
keeps('value on a tag that is not known', `const T = window.t;` + app('<T value="2"/>'), ['LATE_VALUES']);

// ---- list, form, innerHTML, and what matters only as a string
for (const a of ['list', 'form', 'width', 'height', 'spellcheck', 'draggable', 'translate', 'innerHTML', 'outerHTML']) keeps(a, app(`<input ${a}="x"/>`), ['SPECIAL_ATTRS']);

keeps('width as a number, draggable as a boolean and the size of an <svg>', app('<div><canvas width={300}/><img draggable={false}/><b draggable/><svg width="24" height="24"/></div>'), []);

// ---- props that cannot be followed keep everything about attributes
for (const [name, code] of Object.entries({
  'a spread of data': `const d = JSON.parse('{}');` + app('<i {...d}/>'),
  'props built by a function': `const f = () => window.p;` + app('<i {...f()}/>'),
  'a computed prop name': `const k = window.k;` + `render(h('i', { [k]: 1 }), document.body);`,
  'props as a variable': `const p = window.p; render(h('i', p), document.body);`,
  'spread arguments to h': `const a = window.a; render(h(...a), document.body);`,
  'h under another name': `const make = h; render(make('i', window.p), document.body);`,
  'h handed to a library': `window.lib(h); ` + app('<i/>'),
  'h on an object': `const o = { h }; render(o.h('i', window.p), document.body);`,
  'a component used from a table': `const A = p => <i {...p}/>; const t = { A }; const T = t[window.n];` + app('<T style="top:0"/>'),
  'a component called directly': `const A = p => <i {...p}/>; render(A(window.p), document.body);` + app('<A/>'),
  'a component called with spread data': `const A = p => <i {...p}/>;` + app('<A {...window.p}/>'),
  'props a component writes to': `const A = p => { p.style = window.s; return <i {...p}/>; };` + app('<A/>'),
  'props a component hands to a function': `const A = p => { window.f(p); return <i {...p}/>; };` + app('<A/>'),
  'props a component copies by reference': `const A = p => { const q = p; q.style = window.s; return <i {...p}/>; };` + app('<A/>'),
  'a component that is reassigned': `let A = p => <i {...p}/>; if (window.x) A = window.y;` + app('<A/>'),
  'a component wrapped by another function': `const wrap = C => p => <C {...p} style="top:0"/>; const A = p => <i {...p}/>; const B = wrap(A);` + app('<B/>'),
  'an element changed after it is made': `const v = <i/>; v.props.style = 'top:0'; render(v, document.body);`,
  'an element changed with Object.assign': `const v = <i/>; Object.assign(v.props, window.p); render(v, document.body);`,
  'an element copied with new props': `const v = <i/>; render({ ...v, props: { ...v.props, style: 'top:0' } }, document.body);`
})) test(name + ' keeps every attribute feature', async () => { const { need } = await build(code); for (const s of ATTRS) assert.ok(need[s], s); });

// ---- <svg>
const none = [], odd = ['ODD_KEYS'], refs = ['REF_CHANGES'], roots = ['ROOTS'];
keepsAll('an app without <svg>', `const A = () => <i/>;` + app('<A/>'), none);
keepsAll('an <svg>', app('<i><svg/></i>'), ['SVG']);
keepsAll('an <svg> in a component that is used', `const A = p => <svg {...p}/>;` + app('<i><A/></i>'), ['SVG']);
keepsAll('a tag taken out of props, always a known one', `const A = props => { const { tag = 'b' } = props; return h(tag, null); };` + app('<i><A/><A tag="u"/></i>'), none);
for (const [name, code] of Object.entries({
  'a tag in a variable': `const T = window.t;` + app('<i><T/></i>'),
  'a tag chosen by a condition': `render(<i>{h(window.x ? 'svg' : 'b', null)}</i>, document.body);`,
  'a tag given as a prop': `const A = ({ tag }) => h(tag, null);` + app('<A tag="svg"/>'),
  'a tag taken out of props, given as svg': `const A = props => { const { tag = 'b' } = props; return h(tag, null); };` + app('<i><A/><A tag="svg"/></i>'),
  'a tag taken out of props, svg by default': `const A = props => { const { tag = 'svg' } = props; return h(tag, null); };` + app('<A/>'),
  'a tag taken out of props, not known': `const A = props => { const { tag = 'b' } = props; return h(tag, null); };` + app('<A tag={window.t}/>'),
  'a tag taken out of props that are not known': `const A = props => { const { tag = 'b' } = props; return h(tag, null); };` + app('<A {...window.t}/>'),
  'a tag taken out under another name': `const A = props => { const { as: tag = 'b' } = props; return h(tag, null); };` + app('<A as="svg"/>'),
  'a tag from a template': 'render(<i>{h(`svg`, null)}</i>, document.body);',
  'a type written later': `const v = <b/>; v.type = 'svg'; render(<i>{v}</i>, document.body);`,
  'a copy with another type': `const v = <b/>; render(<i>{{ ...v, type: 'svg' }}</i>, document.body);`,
  'h used as a value': `window.lib(h);` + app('<i/>')
})) test(name + ' keeps SVG', async () => assert.ok((await build(code)).need.SVG));

// ---- watch
const store = `import { h, render, store, watch } from ${JSON.stringify(kyvo + '/core.js')};\nconst s = store({ a: 1 });`;
for (const [name, code, expected] of [['a store without watch', 'window.s = s;', none], ['watch', 'watch(s, console.log);', ['WATCH']], ['watch handed on', 'window.w = watch;', ['WATCH']], ['a local variable called watch', '{ const watch = window.w; watch(s); }', none]])
  test(name, async () => assert.deepEqual((await build({ 'main.js': store + code + app('<i/>') })).kept, expected));

// ---- render
keepsAll('an app that is made by a function or kept in a variable', `const A = () => <i/>; const make = () => <A/>; const v = make(); render(v, document.body);`, none);
keepsAll('render called later, or again, by a timer', `const A = () => <i/>; setInterval(() => ${app('<A/>').replace(';', '')}, 9);`, none);
for (const [name, code] of Object.entries({
  'two calls': app('<i/>') + app('<b/>'),
  'a call to unmount': app('<i/>') + `window.off = () => render(null, document.body);`,
  'one call that may get nothing': `window.f = x => render(x && <i/>, document.body);`,
  'one call with a choice': `window.f = x => render(x ? <i/> : <b/>, document.body);`,
  'one call with a variable': `window.f = x => render(x, document.body);`,
  'one call with a function that may give nothing': `const f = () => { if (window.x) return <i/>; }; render(f(), document.body);`,
  'one call with a type that varies': `window.f = X => render(<X/>, document.body);`,
  'one call with a key': `window.f = x => render(<i key={'a' + x}/>, document.body);`,
  'spread arguments': `const a = [<i/>, document.body]; render(...a);`,
  'render handed on': `const r = render; r(<i/>, document.body);`
})) test(name + ' keeps ROOTS', async () => assert.ok((await build(code)).need.ROOTS));
test('two entries that call render keep ROOTS, two of which one does so do not', async () => {
  const files = { 'main.js': IMPORT + app('<i/>'), 'other.js': IMPORT + app('<b/>') }, dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kyvo-'));
  for (const [second, expected] of [[files['other.js'], true], [IMPORT + 'window.x = <b/>;', false]]) {
    fs.writeFileSync(path.join(dir, 'main.js'), files['main.js']); fs.writeFileSync(path.join(dir, 'other.js'), second);
    let need;
    await esbuild.build({ entryPoints: [path.join(dir, 'main.js'), path.join(dir, 'other.js')], bundle: true, write: false, outdir: 'out', format: 'esm', splitting: true, loader: { '.js': 'jsx' }, jsxFactory: 'h', define: { __DEV__: 'false' }, plugins: [specialize({ log: n => { need = n; } })] });
    assert.equal(!!need.ROOTS, expected);
  }
  fs.rmSync(dir, { recursive: true });
});

// ---- a ref that goes away
const f = 'ref={() => {}}', withRef = body => `const x = window.x; const set = el => {}; const A = () => ${body};` + app('<A/>');
for (const [name, body] of Object.entries({
  'that is always there': `<i ${f}/>`, 'given by name': `<i ref={set}/>`, 'on an element that comes and goes': `<i>{x && <b ${f}/>}</i>`,
  'next to another type': `<i>{x ? <b ${f}/> : <u/>}</i>`, 'where the other has one too': `<i>{x ? <b ${f}/> : <b ref={set}/>}</i>`
})) keepsAll('a ref ' + name, withRef(body), none);
for (const [name, body] of Object.entries({
  'under a condition': `<i ref={x && set}/>`, 'that is not known': `<i ref={x.r}/>`, 'that is spread in under a condition': `<i {...(x && { ref: set })}/>`,
  'where another element has none': `<i>{x ? <b ${f}/> : <b/>}</i>`, 'where another parent has none': `x ? <i><b ${f}/></i> : <i><b/></i>`,
  'in place of something unknown': `<i>{x || <b ${f}/>}</i>`, 'after something that may be an array': `<i>{x}<b ${f}/></i>`,
  'in a list': `<i>{x.map(y => y ? <b ${f}/> : <b/>)}</i>`
})) test('a ref ' + name + ' keeps REF_CHANGES', async () => assert.ok((await build(withRef(body))).need.REF_CHANGES));
test('a ref next to keys that move keeps REF_CHANGES', async () => assert.ok((await build(withRef(`<i><b key={x.a} ${f}/><b key={x.b}/></i>`))).need.REF_CHANGES));
test('a ref passed through a component keeps REF_CHANGES', async () => assert.ok((await build(`const B = p => <b {...p}/>; const A = () => <i>{window.x ? <B ${f}/> : <B/>}</i>;` + app('<A/>'))).need.REF_CHANGES));

// ---- keys that are null or NaN, or could be
for (const k of ['"a"', '1', "'a' + x", "x + '-b'", '`a${x}`', "x ? 'a' : undefined", "x ? 'a' : 2"]) keepsAll(`the key ${k}`, withRef(`<i><b key={${k}}/></i>`), none);
for (const k of ['x', 'x.id', 'null', 'x ? "a" : null', '+x', 'x + 1', 'x || "a"', 'x && "a"', '0 / 0', 'x ?? "a"'])
  for (const el of ['b', 'B']) test(`the key ${k} on <${el}> keeps ODD_KEYS`, async () => assert.ok((await build(`const B = () => <b/>;` + withRef(`<i><${el} key={${k}}/></i>`))).need.ODD_KEYS));
test('a key in props that are not known keeps ODD_KEYS', async () => { for (const el of ['b', 'B']) assert.ok((await build(`const B = () => <b/>;` + withRef(`<i><${el} {...x}/></i>`))).need.ODD_KEYS); });

test('a namespace import, a re-export and import() keep everything', async () => {
  const core = JSON.stringify(kyvo + '/core.js');
  for (const code of [`import * as k from ${core}; window.k = k;`, `import(${core}).then(k => { window.k = k; });`])
    assert.deepEqual((await build({ 'main.js': code })).kept, ANALYZED, code);
  assert.deepEqual((await build({ 'main.js': `export { h, effect } from ${core};` }, { format: 'esm' })).kept, ANALYZED.filter(s => s != 'INITS' && s != 'WATCH'));   // state, ref and watch are not handed out
});
test('kyvo is recognized whatever it is imported as', async () => {
  const main = `import { h, render, effect } from 'kyvo'; const A = () => { effect(() => {}, [1]); return <i/>; };` + app('<A/>');
  assert.deepEqual((await build({ 'main.js': main }, { alias: { kyvo: kyvo + '/core.js' } })).kept, ['EFFECT_DEPS']);
  assert.deepEqual((await build({ 'main.js': main.replace(', [1]', '') }, { alias: { kyvo: kyvo + '/core.js' } })).kept, []);
});
test('looks in every file, lazily loaded pages and every entry included', async () => {
  const page = { 'page.js': IMPORT + `export default () => { effect(() => {}, [1]); return <i style="top:0"/>; };` };
  const lazy = { ...page, 'main.js': IMPORT + `import('./page.js').then(m => { window.m = m; }); render(<b/>, document.body);` };
  for (const opts of [{}, { format: 'esm', splitting: true }]) {
    const { need } = await build(lazy, opts);
    assert.ok(need.EFFECT_DEPS); assert.ok(need.ANY_STYLE);
  }
});

// ---- writes further down than the props object
for (const [name, body] of Object.entries({
  'a key of a prop': "p.style['--x'] = '1'",
  'a key of a prop, deleted': 'delete p.style.top',
  'a prop taken apart into': '[p.style] = window.a',
  'a key taken apart into': '({ a: p.style.top } = window.a)',
  'a prop assigned into': "Object.assign(p.style, window.a)",
  'a list in a prop': 'p.items.reverse()'
})) test(name + ' is a write', async () => { const { need } = await build(`const A = p => { ${body}; return <i {...p}/>; };` + app('<A style={{ top: "0" }}/>')); assert.ok(need.ANY_STYLE); });
keeps('reading further down is not', 'const A = p => { window.a = p.entry.date.slice(1) + !p.entry.ok; return <i {...p}/>; };' + app('<A entry={window.e}/>'), []);

// ---- the build itself
test('it reads the app whatever the output files are called', async () => {
  const { need } = await build(app('<i style="top:0"/>'), { outExtension: { '.js': '.cjs' } });
  assert.ok(need.ANY_STYLE);
});
test('another plugin does not see the analysis build finish', async () => {
  const seen = [];
  const report = { name: 'report', setup(b) { b.onEnd(r => { seen.push(Object.keys(r.metafile.outputs).length); }); } };
  await build(app('<i/>'), { metafile: true, plugins: [report] });
  assert.deepEqual(seen, [1]);
});
test('an unused feature leaves the bundle, a used one stays', async () => {
  const plain = await build(app('<i/>')), styled = await build(app('<i style="top:0"/>'));
  assert.ok(!plain.code.includes('setProperty')); assert.ok(styled.code.includes('setProperty'));
  assert.ok(!plain.code.includes('outerHTML')); assert.ok(plain.code.length < styled.code.length);
});
test('without a __DEV__ define nothing is left out', async () => assert.equal((await build(app('<i/>'), { define: {} })).need, undefined));
test('a development build gets what production gets', async () => assert.deepEqual((await build(app('<i/>'), { define: { __DEV__: 'true' } })).kept, (await build(app('<i/>'))).kept));
test('files that only another plugin knows are left to it', async () => {
  const virtual = { name: 'virtual', setup(b) { b.onResolve({ filter: /^virtual/ }, () => ({ path: '/nowhere/core.js', namespace: 'v' })); b.onLoad({ filter: /./, namespace: 'v' }, () => ({ contents: 'text', loader: 'text' })); } };
  const { code } = await build(`import t from 'virtual'; window.t = t;` + app('<i/>'), { plugins: [virtual] });
  assert.ok(code.includes('"text"'));
});
test('it can analyze other entries than the ones it builds', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kyvo-')), f = path.join(dir, 'app.js');
  fs.writeFileSync(f, IMPORT + app('<i list="x"/>'));
  let need;
  await esbuild.build({ stdin: { contents: IMPORT + app('<i/>'), loader: 'jsx', resolveDir: kyvo }, bundle: true, write: false, loader: { '.js': 'jsx' }, jsxFactory: 'h', define: { __DEV__: 'false' }, plugins: [specialize({ entryPoints: [f], log: n => { need = n; } })] });
  fs.rmSync(dir, { recursive: true });
  assert.ok(need.SPECIAL_ATTRS);
  assert.ok(need.ROOTS);   // the entry that is built is not the one that was read, and it may call render differently
});
test('a core.js without the switches is an error, not a silent no-op', () => assert.throws(() => specialize.specialized('const x = 1;', {}), /does not have the switch/));

// Only a <details> with a name is closed by another, so only that one holds the reordering code in.
const pair = attrs => `const x = window.x;` + app(`<i><details ${attrs} key={'a' + x}/><details ${attrs} key={'b' + x}/></i>`);
keeps('keyed details of one name', pair('name="d"'), ['LOOSE_STYLES', 'MOVES']);
keeps('keyed details without a name', pair('class="d"'), []);

