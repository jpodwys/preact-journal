// Random apps for `specialize-attacks.js --random`: keyed siblings that are replaced together, with refs, effects, focus and elements the
// browser reacts to inside them, and inputs with all sorts of attributes. That is where what a run needs is hardest to see.
// A few write code that throws in development (one key twice, say); those are not counted.
let seed;
const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647, pick = a => a[Math.floor(rnd() * a.length)], maybe = p => rnd() < p;
const HEAD = "const mk=t=>({c})=>{L.push('r'+t);return <i>{c}</i>};const P=mk('p');const E=({t})=>{effect(()=>{L.push('on'+t);return()=>L.push('off'+t)});return <u>{t}</u>};const Q=({t,children})=>{L.push('q'+t);return <section>{children}</section>};const St=()=>{const q=state({a:s.n});return <em>{q.a}</em>};const Pg=()=>{L.push('see'+cur);return <b/>};let cur=0;const G=({t})=>{effect(()=>{cur=t;return()=>{cur='none'+t}});return <s/>};";
const word = () => pick(['x', 'y', '{s.n}', 'z{s.n}']);
// The same from a cleanup, a ref or a render, in the middle of an update. It goes for elements it already has: how much of
// the page is updated by then can differ, so what it would find there can too (docs/guides/setup.md).
const during = () => { const o = others().replace(/;s\.n\+\+/, '').replace(/const E=.*c=e\.childNodes,/, 'const e=root.firstChild,').replace('e.insertBefore(document.createElement(\'hr\'),x)', 'x&&x.before(document.createElement(\'hr\'))').replace('()=>', 'c=>'); return pick([`<Cl f={${o}}/>`, `<Rf f={${o}}/>`, `<Rn f={${o}}/>`]); };
const leaf = d => maybe(.12) ? during() : pick([() => `<P c={s.n}/>`, () => `<E t="${pick('abc')}"/>`, () => `<St/>`, () => `<Pg/>`, () => `<G t="${pick('de')}"/>`, () => `<em ref={e=>L.push('f'+!!e)}>${word()}</em>`, () => word(), () => `<span>${word()}</span>`,
  () => `<input class="foc" oninput={()=>{}}/>`, () => `<button class="foc">b</button>`, () => `<details name="g" ${pick(['open', 'open={s.n%2}', ''])}>d</details>`, () => `<input type="radio" name="r" checked={${pick(['true', 's.n%2', '!(s.n%2)'])}}/>`,
  () => `<select>${'<option>1</option><option key={"o"+s.n}>2</option><option key={"q"+s.n}>3</option>'}</select>`, () => `<a href="#q" class="foc">l</a>`, () => `<p tabindex="0" class="foc">t</p>`, () => `<svg><path d="M0 0"/></svg>`, () => `<textarea>${pick(['a', 'b'])}</textarea>`, () => `<video/>`, () => `<x-el/>`, () => input()])();
const ATTR = { type: ['"text"', '"range"', '"email"', '"number"', '"hidden"', '"submit"', '"search"', '"password"', '"checkbox"', '"color"', '"date"', 's.n%2?"text":"range"', 's.n%2?"email":"text"', 's.n%2?"hidden":"text"', 's.n%2?"password":undefined'], value: ['"hello"', '"300"', '" a@b.c , d@e.f "', '"a\\nb"', 's.n', '" "+s.n', 's.n%2?"q":undefined', 's.n%2?null:"7"', '"#ff0000"', '"2020-01-01"'],
  max: ['5', '500', 's.n*10'], min: ['10', '0'], step: ['7'], multiple: ['true', 's.n%2'], defaultValue: ['"d"', '"d"+s.n'], checked: ['true', 's.n%2'], defaultChecked: ['true'], maxLength: ['3'], pattern: ['"z"'], placeholder: ['"p"'], disabled: ['s.n%2'], class: ['"k"'], TYPE: ['"range"'], Value: ['"V"'], VALUE: ['"W"'], title: ['s.n'], readOnly: ['true'], size: ['4'], required: ['true'], selectionStart: ['2'], 'data-v': ['s.n'], name: ['"nm"'], minLength: ['9'], inputMode: ['"numeric"'], lang: ['"fr"'], dir: ['"rtl"'], autocomplete: ['"off"'], indeterminate: ['true'] };
const attrs = () => { const ks = Object.keys(ATTR).filter(k => maybe(k == 'value' ? .85 : k == 'type' ? .6 : .13)).sort(() => rnd() - .5); return ks.map(k => { const v = pick(ATTR[k]); return ` ${k}={${v}}`; }).join(''); };
const input = () => maybe(.75) ? maybe(.3) ? `{s.n%2?<input${attrs()}/>:<input${attrs()}/>}` : `<input${attrs()}/>` : maybe(.5) ? `<button value={"v"+s.n}>b</button>` : `<select value={s.n}><option value="1">1</option><option value={2}>2</option></select>`;
const key = () => pick([`"k${Math.floor(rnd() * 4)}"`, `"a"+s.n`, `"b"+s.n`, `"c"+(s.n%2)`, `"d"+(s.n>1)`, `"e"+s.n`]);
let used; const ukey = () => { for (let i = 0; i < 9; i++) { const k = key(); if (!used.has(k)) { used.add(k); return k; } } return `"u"+${used.size}`; };
const some = () => maybe(.2) ? pick([' {...(s.n%2?{title:"t"}:{})}', ' title={s.n%2?"t":null}', ' hidden={s.n%2==1}', ' onclick={s.n%2?()=>L.push("c"):null}', ' lang={undefined}']) : '';
const kid = d => { const k = maybe(.6) ? ` key={${ukey()}}` : ''; const keep = used; used = new Set(); let body = d ? Array.from({ length: 1 + Math.floor(rnd() * 2) }, () => maybe(.35) ? kid(d - 1) : leaf(d)).join('') : leaf(d); used = keep;
  const tag = pick(['b', 'div', 'li', 'Q', 'i']); const more = some(), el = tag == 'Q' ? `<Q${k} t="${pick('mn')}">${body}</Q>` : maybe(.12) && k ? `<E${k} t="w"/>` : `<${tag}${k}${more}${maybe(.15) ? ` style={${pick(['{top:s.n+"px"}', 's.n%2?{left:"1px"}:undefined', '{color:"red"}', '{color:s.n%2?"red":null}'])}}` : ''}>${body}</${tag}>`;
  return maybe(.15) ? `{s.n${pick(['%2', '>1', '==1'])}?${el}:${pick(['null', '"t"', '<b>o</b>'])}}` : maybe(.08) ? `{[1,2,3].slice(s.n%3).map(x=><i>{x}</i>)}` : el; };
// What other code may do to the children of an element: add a node, move one or take one out.
function others() { return `()=>{const E=[...root.querySelectorAll('main,div,section,b,li,i')],e=E[${Math.floor(rnd() * 20)}%E.length],c=e.childNodes,x=c[${Math.floor(rnd() * 5)}%(c.length||1)]||null;${
  pick(["e.append('new')", "e.insertBefore(document.createElement('hr'),x)", 'x&&e.append(x)', 'x&&e.prepend(x)', 'x&&x.remove()'])}${maybe(.5) ? ';s.n++' : ''}}`; }
const app = () => { used = new Set(); const kids = Array.from({ length: 1 + Math.floor(rnd() * 4) }, () => kid(2)).join('') + (maybe(.4) ? input().replace(/^\{(.*)\}$/s, '{$1}') : '');
  const f = `()=>{const f=root.querySelectorAll('.foc');f[${Math.floor(rnd() * 3)}%(f.length||1)]?.focus()}`; const w = () => pick(['()=>{s.n=1}', '()=>{s.n=2}', '()=>{s.n=3}', '()=>s.n++', f, f, `()=>{const p=root.querySelector('[style],b,div');p.style.opacity='.5'}`,
    ...maybe(.4) ? [others(), others(), others()] : []]);
  return HEAD + `const Cl=({f})=>{effect(()=>{const c=[...root.firstChild.childNodes];return()=>f(c)});return <u>cl</u>};const Rf=({f})=>{const m=ref(()=>({}));effect(()=>{m.c=[...root.firstChild.childNodes]});return <em ref={e=>{e||m.c&&f(m.c)}}>m</em>};const Rn=({f})=>{const m=ref(()=>({}));effect(()=>{m.c=[...root.firstChild.childNodes]});if(m.c&&m.d!=s.n&&s.n%2)f(m.c);m.d=s.n;return <u>rn</u>};` + `const App=()=><main${maybe(.5) ? ` onfocusout={()=>L.push('fo')} onblur={()=>L.push('bl')}` : ''} onchange={()=>L.push('ch')}>${kids}</main>;act=[${Array.from({ length: 6 }, w)}];`; };

module.exports = (count, first) => {
  seed = first * 7919;
  // Every eighth runs by itself, since only one frame can have the focus.
  return Array.from({ length: count }, (_, i) => { const at = seed; return [i % 8 ? 'app' : 'focus', 'app ' + at, app()]; });
};
