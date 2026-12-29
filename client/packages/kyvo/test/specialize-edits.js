// usage: node test/specialize-edits.js [--verbose]
//
// Checks that what specialize.js can leave out does not hang on how the markup happens to be written. It makes one harmless edit at
// a time (wrap an element, take a wrapper away, add or swap siblings, put it under a condition, move it to a variable or a component
// of its own, ...) at every element of an app, and counts how often a part of the core comes back. None of these edits makes a key
// move, a style go away or a value come late, so each time is a miss of the plugin.
//
// In the sample app below not one edit may do that. The journal is measured too, but only has to stay under LIMIT, so that a change
// to its markup does not fail a test of kyvo. That the plugin leaves out no more than it may is for specialize.spec.js and
// specialize-random.js: this file would be content with a plugin that always leaves out everything.
const path = require('path'), esbuild = require('esbuild'), acorn = require('acorn');
const specialize = require('../specialize'), root = path.resolve(__dirname, '../../../..'), verbose = process.argv.includes('--verbose'), LIMIT = 0.02;

// Has what makes the plugin's work hard: keys on siblings and across parents, a value that is only text next to them, elements with
// effects and refs kept in a table, styles, inputs, a list, a component that spreads its props.
const SAMPLE = `import { h, render, store, effect, ref } from 'kyvo:core';
const app = store({ view: 'list', query: '', items: [], date: '', id: 1 });
const Icon = props => <svg {...props}><path d={app.icons[props.icon]}/></svg>;
const Header = () => <header class="nav">
  {app.view === 'list' && <h1 class="title">{\`\${app.items.length} items\`}</h1>}
  {app.view !== 'list' && <Icon icon="back" key="back" onclick={() => history.back()}/>}
  <form onsubmit={e => e.preventDefault()}><input type="text" value={app.query} oninput={e => { app.query = e.target.value; }}/></form>
  <div class="tools"><Icon icon="menu" key={app.view + '-menu'}/><a href="/new"><Icon icon="add"/></a></div>
</header>;
const Row = ({ item }) => <li class="row"><h2>{item.date}</h2><p>{item.text}</p></li>;
const List = () => { effect(() => { document.title = 'List'; }); const top = ref(() => ({})); return <div style={{ height: app.items.length * 80 + 'px' }}>
  <ul style={{ position: 'relative', top: '0px' }} ref={el => { top.el = el; }}>{app.items.map(item => <Row item={item}/>)}</ul>
</div>; };
const Item = () => { effect(() => () => {}); return <article class="item">
  <nav><Icon icon="left" key={app.id + '-left'}/><h1 key={'date-' + app.id}>{app.date}</h1><Icon icon="right" key={app.id + '-right'}/></nav>
  <section key={app.id + '-text'}>{app.text}</section>
</article>; };
const pages = { list: <List/>, item: <Item/> };
const Page = () => pages[app.view] || <h2>Not found</h2>;
const App = () => <main><Header/><Page/><footer>{app.id > 1 ? <p>more</p> : <i>first</i>}</footer></main>;
render(<App/>, document.body);`;

async function journal() {
  let code;
  await esbuild.build({ ...require(path.join(root, 'build-options')).esbuildOptions, entryPoints: [path.join(root, 'client/js/index.js')], write: false, logLevel: 'error',
    plugins: [specialize({ log: (need, files) => { code = files; } })] });
  if (code.length != 1) throw new Error('expected one file');
  return code[0];
}

// Every h() call, with what an edit needs to know about where it is.
function elements(code) {
  const ast = acorn.parse(code, { ecmaVersion: 'latest', sourceType: 'module' }), found = [], text = n => code.slice(n.start, n.end);
  const isH = n => n.type == 'CallExpression' && n.callee.type == 'Identifier' && n.callee.name == 'h' && n.arguments[0];
  const isFn = n => /Function/.test(n.type), host = n => n.arguments[0].type == 'Literal';
  const patternNames = (p, out) => { if (!p) return; if (p.type == 'Identifier') out.add(p.name); else for (const k of ['properties', 'elements', 'argument', 'left', 'value']) if (p[k]) [].concat(p[k]).forEach(q => patternNames(q, out)); };
  (function walk(n, ups) {
    if (isH(n)) {
      const fn = ups.findLast(isFn), names = new Set();
      for (const f of ups.filter(isFn)) {
        f.params.forEach(p => patternNames(p, names));
        (function decl(m) { if (m != f.body && isFn(m)) return; if (m.type == 'VariableDeclarator') patternNames(m.id, names); for (const k in m) if (m[k] && typeof m[k] == 'object') [].concat(m[k]).forEach(c => c && c.type && decl(c)); })(f.body);
      }
      const used = new Set();
      (function ids(m, up, k) { if (m.type == 'Identifier' && names.has(m.name) && !(up && up.type == 'MemberExpression' && k == 'property' && !up.computed) && !(up && up.type == 'Property' && k == 'key' && !up.shorthand)) used.add(m.name);
        for (const j in m) if (m[j] && typeof m[j] == 'object') [].concat(m[j]).forEach(c => c && c.type && ids(c, m, j)); })(n);
      const up = ups[ups.length - 1];
      // The statement that holds it, for a variable declared just before; or the body of an arrow function.
      const at = ups.findLastIndex(u => /Statement$|VariableDeclaration$/.test(u.type) && u.type != 'BlockStatement'), arrow = fn && fn.body.type != 'BlockStatement' && ups.lastIndexOf(fn) > at ? fn.body : null;
      found.push({ n, text: text(n), host: host(n), kids: n.arguments.slice(2), root: up.type == 'CallExpression' && up.callee.name == 'render', inList: isH(up) && host(up) && up.arguments.indexOf(n) > 1, keyed: /\bkey:/.test(n.arguments[1] ? text(n.arguments[1]) : ''),
        used: [...used], statement: fn && !arrow && ups[at] && ups[ups.length && at - 1]?.type == 'BlockStatement' ? ups[at] : null, arrow });
    }
    for (const k in n) if (n[k] && typeof n[k] == 'object') for (const c of [].concat(n[k])) if (c && c.type) walk(c, ups.concat(n));
  })(ast, []);
  return { found, text };
}

// name -> (element) => [[start, end, replacement], ...], or nothing where the edit does not apply.
const edits = ({ text }) => {
  // Could it be an array? Then taking its wrapper away, or putting it there, does change where the elements after it are.
  const open = n => /^(Identifier|MemberExpression|CallExpression)$/.test(n.type) && !/^h\(/.test(text(n));
  const over = (n, s) => [[n.start, n.end, s]], call = e => e.n.arguments;
  return {
    'wrap it in a <div>': e => over(e.n, `h("div", null, ${e.text})`),
    'wrap what is in it in a <div>': e => e.host && e.kids.length ? [[e.kids[0].start, e.kids.at(-1).end, `h("div", null, ${e.kids.map(text).join(', ')})`]] : null,
    'take the element away, keep what is in it': e => e.host && e.inList && e.kids.length && !e.kids.some(open) ? over(e.n, e.kids.map(text).join(', ')) : null,
    'put an element before it': e => e.inList ? over(e.n, `h("hr", null), ${e.text}`) : null,
    'put an element after it': e => e.inList ? over(e.n, `${e.text}, h("hr", null)`) : null,
    'put text before it': e => e.inList ? over(e.n, `"text", ${e.text}`) : null,
    'put a text with a value before it': e => e.inList ? over(e.n, `\`\${window.someText}\`, ${e.text}`) : null,
    'put a text with a value after it': e => e.inList ? over(e.n, `${e.text}, \`\${window.someText}\``) : null,
    'put an optional element before it': e => e.inList ? over(e.n, `window.some && h("hr", null), ${e.text}`) : null,
    'swap the first two children': e => e.host && e.kids.length > 1 ? [[e.kids[0].start, e.kids[1].end, `${text(e.kids[1])}, ${text(e.kids[0])}`]] : null,
    'put its children in an array': e => e.host && e.kids.length ? [[e.kids[0].start, e.kids.at(-1).end, `[${e.kids.map(text).join(', ')}]`]] : null,
    // (Not the app itself: render() with nothing takes it off the page.)
    'show it under a condition': e => e.root ? null : over(e.n, `(window.some && ${e.text})`),
    'show it or nothing': e => e.root ? null : over(e.n, `(window.some ? ${e.text} : null)`),
    'show it or another element': e => e.root ? null : over(e.n, `(window.some ? ${e.text} : h("hr", null))`),
    // (Not on an input: there the tag decides what `value` does.)
    'change its tag': e => e.host && !/^"input/.test(text(call(e)[0])) ? [[call(e)[0].start, call(e)[0].end, '"section"']] : null,
'add an attribute': e => e.host && call(e)[1] ? (p => p.type != 'ObjectExpression' ? over(p, '{ title: "t" }') : p.properties.length ? [[p.properties.at(-1).end, p.properties.at(-1).end, ', title: "t"']] : null)(call(e)[1]) : null,
    'move it to a variable': e => e.statement ? [[e.statement.start, e.statement.start, `const moved = ${e.text}; `], [e.n.start, e.n.end, 'moved']]
      : e.arrow ? [[e.arrow.start, e.arrow.start, `{ const moved = ${e.text}; return `], ...over(e.n, 'moved'), [e.arrow.end, e.arrow.end, '; }']] : null,
    'move it to a component': e => e.used == 'props' ? [[0, 0, `const Moved = props => ${e.text};\n`], [e.n.start, e.n.end, 'h(Moved, { ...props })']]
      : [[0, 0, `const Moved = ({ ${e.used.join(', ')} }) => ${e.text};\n`], [e.n.start, e.n.end, `h(Moved, { ${e.used.join(', ')} })`]],
    // (Not where that hands on the props whole: a plain function's arguments are not followed.)
    'move it to a function': e => e.used.includes('props') ? null : [[0, 0, `const moved = (${e.used.join(', ')}) => ${e.text};\n`], [e.n.start, e.n.end, `moved(${e.used.join(', ')})`]]
  };
};
const apply = (code, changes) => {
  // From the end, so that positions hold; at one position the insertion goes in front of the replacement.
  for (const [a, b, s] of changes.map((c, i) => [...c, i]).sort((x, y) => y[0] - x[0] || y[1] - x[1] || y[3] - x[3])) code = code.slice(0, a) + s + code.slice(b);
  return code;
};

// Returns the share of edits that brought something back.
function measure(title, code) {
  const base = specialize.analyze(code), all = elements(code), off = specialize.SWITCHES.filter(k => !base[k]);
  console.log(`${title}: ${all.found.length} elements, leaves out ${off.join(', ')}`);
  let total = 0, missed = 0;
  for (const [name, edit] of Object.entries(edits(all))) {
    let n = 0; const back = [];
    for (const e of all.found) {
      const changes = edit(e);
      if (!changes) continue;
      n++;
      let need;
      try { need = specialize.analyze(apply(code, changes)); } catch (x) { throw new Error(`${name}, ${e.text.slice(0, 80)}: ${x.message}`); }
      const kept = off.filter(k => need[k]);
      if (kept.length) back.push(`      ${e.text.replace(/\s+/g, ' ').slice(0, 90)}\n        ${kept.join(', ')}: ${need[kept.at(-1)]}`);
    }
    if (!n) throw new Error(`no element to try "${name}" on`);
    total += n; missed += back.length;
    if (verbose || back.length) console.log(`  ${back.length} of ${n}  ${name}`);
    back.forEach(b => console.log(b));
  }
  console.log(`  ${missed} of ${total} harmless edits bring something back`);
  return { share: missed / total, off };
}

(async () => {
  const sample = measure('the sample app', (await esbuild.transform(SAMPLE, { loader: 'jsx', jsxFactory: 'h' })).code), real = measure('the journal', await journal());
  // (It has an <svg>, so that switch stays.)
  if (sample.off.length != specialize.SWITCHES.length - specialize.RECORDED.length - 1 || sample.share) throw new Error('an edit to the sample app brought something back');
  if (real.share > LIMIT) throw new Error(`more than ${LIMIT * 100}% of the edits to the journal bring something back`);
})().catch(e => { console.error(e.message); process.exit(1); });
