// usage: node test/specialize-random.js [apps=400] [firstSeed=1]      needs Node >= 22 and Chrome (CHROME_BIN to point at one)
//
// Checks specialize.js against apps nobody wrote with it in mind. Each seed makes a random app (nesting, conditions, keys, styles,
// lists, components, effects) and random store writes. The app runs on the full core.js and on the one the plugin cut down, and
// after every write both must show the same DOM, have kept the same nodes, and have run the same effects and refs.
//
// Then the control: for each switch, the same apps with that one switch wrongly turned off. At least one of them has to differ,
// or this file could not have noticed the mistake. A failure prints its seed; `specialize-random.js 1 <seed>` runs it alone.
const fs = require('fs'), path = require('path'), esbuild = require('esbuild');
const specialize = require(process.env.SPECIALIZE || '../specialize'), { launchChrome } = require('../../../../test/artifact/cdp');
const kyvo = path.resolve(__dirname, '..'), CORE = path.join(kyvo, 'core.js'), BATCH = 20;
const apps = +(process.argv[2] || 400), first = +(process.argv[3] || 1);

// ---------------------------------------------------------------- a random app
function generate(seed) {
  let x = seed * 7919;
  const rnd = n => { x = (x * 1103515245 + 12345) & 0x7fffffff; return (x >> 8) % n; }, pick = a => a[rnd(a.length)], one = n => !rnd(n);
  // Most apps have none of the rarer features, so that the plugin has something to leave out.
  const deps = one(4), anyStyle = one(4), late = one(4), special = one(4), inits = one(4),
    svg = one(3), watch = one(3), roots = one(3), refsGo = one(3), oddKeys = one(3);
  // Some apps use helpers.js too: Exit, lazy, listen, debounced and classes.
  // A lazy component that spreads its props keeps nearly everything in, so only a few of those apps have one.
  const helpers = one(3), spreads = helpers && one(4);
  const cond = () => pick(['s.a', 's.b', '!s.a', 's.n > 1', 's.n % 2 == 0']);
  const key = () => oddKeys && one(2) ? pick(['s.a ? null : undefined', '(s.a ? null : undefined)', 's.a ? NaN : null', 's.b ? undefined : null']) : pick(['"k"', '"m"', '"k" + s.n', 's.n + "-l"', 's.n + "-r"', 's.n', '"p" + s.n + "q"', '`k-${s.n}`']);
  const px = () => pick(['s.n + "px"', '"3px"', '`${s.n}px`', 's.a ? "1px" : "2px"', 's.a ? "1px" : null', 's.a ? "1px" : undefined']);
  const style = () => anyStyle && one(2) ? pick(['"top: 1px"', 's.a ? "top: 1px" : { left: "2px" }', '{ "--x": s.n }'])
    : pick([() => `{ top: ${px()} }`, () => `{ left: ${px()} }`, () => `{ top: ${px()}, left: ${px()} }`])();
  const attrs = () => [one(3) && `key={${key()}}`, one(3) && `style={${style()}}`, one(5) && `ref={${refsGo && one(2) ? cond() + ' && ' : ''}(el => log('ref', !!el))}`, one(5) && `title={'t' + s.n}`,
    special && one(3) && `innerHTML={'<u>' + s.n + '</u>'}`].filter(Boolean).join(' ');
  const helper = () => pick([
    () => `<Exit tag="ul" class="x">{s.list.map(y => <li key={y}>{y}</li>)}</Exit>`,
    () => `<Exit>{${cond()} && <b key="e" title={'t' + s.n}/>}<i key="f"/></Exit>`,
    () => `<Exit tag={s.a ? 'ul' : 'ol'} ${one(2) ? 'ref={el => log("exit", !!el)}' : ''}>{s.list.map(y => <Plain key={y}/>)}</Exit>`,
    () => `<Exit ${pick(['style="top: 1px"', 'style={{ top: s.n + "px" }}', 'innerHTML={undefined}', ''])}><u key="k"/></Exit>`,
    () => `<Lazy ${attrs().replace(/(key|ref)=\{.*?\}( |$)/g, '')}/>`,
    ...(spreads ? [() => `<Spread ${pick(['title="a"', 'style={{ left: "1px" }}', 'style="left: 1px"', 'value={s.n}', ''])}/>`] : []),
    () => `<b class={classes('c', ${cond()} && 'd')}/>`,
    () => '<Hears/>'
  ])();
  const element = (depth, components) => {
    if (helpers && one(4)) return helper();
    if (one(5)) { const C = pick(components); return `<${C}${C == 'Pass' ? ' ' + attrs().replace(/ref=.*?\)}/, '') : one(3) ? '' : ` key={${key()}}`}>${rnd(4) || !depth ? '' : element(depth - 1, components)}</${C}>`; }
    if (late && one(4)) return pick(['<input type="checkbox" checked={s.a}/>', '<select value={s.n}><option>1</option><option>2</option><option>3</option></select>', '<input type="range" value={s.n * 100} max="250"/>']);
    if (svg && one(4)) return `<svg width="9"><g ${one(2) ? `key={${key()}}` : ''} class={'c' + s.n}><path d="M0 0"/>{${cond()} && <a/>}</g></svg>`;
    const tag = pick(['b', 'b', 'i']), kids = depth ? Array.from({ length: rnd(4) }, () => child(depth - 1, components)) : [];
    return `<${tag} ${attrs()}>${kids.join('')}</${tag}>`;
  };
  const child = (d, c) => pick([
    ...Array(4).fill(() => element(d, c)), ...Array(2).fill(() => `{${cond()} && ${element(d, c)}}`), ...Array(2).fill(() => `{${cond()} ? ${element(d, c)} : ${element(d, c)}}`),
    () => 'txt', () => pick(['{s.n}', '{s.x}']), () => d && c.includes('Part') && stored ? pick(['{kept}', '{s.b && kept}', '<Page/>', '{table[s.n]}', `<Page key={${key()}}/>`]) : 't', () => `{${cond()} && 'z'}`, () => `{s.list.map(y => <b ${pick(['', 'key={y}'])}>{y}</b>)}`
  ])();
  const body = (d, c) => pick([() => `return ${element(d, c)};`, () => `return ${cond()} ? ${element(d, c)} : ${element(d, c)};`, () => `if (${cond()}) return ${element(d, c)}; return ${element(d, c)};`])();
  // A third of the apps are about the hardest thing to decide: keyed siblings that go in one update, where what is inside the later one
  // (or could be) has something to clean up. The first one says when it renders, so the order shows.
  const pairs = one(3), quiet = () => pick(['x', '{s.n}', '{s.x}', '<u/>', '<Plain/>', "{s.a ? 'y' : <u/>}", '{text()}']);
  // One way per app: any other thing with something to clean up would already settle it.
  const way = pick([...Array(4).fill('x'), '<Box/>', '<Box/>', '<u ref={el => log("in", !!el)}/>', '{kept}', '<Page/>', '{table.b}', '<Calls/>', '<Calls/>', '{make()}', '{take(table)}', '<Wrap><Box/></Wrap>', '{[1].map(() => <Box/>)}', '{s.x}', '{s.x}']);
  const inner = () => one(3) ? quiet() : way;
  const keyedPair = () => {
    const [k1, k2] = pick([["'a' + s.n", "'b' + s.n"], ["s.n + '-l'", "s.n + '-r'"], ["'d-' + s.n", "s.n + '-r'"], ["s.n + '-l'", "'d-' + s.n"], ...Array(3).fill(["s.n + ''", "(s.n - 1) + ''"])]);   // the last one: a key that goes from one to the other
    const first = pick([`<Plain key={${k1}}/>`, `<b key={${k1}}><Plain/></b>`, way != 'x' ? `<b key={${k1}}>{s.n}<Plain/></b>` : `<b key={${k1}} ref={el => log('first', !!el)}><Plain/></b>`]);
    const later = pick([`<i key={${k2}}>${inner()}</i>`, `<i key={${k2}}>${inner()}${inner()}</i>`, `<i key={${k2}}>${inner()}${inner()}</i>`, way == '<Calls/>' ? `<Calls key={${k2}}/>` : `<Plain key={${k2}}/>`]);
    const pair = `<p>${first}${one(2) ? '<u/>' : ''}${later}</p>`;
    // Or a parent that takes turns with another: with a list, something unknown, or more or fewer children in it.
    const item = one(2) ? '<Plain/>' : way == 'x' ? '<Box/>' : way;
    return one(2) ? pair : `{${cond()} ? ${pick([pair, `<p>${first}</p>`, `<p><u/>${first}</p>`])} : <p>${pick([`{s.list.map(() => <i>${item}</i>)}`, `{s.list.map(y => y > 1 && <Plain/>)}<i>${item}</i>`, `<u/><i>${item}</i>`, `<i>${item}</i>`, `<u/><u/><i>${item}</i>`, ''])}</p>}`;
  };
  const hooks = name => `effect(() => { log('${name} on'); return () => log('${name} off'); }${deps && one(2) ? ', [s.n]' : ''});`;
  const pass = [...(one(2) ? ['Pass'] : []), ...(one(2) ? ['Plain', 'Plain', 'Plain'] : [])], stored = pairs ? pick([1, 1, 2]) : pick([0, 1, 2]);   // elements kept in variables: none, only read, or also in the store
  const start = inits ? pick(['state(() => ({ v: 5 }))', 'ref({ v: 6 })']) : pick(['state({ v: 5 })', 'ref(() => ({ v: 6 }))']);
  const code = `import { h, render, store, ${watch ? 'watch, ' : ''}state, effect, ref } from ${JSON.stringify(CORE)};
${helpers ? `import { Exit, lazy, listen, debounced, classes } from ${JSON.stringify(kyvo + '/helpers.js')};` : ''}
const s = store({ a: 0, b: 1, n: 1, list: [1, 2, 3], x: 'x' }), log = (...a) => window.log.push(a.join(' '));
${watch ? `watch(s, (k, v, was) => log('watch', k, v, was));${one(2) ? "watch(s, k => log('again', k));" : ''}` : ''}
const Box = ({ children }) => { ${hooks('Box')} return <i>{children}</i>; };
const Plain = p => { log('plain'); return <u title={p.title}>{s.x === 'x' ? s.n : 'y'}</u>; };
const Pass = props => { const { tag = 'b', children, ...rest } = props; return h(tag, { ...rest, ref: el => { log('pass', !!el); } }, children); };
${helpers ? `const Lazy = lazy(() => Promise.resolve(Plain), Plain);
const Hears = () => { const later = debounced(n => log('debounced', n), 100000); listen(window, 'ping', () => log('heard', s.n)); effect(() => { later('once'); }); return <u/>; };` : ''}
${spreads ? 'const Spread = lazy(() => Promise.resolve(Pass));' : ''}
const Part = () => { const own = ${start}; ${hooks('Part')} log(own.v); ${pairs ? 'return <b/>;' : body(1, ['Box', ...pass])} };
${pairs ? `const run = () => { effect(() => () => log('run off')); }, text = () => 't' + s.n, take = t => t.b, make = () => ${way == '{make()}' ? '<Box/>' : "'m'"};
const Calls = () => { ${way == '<Calls/>' ? pick(['run();', 's.list.forEach(run);', 'const f = run; f();']) : 'text();'} return <u>c</u>; };
const Wrap = ({ children }) => <u>{children}</u>;` : ''}
${stored ? `const kept = ${pairs ? '<Box/>' : element(1, ['Box', ...pass])}, table = { a: <Part/>, b: ${pairs ? '<u ref={el => log("table", !!el)}/>' : element(1, ['Plain'])}, c: 'c' };
const Page = () => table[s.a ? 'a' : 'b'];` : ''}
const App = () => { ${hooks('App')} ${pairs ? `return <div>${keyedPair()}${one(2) ? keyedPair() : ''}</div>;` : body(3, ['Box', 'Part', ...pass])} };
${stored == 2 && (!pairs || way == '{s.x}') ? 's.x = kept;' : ''}
window.start = root => { ${roots ? `window.again = n => ${pick(["render(n % 2 ? null : <App/>, root)", "render(n % 2 ? <Plain/> : <App/>, root)", "render(n % 2 ? <App key=\"x\"/> : <App/>, root)", "render(n % 2 ? null : <Plain/>, root.other ||= root.parentNode.appendChild(document.createElement('div')))"])};` : ''} render(<App/>, root); return s; };`;
  const write = () => helpers && one(5) ? { ping: 1 } : roots && one(3) ? { again: rnd(4) } : pick([() => ({ a: rnd(2) }), () => ({ b: rnd(2) }), () => ({ n: rnd(4) }), () => ({ a: rnd(2), n: rnd(4), b: rnd(2) }), () => ({ list: pick([[1, 2, 3], [3, 1, 2], [2], [], [4, 3, 2, 1]]) })])();
  return { seed, code, writes: Array.from({ length: 10 }, write) };
}

// ---------------------------------------------------------------- building and running it
const withCore = need => ({ name: 'core', setup(b) { b.onLoad({ filter: /[\\/]core\.js$/ }, () => ({ contents: specialize.specialized(fs.readFileSync(CORE, 'utf8'), need), loader: 'js' })); } });
// The full core, which also notes when two siblings have one key. That is a mistake in the app (a development build throws), and
// which of the two keeps its node is not something the cut down core has to agree on.
const HEAD = 'function diffChildren(i, kids, svg) {\n';
const noting = { name: 'core', setup(b) { b.onLoad({ filter: /[\\/]core\.js$/ }, () => {
  const [before, after, more] = fs.readFileSync(CORE, 'utf8').split(HEAD);
  if (!after || more) throw new Error('diffChildren not found in core.js');
  return { contents: before + HEAD + '  if (new Set(kids.map(keyOf)).size < kids.length) window.duplicate = 1;\n' + after, loader: 'js' };
}); } };
const bundle = async (code, plugin, dev = false) => (await esbuild.build({ stdin: { contents: code, loader: 'jsx', resolveDir: kyvo }, bundle: true, write: false, format: 'iife', jsxFactory: 'h',
  define: { __DEV__: String(dev) }, logLevel: 'silent', plugins: plugin ? [plugin] : [] })).outputFiles[0].text;

// Runs in the page: each bundle in a frame of its own. Returns, per bundle, what there was to see after each write.
const inPage = jobs => Promise.all(jobs.map(async ({ js, writes }) => {
  const frame = document.body.appendChild(document.createElement('iframe')), w = frame.contentWindow, seen = [];
  w.log = [];
  const note = (what, e) => w.log.push(/this build leaves out/.test(e?.message) ? 'left out' + (/leaves out MOVES/.test(e.message) ? ' (MOVES)' : '') : what);
  w.addEventListener('error', e => { note('error', e.error); e.preventDefault(); });
  const root = w.document.body.appendChild(w.document.createElement('div')), ids = new Map();
  let store;
  try { w.eval(js); store = w.start(root); } catch (e) { frame.remove(); return ['threw: ' + e.message + (/this build leaves out/.test(e.message) ? ', left out' : '')]; }
  for (const write of [...writes, null]) {
    await new Promise(r => w.requestAnimationFrame(() => setTimeout(r)));
    const nodes = [], html = [];
    (function walk(n) { for (const c of n.childNodes) { if (!ids.has(c)) ids.set(c, ids.size); nodes.push([ids.get(c), c.value, c.checked].join(':')); walk(c); } })(root);
    // An empty style attribute is the one difference that is allowed (see docs/guides/setup.md), and with it the order of attributes.
    for (const el of root.querySelectorAll('*')) {
      const attrs = [...el.attributes].filter(a => a.name != 'style' || a.value).map(a => a.name + '=' + a.value).sort();
      html.push((el.namespaceURI.endsWith('svg') ? 'svg:' : '') + el.localName + '[' + attrs + ']');
    }
    seen.push([html.join(' ') + ' | ' + root.innerHTML.replace(/<(\w+)[^>]*>/g, '<$1>'), nodes.join(' '), w.log.splice(0).join(', ')].join('\n  '));
    try { if (write && 'ping' in write) w.dispatchEvent(new w.Event('ping')); else if (write && 'again' in write) w.again(write.again); else Object.assign(store, write); } catch (e) { note('threw', e); }
  }
  frame.remove();
  return w.duplicate ? [...seen, 'duplicate keys'] : seen;
}));

(async () => {
  const chrome = await launchChrome();
  const run = async jobs => {
    const r = await chrome.page.send('Runtime.evaluate', { expression: `(${inPage})(${JSON.stringify(jobs)})`, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  };
  let failed = 0, duplicates = 0;
  try {
    const all = Array.from({ length: apps }, (_, i) => generate(first + i)), off = Object.fromEntries(specialize.SWITCHES.map(k => [k, 0]));
    const inBatches = async (list, f) => { for (let i = 0; i < list.length; i += BATCH) if (await f(list.slice(i, i + BATCH)) === false) return; };

    await inBatches(all, async batch => {
      const jobs = await Promise.all(batch.flatMap(a => [
        bundle(a.code, noting).then(js => ({ js, writes: a.writes })),
        bundle(a.code, specialize({ log: need => { a.need = need; } })).then(js => ({ js, writes: a.writes }))
      ]));
      const seen = await run(jobs);
      batch.forEach((a, i) => {
        a.full = seen[2 * i];
        if (a.full.at(-1) == 'duplicate keys') { a.duplicate = 1; duplicates++; a.full.pop(); }
        if (a.full.length != a.writes.length + 1) throw new Error(`seed ${a.seed} does not run on the full core (${a.full[0]}): the generator is broken`);
        for (const k in off) off[k] += !a.need[k];
        const at = a.full.findIndex((v, j) => v !== seen[2 * i + 1][j]);
        if (at >= 0 && !a.duplicate && ++failed <= 3) console.log(`DIFFERENT: seed ${a.seed}, after ${at ? 'write ' + at + ' ' + JSON.stringify(a.writes[at - 1]) : 'the first render'}\n${a.code}\nneeds`, a.need, `\nfull core:\n  ${a.full[at]}\nspecialized:\n  ${seen[2 * i + 1][at]}\n`);
      });
    });
    // In development the cut down core carries its checks, and none of them may fire. The one for MOVES may: it also objects to
    // replacing elements that it does not know to be plain.
    let noisy = 0;
    await inBatches(all.filter(a => !a.duplicate), async batch => {
      const seen = await run(await Promise.all(batch.map(async a => ({ js: await bundle(a.code, withCore(a.need), true), writes: a.writes }))));
      batch.forEach((a, i) => { if (seen[i].some(v => /left out(?! \(MOVES)/.test(v)) && ++noisy <= 3) console.log(`CHECK FIRED on a correct build: seed ${a.seed}\n${a.code}`); });
    });
    failed += noisy;
    console.log(`in development, checks fired on ${noisy} correct builds`);

    console.log(`${apps} random apps, ${failed} different (${duplicates} not counted: two siblings with one key). Left out in: ${Object.entries(off).map(([k, n]) => k + ' ' + n).join(', ')}`);

    if (apps >= 100) for (const k of specialize.SWITCHES.filter(k => !specialize.RECORDED.includes(k))) {   // the others: specialize-attacks.js --random
      // Wherever leaving it out changes what production shows, development has to say so.
      let caught = 0, silent = [], tried = 0;
      await inBatches(all.filter(a => a.need[k] && !a.duplicate), async batch => {
        const seen = await run(await Promise.all(batch.flatMap(a => [false, true].map(async dev => ({ js: await bundle(a.code, withCore({ ...a.need, [k]: false }), dev), writes: a.writes })))));
        tried += batch.length;
        batch.forEach((a, i) => {
          if (a.full.every((v, j) => v === seen[2 * i][j])) return;
          caught++;
          if (!seen[2 * i + 1].some(v => v.includes('left out'))) silent.push(a.seed);
        });
      });
      console.log(`control: ${k} wrongly left out, ${caught ? 'noticed' : 'NOT NOTICED'} (${caught} of ${tried} apps), ${silent.length ? `development SILENT on ${silent.length}: seeds ${silent.slice(0, 5)}` : 'development says so for all of them'}`);
      if (!caught || silent.length) failed++;
    }
  } finally { await chrome.close(); }
  process.exitCode = failed ? 1 : 0;
})().catch(e => { console.error(e); process.exit(1); });
