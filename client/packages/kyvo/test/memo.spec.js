const { expect } = window.chai; // karma-chai global: a mangled bundle must not rewrite chai itself
import { h, render, store, state, effect } from '../core.js';
import { mount, frame, captureErrors, devOnly, prodOnly, MEMO } from './core.spec.js';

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

  (MEMO ? devOnly : it.skip)('warns once when a skipped component would show something else', async () => {
    const g = store({ n: 0 }), warnings = [], { warn } = console;
    let outside = 'a';
    const C = () => <i>{outside}</i>;
    mount(<div><C /></div>);
    console.warn = m => warnings.push(m);
    try {
      outside = 'b';
      g.n = 1;
      await frame();
      g.n = 2;
      await frame();
    } finally { console.warn = warn; }
    expect(warnings.length).to.equal(1);
    expect(warnings[0]).to.match(/^C: .*would now show something else/);
  });

  (MEMO ? devOnly : it.skip)('throws when the keys of a store are listed during a render', () => {
    const g = store({ a: 1 }), C = () => <i>{Object.keys(g).length}</i>;
    expect(() => mount(<C />)).to.throw(/listed during a render/);
    expect(Object.keys(g)).to.deep.equal(['a']);
  });
});
