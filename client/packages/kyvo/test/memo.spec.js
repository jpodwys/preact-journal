const { expect } = window.chai; // karma-chai global: a mangled bundle must not rewrite chai itself
import { h, render, store, state, effect, ref } from '../core.js';
import { lazy, Exit } from '../helpers.js';
import { mount, frame, captureErrors, devOnly, prodOnly, MEMO, SKIPS } from './core.spec.js';

// How often each component ran. Only production counts: in development a skipped component runs too, to check it (see verify in core.js).
const counts = MEMO ? prodOnly : it.skip;

describe('MEMO: a component runs only when its props or what it read changed', () => {
  counts('a store write runs the components that read the key, and no others', async () => {
    const g = store({ a: 0, b: 0 }), ran = [];
    const A = () => { ran.push('A'); return <i>{g.a}</i>; };
    const B = () => { ran.push('B'); return <b>{g.b}</b>; };
    const App = () => { ran.push('App'); return <div><p><A /></p><B /></div>; };
    const host = mount(<App />);
    ran.length = 0;
    g.a = 1;
    await frame();
    expect(ran).to.deep.equal(['A']);
    expect(host.textContent).to.equal('10');
  });

  counts('a state write runs the component that read it, not its parent, siblings or children', async () => {
    const ran = [];
    let s;
    const Leaf = () => { ran.push('Leaf'); return <u />; };
    const Holder = () => { ran.push('Holder'); s = state({ n: 0 }); return <i>{s.n}<Leaf /></i>; };
    const App = () => { ran.push('App'); return <div><Holder /><Leaf /></div>; };
    const host = mount(<App />);
    ran.length = 0;
    s.n = 1;
    await frame();
    expect(ran).to.deep.equal(['Holder']);
    expect(host.textContent).to.equal('1');
  });

  counts('one changed item in a list runs the list and that row', async () => {
    const g = store({ items: [{ id: 1, t: 'a' }, { id: 2, t: 'b' }, { id: 3, t: 'c' }] }), ran = [];
    const Row = ({ item }) => { ran.push(item.id); return <li>{item.t}</li>; };
    const List = () => <ul>{g.items.map(item => <Row key={item.id} item={item} />)}</ul>;
    const host = mount(<List />);
    ran.length = 0;
    g.items = g.items.map(i => i.id == 2 ? { ...i, t: 'B' } : i);
    await frame();
    expect(ran).to.deep.equal([2]);
    expect(host.textContent).to.equal('aBc');
  });

  counts('render() called directly runs everything', () => {
    let ran = 0;
    const C = () => { ran++; return <i />; };
    const host = mount(<C />);
    render(<C />, host);
    expect(ran).to.equal(2);
  });

  counts('a write that puts the old value back before the render runs nothing', async () => {
    const g = store({ n: 0 });
    let ran = 0;
    const C = () => { ran++; return <i>{g.n}</i>; };
    mount(<C />);
    g.n = 1; g.n = 0;
    await frame();
    expect(ran).to.equal(1);
  });

  it('a read inside a function the parent passes counts for the component that calls it', async () => {
    const g = store({ n: 0 });
    const Child = ({ get }) => <i>{get()}</i>, get = () => g.n;
    const App = () => <div><Child get={get} /></div>;
    const host = mount(<App />);
    g.n = 7;
    await frame();
    expect(host.textContent).to.equal('7');
  });

  it('a key that is only tested with `in` counts as read', async () => {
    const g = store({});
    const App = () => <i>{'x' in g ? 'yes' : 'no'}</i>;
    const host = mount(<App />);
    g.x = undefined;
    g.x = 1;
    await frame();
    expect(host.textContent).to.equal('yes');
  });

  it('a component inside unchanged elements inside an unchanged component still updates, and may swap its element', async () => {
    let s;
    const Leaf = () => { s = state({ on: 0 }); return s.on ? <b>on</b> : <i>off</i>; };
    const Mid = () => <section><p><span><Leaf /></span></p><em>after</em></section>;
    const App = () => <div><Mid /></div>;
    const host = mount(<App />);
    s.on = 1;
    await frame();
    expect(host.innerHTML).to.equal('<div><section><p><span><b>on</b></span></p><em>after</em></section></div>');
  });

  it('an element kept in a variable still updates below', async () => {
    const g = store({ n: 0 });
    const Leaf = () => <i>{g.n}</i>, kept = <p><Leaf /></p>;
    const host = mount(<div>{kept}</div>);
    g.n = 1;
    await frame();
    expect(host.textContent).to.equal('1');
  });

  it('a component that threw runs again on the next render, whatever was written', async () => {
    const g = store({ n: 0, other: 0 });
    let fail = 0;
    const C = () => { const { n } = g; if (fail) throw new Error('no'); return <i>{n}</i>; };
    const cap = captureErrors(), host = mount(<C />);
    fail = 1;
    g.n = 1;
    await frame();
    fail = 0;
    g.other = 1;
    await frame();
    cap.restore();
    expect(host.textContent).to.equal('1');
  });

  it('effects with deps run when a dep changes, and those of a skipped component stay as they are', async () => {
    const g = store({ a: 0, b: 0 }), log = [];
    const C = () => { const { a } = g; effect(() => { log.push('on ' + a); return () => log.push('off ' + a); }, [a]); return <i />; };
    const App = () => <div>{g.b}<C /></div>;
    mount(<App />);
    g.b = 1;
    await frame();
    g.a = 1;
    await frame();
    expect(log).to.deep.equal(['on 0', 'off 0', 'on 1']);
  });

  (MEMO ? devOnly : it.skip)('throws once when a skipped component would show something else, and the rest of the page still updates', async () => {
    const g = store({ n: 0 }), cap = captureErrors();
    let outside = 'a';
    const C = () => <i>{outside}</i>, N = () => <b>{g.n}</b>;
    const host = mount(<div><C /><N /></div>);
    try {
      outside = 'b';
      g.n = 1;
      await frame();
      expect(host.textContent).to.equal('a1');
      g.n = 2;
      await frame();
    } finally { cap.restore(); }
    expect(host.textContent).to.equal('a2');
    expect(cap.errs.length).to.equal(1);
    expect(String(cap.errs[0])).to.match(/C: .*would now show something else/);
  });

  (MEMO ? devOnly : it.skip)('throws when the keys of a store are listed during a render', () => {
    const g = store({ a: 1 }), C = () => <i>{Object.keys(g).length}</i>;
    expect(() => mount(<C />)).to.throw(/listed during a render/);
    expect(Object.keys(g)).to.deep.equal(['a']);
  });

  it('every instance of a lazy component follows a retry', async () => {
    let ok = 0;
    const retry = [];
    const L = lazy(() => ok ? Promise.resolve(() => <b>loaded</b>) : Promise.reject(new Error('no')), null, p => { retry.push(p.retry); return <i>failed</i>; });
    const host = mount(<div><L /><L /></div>);
    await frame(); await frame();
    expect(host.textContent).to.equal('failedfailed');
    ok = 1;
    retry[0]();
    await frame(); await frame(); await frame();
    expect(host.textContent).to.equal('loadedloaded');
  });

  it('a child that swaps its element while Exit animates it out is still marked, and still goes', async () => {
    const css = document.head.appendChild(document.createElement('style'));
    css.textContent = '@keyframes memo-out { to { opacity: 0; } } .memo-out[data-exit] { animation: memo-out .15s; }';
    try {
      const g = store({ on: 1, swap: 0 });
      const Child = () => g.swap ? <u class="memo-out">x</u> : <b class="memo-out">x</b>;
      const App = () => <Exit>{g.on ? <Child key="a" /> : null}</Exit>;
      const host = mount(<div><App /></div>);
      await frame();
      g.on = 0;
      await frame(); await frame();
      g.swap = 1;
      await frame(); await frame();
      expect(host.querySelector('u').dataset.exit).to.equal('a');
      expect(host.querySelector('u').inert).to.equal(true);
      await new Promise(r => setTimeout(r, 300));
      await frame();
      expect(host.querySelector('u')).to.equal(null);
    } finally { css.remove(); }
  });

  it('a component given another\'s whole props object updates with it', async () => {
    const g = store({ label: 'a' });
    const Child = ({ p }) => <i>{p.label}</i>, Parent = props => <Child p={props} />, App = () => <Parent label={g.label} />;
    const host = mount(<App />);
    g.label = 'b';
    await frame();
    expect(host.textContent).to.equal('b');
  });

  it('render() called directly runs everything, also after a scheduled render that had nothing to render', async () => {
    let out = 'a';
    const g = store({ n: 0 }), A = () => <i>{out}</i>, one = mount(<A />), two = mount(<b />);
    g.n = 1;
    render(null, two);
    await frame();
    out = 'b';
    render(<A />, one);
    expect(one.textContent).to.equal('b');
  });

  it('a render that was cut short is repaired, also when another element is rendered in between', async () => {
    const g = store({ n: 0, m: 0 }), other = mount(null), { createElement } = document;
    const A = () => <i><em key={g.n} /><b>{g.n}</b></i>, App = () => <div><A /><u>{g.m}</u></div>;
    const host = mount(<App />), cap = captureErrors();
    document.createElement = () => { throw new Error('cut'); };   // the new <em>, before kyvo gets to the <b>
    try { g.n = 1; await frame(); } finally { document.createElement = createElement; cap.restore(); }
    expect(cap.errs.map(String)).to.deep.equal(['Error: cut']);
    expect(host.querySelector('b').textContent).to.equal('0');
    render(null, other);
    g.m = 1;
    await frame();
    expect(host.querySelector('b').textContent).to.equal('1');
  });

  counts('a getter is computed again, and its component run, only when something it read changed', async () => {
    let computed = 0, ran = 0;
    const g = store({ items: [3, 1], n: 0, get sorted() { computed++; return [...this.items].sort(); }, get first() { return this.sorted[0]; } });
    const C = () => { ran++; return <i>{g.first}</i>; }, N = () => <b>{g.n}</b>;
    const host = mount(<div><C /><N /></div>);
    expect([computed, ran]).to.deep.equal([1, 1]);
    g.n = 1;
    await frame();
    expect([computed, ran, host.textContent]).to.deep.equal([1, 1, '11']);
    g.items = [5, 2];
    await frame();
    expect([computed, ran, host.textContent]).to.deep.equal([2, 2, '21']);
  });

  it('a getter follows the branch it took, another store, and a value from outside that it returns', async () => {
    const other = store({ v: 'x' });
    let outside = 1;
    const g = store({ on: false, a: 1, n: 0, get pick() { return this.on ? this.a : other.v; }, get out() { return outside; } });
    const C = () => <i>{g.pick}</i>, O = () => <b>{g.out}</b>, N = () => <u>{g.n}</u>;
    const host = mount(<div><C /><O /><N /></div>), seen = [];
    for (const write of [() => { other.v = 'y'; }, () => { g.on = true; }, () => { g.a = 2; }, () => { outside = 3; g.n = 1; }]) {
      write();
      await frame();
      seen.push(host.textContent);
    }
    expect(seen).to.deep.equal(['y10', '110', '210', '231']);
  });

  it('an effect given a new object as a dep every time runs again only when its component does', async () => {
    const g = store({ a: 0, b: 0 }), log = [];
    const C = () => { effect(() => { log.push(g.a); }, [{}]); return <i>{g.a}</i>; };
    mount(<div><C /></div>);
    g.b = 1;
    await frame();
    if (MEMO) expect(log).to.deep.equal([0]);
    g.a = 1;
    await frame();
    expect(log[log.length - 1]).to.equal(1);
  });

  it('a getter of a store that throws stops only the component that reads it', async () => {
    const g = store({ items: [{ name: 'x' }], n: 0, get first() { return this.items[0].name; } });
    const Bad = () => <i>{g.first}</i>, After = () => <b>{g.n}</b>;
    const host = mount(<div><Bad /><After /></div>), cap = captureErrors();
    g.items = [];
    g.n = 1;
    await frame();
    cap.restore();
    expect(host.textContent).to.equal('x1');
    expect(cap.errs.length).to.equal(1);
  });

  (MEMO ? devOnly : it.skip)('throws when a skipped component would run an effect again, but not for a dep that is only a new object', async () => {
    const g = store({ n: 0 }), cap = captureErrors(), log = [];
    let path = '/a';
    const Tracks = () => { const p = path; effect(() => { log.push(p); }, [p]); return <i />; };
    const Fine = () => { effect(() => {}, [[1]]); return <b />; };
    mount(<div><Tracks /><Fine /></div>);
    try {
      path = '/b';
      g.n = 1;
      await frame();
    } finally { cap.restore(); }
    expect(cap.errs.length).to.equal(1);
    expect(String(cap.errs[0])).to.match(/Tracks: .*run an effect again/);
    expect(log).to.deep.equal(['/a']);
  });

  (MEMO ? devOnly : it.skip)('throws when a store is asked with hasOwn during a render', () => {
    const g = store({ a: 1 }), C = () => <i>{String(Object.hasOwn(g, 'b'))}</i>;
    expect(() => mount(<C />)).to.throw(/use `in`/);
    expect(Object.hasOwn(g, 'a')).to.equal(true);
  });

  (MEMO ? devOnly : it.skip)('warns once, naming the props, when many of a component run again only for props that are new but hold the same', async () => {
    const g = store({ n: 0, v: 0 }), warnings = [], { warn } = console;
    const many = (n, f) => Array.from({ length: n }, (_, i) => f(i));
    const Handler = ({ pick }) => <i onclick={pick} />, List = ({ ids, opts }) => <i>{ids[0] + opts.a}</i>;
    const Few = ({ pick }) => <i onclick={pick} />, Kids = ({ children }) => <i>{children}</i>, New = ({ o }) => <i>{o.v}</i>, When = ({ at }) => <i>{+at}</i>;
    const Same = ({ pick }) => <i onclick={pick} />, Reads = ({ pick }) => <i onclick={pick}>{g.n}</i>, shared = () => {};
    const App = () => <div title={String(g.n)}>
      {many(60, i => <Handler key={i} pick={() => i} />)}
      {many(50, i => <List key={'l' + i} ids={[i]} opts={{ a: 1 }} />)}
      {many(49, i => <Few key={'f' + i} pick={() => i} />)}
      {many(60, i => <Kids key={'k' + i}><b>{i}</b></Kids>)}
      {many(60, i => <New key={'n' + i} o={{ v: g.n }} />)}
      {many(60, i => <When key={'w' + i} at={new Date(g.n)} />)}
      {many(60, i => <Same key={'s' + i} pick={shared} />)}
      {many(60, i => <Reads key={'r' + i} pick={() => i} />)}
    </div>;
    mount(<App />);
    console.warn = m => warnings.push(m);
    try { for (g.n = 1; g.n < 4; g.n++) await frame(); } finally { console.warn = warn; }
    expect(warnings.length).to.equal(2);
    expect(warnings[0]).to.match(/^Handler: 50 or more .*"pick" is a new function on every render\. Create the handler inside Handler, or pass a shared function and an id\.$/);
    expect(warnings[1]).to.match(/^List: .*"ids" is a new array and "opts" is a new object on every render\. Make the object or array once/);
  });

  it('rows run only once when they make their own handler, or get a shared one: a module function, or one kept in a ref', async () => {
    const g = store({ n: 0 }), runs = { own: 0, shared: 0, kept: 0 }, seen = [];
    const pick = id => { seen.push(id); };
    const Own = ({ id }) => { runs.own++; return <b onclick={() => pick(id)} />; };
    const Shared = ({ id, onPick }) => { runs.shared++; return <u onclick={() => onPick(id)} />; };
    const Kept = ({ id, onPick }) => { runs.kept++; return <i onclick={() => onPick(id)} />; };
    const App = props => {
      const s = state({ open: 0 }), act = ref(() => ({ pick: id => { s.open += id; seen.push(s.open, props.label); } }));
      return <div title={g.n + ' ' + s.open}><Own id={1} /><Shared id={2} onPick={pick} /><Kept id={3} onPick={act.pick} /></div>;
    };
    const Root = () => <App label={'l' + g.n} />;
    const host = mount(<Root />);
    g.n = 1;
    await frame();
    for (const t of ['b', 'u', 'i', 'i']) host.querySelector(t).click();
    expect(seen).to.deep.equal([1, 2, 3, 'l1', 6, 'l1']);
    if (SKIPS) expect(runs).to.deep.equal({ own: 1, shared: 1, kept: 1 });
  });
});
