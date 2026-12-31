// usage: node test/memo-random.js [apps=200] [firstSeed=1]      needs Node >= 22 and Chrome (CHROME_BIN to point at one)
//
// MEMO must only change how often components run. Each seed makes a random app (components with props, `state`, two stores, keyed
// lists, getters, conditions, children, effects, refs, controlled inputs, writes during a render, components that throw) and random writes. It runs with
// MEMO off and on, and after every write both must show the same DOM, have kept the same nodes, and have run the same effects and
// refs and thrown the same errors.
//
// Then the control: the same apps with MEMO broken on purpose, one way at a time. Each has to be noticed, or this file could not
// have noticed the mistake. A failure prints its seed; `memo-random.js 1 <seed>` runs it alone.
const fs = require('fs'), path = require('path'), esbuild = require('esbuild');
const specialize = require('../specialize'), { launchChrome } = require('../../../../test/artifact/cdp');
const kyvo = path.resolve(__dirname, '..'), CORE = path.join(kyvo, 'core.js'), BATCH = 25;
const apps = +(process.argv[2] || 200), first = +(process.argv[3] || 1);

function generate(seed) {
  let x = seed * 7919;
  const rnd = n => { x = (x * 1103515245 + 12345) & 0x7fffffff; return (x >> 8) % n; }, pick = a => a[rnd(a.length)], one = n => !rnd(n);
  const count = 3 + rnd(4), throws = one(3), renderWrites = one(2);
  const component = i => {
    const has = { state: one(2), list: one(3) };
    const value = () => pick(['g.n', 'g.x', 'g.twice', 'g.odd', 'k.n', 'k.on', 'p.v', 'p.w', 'p.z', 'p.z', 'p.o?.v', 'p.o?.v', "'v' in p", ...(has.state ? ['s.n', 's.n', 's.on'] : []), "'t'"]);
    // As text: `g.odd` is a new array every time, and an effect with one as a dep runs less often with MEMO, as documented.
    const dep = () => `String(${value()})`;
    const cond = () => pick(['g.on', 'k.on', 'g.n > 1', 'p.v', ...(has.state ? ['s.on', 's.n % 2'] : [])]);
    const shown = v => `{String(${v})}`;
    const child = d => {
      const down = i + 1 < count && !one(3) ? i + 1 + rnd(count - i - 1) : 0;
      if (down) {
        const C = 'C' + down, props = [one(2) && `v={${value()}}`, one(2) && `w={${value()}}`, one(6) && 'f={() => {}}', one(5) && 'o={p}', one(2) && `{...(${cond()} && { z: 5 })}`, one(4) && `key={${pick(["'a'", "'a' + g.n", 'k.n'])}}`].filter(Boolean).join(' ');
        return pick([`<${C} ${props}/>`, `<${C} o={p}/>`, `<${C} ${props}>${shown(value())}</${C}>`, `{${cond()} && <${C} ${props}/>}`, `{g.list.map(y => <${C} key={y} v={y}/>)}`, `{kept${down} ||= <${C} v="kept"/>}`]);
      }
      return pick([
        () => shown(value()), () => `<b title={${value()}}>${shown(value())}</b>`, () => `{${cond()} && <i>${shown(value())}</i>}`, () => `<input value={String(${value()})}/>`, () => '{p.children}',
        () => `<u ref={el => log('ref ${i}', !!el)}>${d ? child(d - 1) : ''}</u>`, () => `<svg><g class={String(${value()})}>${d ? child(d - 1) : ''}</g></svg>`,
        () => `<p>${d ? child(d - 1) + child(d - 1) : 'x'}</p>`, () => `<input type="checkbox" checked={!!${cond()}}/>`, () => `{g.list.map(y => <li key={y}>${d ? shown('y') : 'l'}</li>)}`
      ])();
    };
    const tag = pick(['div', 'section']), body = child(2) + child(2) + (one(2) ? child(1) : '');
    return `let kept${i};
const C${i} = p => {
  ${has.state ? `const s = state({ n: 0, on: 1 }); effect(() => { live.push(s); return () => { live.splice(live.indexOf(s), 1); }; });` : ''}
  ${one(2) ? `effect(() => { log('on ${i}'); return () => log('off ${i}'); }, [${one(2) ? dep() : ''}]);` : ''}
  ${renderWrites && one(2) ? pick([has.state ? 's.n > 2 && (s.n = 0);' : '', 'g.x > 2 && (g.x = g.x - 1); log(g.x > 9);', 'k.n < 2 && k.n++; log(k.n > 9);']) : ''}
  ${throws && one(3) ? `if (${pick(['g.n == 2', 'k.n == 3', has.state ? 's.n == 1' : 'g.x == 1'])}) throw new Error('C${i}');` : ''}
  ${one(4) ? `if (${cond()}) return ${pick(['null', shown(value()).slice(1, -1), `<em>${shown(value())}</em>`])};` : ''}
  return <${tag}>${body}</${tag}>;
};`;
  };
  const code = `import { h, render, store, state, effect } from ${JSON.stringify(CORE)};
const g = store({ n: 1, x: 0, on: 1, list: [1, 2, 3], get twice() { return this.n * 2; }, get odd() { return this.on ? this.list.filter(y => y % 2) : k.n; } }), k = store({ n: 2, on: 0 }), live = [], log = (...a) => window.log.push(a.join(' '));
${Array.from({ length: count }, (_, i) => component(count - 1 - i)).join('\n')}
window.start = root => { render(<C0 v="top"/>, root); };
window.write = w => { const s = w.live === undefined ? { g, k }[w.to] : live[w.live % (live.length || 1)]; if (s) Object.assign(s, w.set); };`;
  const write = () => pick([() => ({ to: 'g', set: { n: rnd(4) } }), () => ({ to: 'g', set: { x: rnd(5) } }), () => ({ to: 'g', set: { on: rnd(2) } }), () => ({ to: 'g', set: { list: pick([[1, 2, 3], [3, 1], [2, 4, 1, 5], []]) } }),
    () => ({ to: 'k', set: { n: rnd(5) } }), () => ({ to: 'k', set: { on: rnd(2) } }), ...Array(4).fill(() => ({ live: rnd(20), set: pick([{ n: rnd(4) }, { on: rnd(2) }]) }))])();
  return { seed, code, writes: Array.from({ length: 14 }, write) };
}

const withCore = change => ({ name: 'core', setup(b) { b.onLoad({ filter: /[\\/]core\.js$/ }, () => ({ contents: change(fs.readFileSync(CORE, 'utf8')), loader: 'js' })); } });
const off = code => code, on = code => specialize.specialized(code, Object.fromEntries(specialize.SWITCHES.map(s => [s, true])), true);
const bundle = async (code, core) => (await esbuild.build({ stdin: { contents: code, loader: 'jsx', resolveDir: kyvo }, bundle: true, write: false, format: 'iife', jsxFactory: 'h',
  define: { __DEV__: 'false' }, logLevel: 'silent', plugins: [withCore(core)] })).outputFiles[0].text;

// Ways to get MEMO wrong. [what goes wrong, what is there, what replaces it]
const MISTAKES = [
  ['a value the component overwrote is forgotten', 'if (cur && cur.u.length == n) cur.u.push([t, k, v]);', 'if (cur && cur.u.length == n) cur.u = cur.u.filter(r => r[0] != t || r[1] != k), cur.u.push([t, k, v]);'],
  ['what a getter read is forgotten', 'v = Reflect.get(t, k, r);', 'v = t[k]; if (Object.getOwnPropertyDescriptor(t, k)?.get) return v;'],
  ['reads are not looked at', 'return u.some(([t, k, v]) => t[k] !== v);', ''],
  ['props are not looked at', 'for (const k in b) if (a[k] !== b[k] || b[k] instanceof Props) return 1;', ''],
  ['a prop that is new goes unnoticed', 'a[k] !== b[k] ||', 'k in a && a[k] !== b[k] ||'],
  ['components below a skipped one are forgotten', 'return i._c._vnode;', 'return;'],
  ['components below an unchanged element are forgotten', 'if (i.d) for (const k of i._kids)', 'if (0) for (const k of i._kids)'],
  ['only direct children count as below', 'k._c || k.d', 'k._c'],
  ['a component that threw is skipped', 'if (MEMO) i.u = 0;', ''],
  ["another component's props object counts as unchanged", '|| b[k] instanceof Props', '']
];

// Runs in the page: each bundle in a frame of its own. Returns, per bundle, what there was to see after each write.
const inPage = jobs => Promise.all(jobs.map(async ({ js, writes }) => {
  const frame = document.body.appendChild(document.createElement('iframe')), w = frame.contentWindow, seen = [];
  w.log = [];
  w.addEventListener('error', e => { w.log.push('error ' + e.error?.message); e.preventDefault(); });
  const root = w.document.body.appendChild(w.document.createElement('div')), ids = new Map(), frames = async n => { while (n--) await new Promise(r => w.requestAnimationFrame(() => setTimeout(r))); };
  try { w.eval(js); w.start(root); } catch (e) { w.log.push('threw ' + e.message); }
  for (const write of [...writes, null]) {
    await frames(3);
    const nodes = [];
    (function walk(n) { for (const c of n.childNodes) { if (!ids.has(c)) ids.set(c, ids.size); nodes.push([ids.get(c), c.value, c.checked].join(':')); walk(c); } })(root);
    // How often an error is thrown again is not compared: that is how often its component runs.
    seen.push([root.innerHTML, nodes.join(' '), w.log.splice(0).filter((l, i, a) => l != 'false' && (!l.startsWith('error') || a.indexOf(l) == i)).join(', ')].join('\n  '));
    try { if (write) w.write(write); } catch (e) { w.log.push('threw ' + e.message); }
  }
  frame.remove();
  return seen;
}));

(async () => {
  const chrome = await launchChrome();
  const run = async jobs => {
    const r = await chrome.page.send('Runtime.evaluate', { expression: `(${inPage})(${JSON.stringify(jobs)})`, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  };
  let failed = 0;
  try {
    const all = Array.from({ length: apps }, (_, i) => generate(first + i));
    const compare = async (list, core, report) => {
      for (let i = 0; i < list.length; i += BATCH) {
        const batch = list.slice(i, i + BATCH), jobs = await Promise.all(batch.flatMap(a => [...(a.full ? [] : [off]), core].map(async c => ({ js: await bundle(a.code, c), writes: a.writes })))), seen = await run(jobs);
        for (const a of batch) {
          a.full ||= seen.shift();
          const got = seen.shift(), at = a.full.findIndex((v, j) => v !== got[j]);
          if (at >= 0 && report(a, at, got) === false) return;
        }
      }
    };
    await compare(all, on, (a, at, got) => { if (++failed <= 3) console.log(`DIFFERENT: seed ${a.seed}, after ${at ? 'write ' + at + ' ' + JSON.stringify(a.writes[at - 1]) : 'the first render'}\n${a.code}\nMEMO off:\n  ${a.full[at]}\nMEMO on:\n  ${got[at]}`); });
    console.log(`${apps} random apps, ${failed} different with MEMO on; ${all.filter(a => a.full.some(v => v.includes('error '))).length} had a component throw`);
    if (apps >= 100) for (const [what, from, to] of MISTAKES) {
      let seeds = 0;
      const broken = code => { const c = on(code); if (c.split(from).length != 2) throw new Error(`expected core.js to have this once: ${from}`); return c.replace(from, to); };
      await compare(all, broken, () => { seeds++; });
      console.log(`control: ${what}, ${seeds ? 'noticed' : 'NOT NOTICED'} (${seeds} apps)`);
      if (!seeds) failed++;
    }
  } finally { await chrome.close(); }
  process.exitCode = failed ? 1 : 0;
})().catch(e => { console.error(e); process.exit(1); });
