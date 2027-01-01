const { expect } = window.chai; // karma-chai global: a mangled bundle must not rewrite chai itself
import { h, render, store, watch, state, effect, ref, _reads, _stateNames } from '../core.js';
import { listen } from '../helpers.js';

// ---------------------------------------------------------------- harness
// Renders are deferred to requestAnimationFrame, and our rAF callback is
// registered before the test's, so awaiting two frames guarantees the flush ran.
export const frame = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));

export const devOnly = (typeof __DEV__ === 'undefined' || __DEV__) ? it : it.skip;
export const prodOnly = (typeof __DEV__ === 'undefined' || __DEV__) ? it.skip : it;

const sink = {};   // stale-prop tests need a callback that reads a prop and has somewhere to put it
let hosts = [];
export function mount(vnode) {
  const host = document.createElement('div');
  document.body.appendChild(host);
  hosts.push(host); // tracked first so a throwing render is still cleaned up
  render(vnode, host);
  return host;
}
afterEach(async () => {
  for (const host of hosts) { try { render(null, host); } catch (e) {} host.remove(); }
  hosts = [];
  await frame(); // let any render scheduled by this test drain before the next one
});

// Errors thrown inside a rAF callback arrive on window.onerror, not at the caller.
export function captureErrors() {
  const errs = [], prev = window.onerror;
  window.onerror = (msg, src, line, col, err) => { errs.push(err || new Error(msg)); return true; };
  return { errs, restore: () => { window.onerror = prev; } };
}

describe('h()', () => {
  it('creates a vnode with type, props and children', () => {
    const v = h('div', { id: 'x' }, 'hello');
    expect(v.type).to.equal('div');
    expect(v.props.id).to.equal('x');
    expect(v.props.children).to.deep.equal(['hello']);
  });
  it('flattens nested arrays', () => {
    expect(h('div', null, [1, [2, 3], 4]).props.children).to.deep.equal([1, 2, 3, 4]);
  });
  it('turns null, undefined, true, false into empty strings that hold their position; keeps 0', () => {
    expect(h('p', null, true, false, null, undefined, 'ok', 0, '').props.children).to.deep.equal(['', '', '', '', 'ok', 0, '']);
  });
  it('exposes key on the vnode', () => {
    expect(h('li', { key: 'a' }).key).to.equal('a');
  });
});

describe('render(): renderer contract', () => {
  it('creates elements, attributes and text', () => {
    const host = mount(<div id="a" title="t">hi <b>there</b></div>);
    const div = host.firstChild;
    expect(div.id).to.equal('a');
    expect(div.getAttribute('title')).to.equal('t');
    expect(div.textContent).to.equal('hi there');
  });

  it('updates text in place without replacing the text node', () => {
    const host = mount(<p>one</p>);
    const text = host.firstChild.firstChild;
    render(<p>two</p>, host);
    expect(host.firstChild.firstChild).to.equal(text);
    expect(text.nodeValue).to.equal('two');
  });

  it('leaves text the user edited alone until the virtual text changes (contenteditable)', () => {
    const host = mount(<p>{'a'}</p>);
    const node = host.firstChild.firstChild;
    node.nodeValue = 'typed';
    render(<p>{'a'}</p>, host);
    expect(node.nodeValue).to.equal('typed');
    render(<p>{'b'}</p>, host);
    expect(node.nodeValue).to.equal('b');
  });

  it('does not resurrect a child node the user replaced (contenteditable)', () => {
    const host = mount(<div>{'a'}</div>);
    host.firstChild.textContent = 'typed'; // the browser swaps in a new text node
    render(<div>{'a'}</div>, host);
    expect(host.firstChild.textContent).to.equal('typed');
    render(<div>{'a'}<b /></div>, host);
    expect(host.firstChild.textContent).to.equal('typed');
  });

  it('leaves attributes the user changed alone until the virtual value changes', () => {
    const host = mount(<input value="a" />);
    const input = host.firstChild;
    input.value = 'typed';
    render(<input value="a" />, host);
    expect(input.value).to.equal('typed');
    render(<input value="b" />, host);
    expect(input.value).to.equal('b');
  });

  it('sets class, string style and object style, and clears removed style keys', () => {
    const host = mount(<div class="a" style="color: red" />);
    expect(host.firstChild.className).to.equal('a');
    expect(host.firstChild.style.color).to.equal('red');
    render(<div class="b" style={{ marginTop: '2px', color: 'blue' }} />, host);
    expect(host.firstChild.className).to.equal('b');
    expect(host.firstChild.style.marginTop).to.equal('2px');
    render(<div style={{ color: 'blue' }} />, host);
    expect(host.firstChild.style.marginTop).to.equal('');
  });

  it('handles boolean attributes and value/checked as properties', () => {
    const host = mount(<div><input disabled value="v" /><input type="checkbox" checked /></div>);
    const [a, b] = host.querySelectorAll('input');
    expect(a.disabled).to.equal(true);
    expect(a.value).to.equal('v');
    expect(b.checked).to.equal(true);
    render(<div><input value="w" /><input type="checkbox" /></div>, host);
    expect(a.disabled).to.equal(false);
    expect(a.hasAttribute('disabled')).to.equal(false);
    expect(a.value).to.equal('w');
    expect(b.checked).to.equal(false);
  });

  it('removes attributes that disappear between renders', () => {
    const host = mount(<div id="a" title="t" />);
    render(<div id="a" />, host);
    expect(host.firstChild.hasAttribute('title')).to.equal(false);
  });

  it('replaces (never duplicates) event listeners across renders', () => {
    const calls = [];
    const host = mount(<button onclick={() => calls.push('a')} />);
    render(<button onclick={() => calls.push('b')} />, host);
    host.firstChild.click();
    expect(calls).to.deep.equal(['b']);
    render(<button />, host);
    host.firstChild.click();
    expect(calls).to.deep.equal(['b']);
  });

  it('creates svg elements in the svg namespace and sets class via attribute', () => {
    const host = mount(<svg class="icon"><path d="M0 0" /></svg>);
    const svg = host.firstChild;
    expect(svg.namespaceURI).to.equal('http://www.w3.org/2000/svg');
    expect(svg.firstChild.namespaceURI).to.equal('http://www.w3.org/2000/svg');
    expect(svg.getAttribute('class')).to.equal('icon');
  });

  it('renders null/false children as nothing and swaps them in and out', () => {
    const host = mount(<div>{false}<i /></div>);
    expect(host.querySelectorAll('i').length).to.equal(1);
    render(<div><b />{null}<i /></div>, host);
    expect(host.querySelectorAll('b').length).to.equal(1);
    render(<div>{false}<i /></div>, host);
    expect(host.querySelectorAll('b').length).to.equal(0);
  });

  it('replaces a node when the type changes', () => {
    const host = mount(<div><p>x</p></div>);
    const old = host.querySelector('p');
    render(<div><span>x</span></div>, host);
    expect(host.querySelector('p')).to.equal(null);
    expect(host.querySelector('span')).to.not.equal(old);
  });

  it('keyed children keep their DOM nodes when reordered, added and removed', () => {
    const list = (keys) => <ul>{keys.map(k => <li key={k}>{k}</li>)}</ul>;
    const host = mount(list(['a', 'b', 'c']));
    const [a, b, c] = host.querySelectorAll('li');
    render(list(['c', 'a', 'd']), host);
    const lis = host.querySelectorAll('li');
    expect(lis.length).to.equal(3);
    expect(lis[0]).to.equal(c);
    expect(lis[1]).to.equal(a);
    expect(lis[2].textContent).to.equal('d');
    expect(b.isConnected).to.equal(false);
  });

  it('handles mixed keyed and unkeyed siblings in one list', () => {
    const host = mount(<div><i key="k">k</i><b>u</b></div>);
    render(<div><b>u2</b><i key="k">k</i></div>, host);
    expect(host.textContent).to.equal('u2k');
  });

  it('calls function components with (props) and nothing else', () => {
    let args;
    const C = (...a) => { args = a; return <p />; };
    mount(<C n={1} />);
    expect(args[0].n).to.equal(1);
    expect(args.length).to.equal(1);   // no second argument: hooks are imported
  });

  it('calls refs after commit, so the element is attached (focus works)', () => {
    let attached, focused;
    const host = mount(<input ref={el => { attached = document.body.contains(el); el.focus(); focused = document.activeElement === el; }} />);
    expect(attached).to.equal(true);
    expect(focused).to.equal(true);
  });

  it('runs callback refs with the element on create and null on removal, and not on later renders', () => {
    const log = [];
    // A new function on every render, as an inline arrow is.
    const view = n => <div ref={el => log.push([n, el && el.tagName])} />;
    const host = mount(view(1));
    render(view(2), host);
    render(view(3), host);
    expect(log).to.deep.equal([[1, 'DIV']]);
    render(null, host);
    expect(log).to.deep.equal([[1, 'DIV'], [3, null]]);     // removal calls the ref of the last render
  });

  it('runs a ref added to an existing element, and nulls one taken off it', () => {
    const log = [];
    const ref = el => log.push(el && el.tagName);
    const host = mount(<div />);
    render(<div ref={ref} />, host);
    render(<div />, host);
    expect(log).to.deep.equal(['DIV', null]);
  });
});

describe('store()', () => {
  it('reads and writes like a plain object', () => {
    const s = store({ a: 1 });
    s.a = 2;
    expect(s.a).to.equal(2);
    expect(Object.keys(s)).to.deep.equal(['a']);
  });

  it('returns assigned values by identity (shallow, nothing wrapped)', () => {
    const s = store({});
    const arr = [{ id: 1 }];
    s.arr = arr;
    expect(s.arr).to.equal(arr);
    expect(structuredClone(s.arr)).to.deep.equal([{ id: 1 }]); // safe to hand to IndexedDB
  });

  it('a write renders on the next frame, never synchronously', async () => {
    const s = store({ n: 0 });
    let calls = 0;
    const App = () => { calls++; return <p>{s.n}</p>; };
    const host = mount(<App />);
    expect(calls).to.equal(1);
    s.n = 1;
    expect(calls).to.equal(1);
    expect(host.textContent).to.equal('0');
    await frame();
    expect(calls).to.equal(2);
    expect(host.textContent).to.equal('1');
  });

  it('coalesces many writes in one tick into one render', async () => {
    const s = store({ a: 0, b: 0 });
    let calls = 0;
    const App = () => { calls++; return <p>{s.a},{s.b}</p>; };
    const host = mount(<App />);
    s.a = 1; s.b = 1; s.a = 2; s.b = 2;
    await frame();
    expect(calls).to.equal(2);
    expect(host.textContent).to.equal('2,2');
  });

  it('writes to different stores and state in one tick share one render', async () => {
    const s1 = store({ n: 0 }), s2 = store({ n: 0 });
    let calls = 0, local;
    const App = (p) => { calls++; local = state({ n: 0 }); return <p>{s1.n}{s2.n}{local.n}</p>; };
    const host = mount(<App />);
    s1.n = 1; s2.n = 1; local.n = 1;
    await frame();
    expect(calls).to.equal(2);
    expect(host.textContent).to.equal('111');
  });

  it('an unchanged write (Object.is) schedules nothing, including NaN', async () => {
    const s = store({ n: 1, x: NaN });
    let calls = 0;
    mount(<p>{(calls++, s.n)}</p>);
    s.n = 1; s.x = NaN;
    await frame();
    expect(calls).to.equal(1);
  });

  it('any component in the tree reads a store with no wiring', async () => {
    const app = store({ name: 'a' });
    const Leaf = () => <i>{app.name}</i>;
    const Mid = () => <div><Leaf /></div>;
    const Top = () => <section><Mid /></section>;
    const host = mount(<Top />);
    expect(host.textContent).to.equal('a');
    app.name = 'b';
    await frame();
    expect(host.textContent).to.equal('b');
  });

  it('re-runs every component on a render, even with identical props (brute force)', async () => {
    const s = store({ n: 0 });
    let childCalls = 0;
    const Child = () => { childCalls++; return <i />; };
    const Top = () => <div>{s.n}<Child same="x" /></div>;
    mount(<Top />);
    s.n = 1;
    await frame();
    expect(childCalls).to.equal(2);
  });

  it('a write with nothing rendered is a harmless no-op', async () => {
    const s = store({ a: 1 });
    s.a = 2;
    await frame();
    expect(s.a).to.equal(2);
  });

  it('a write after render(null, host) does not resurrect the tree', async () => {
    const s = store({ n: 0 });
    let calls = 0;
    const host = mount(<p>{(calls++, s.n)}</p>);
    render(null, host);
    s.n = 1;
    await frame();
    expect(calls).to.equal(1);
    expect(host.textContent).to.equal('');
  });
});

describe('a render that is waiting runs before a click, Enter or a submit', () => {
  const on = (el, type, init) => el.dispatchEvent(new (type == 'click' ? MouseEvent : type == 'keydown' ? KeyboardEvent : Event)(type, { bubbles: true, cancelable: true, ...init }));
  const typed = (input, text) => { input.value = text; on(input, 'input'); };
  const Form = props => {
    const s = state({ text: '' });
    const send = () => { props.sent.push(s.text); s.text = ''; };
    return <form onsubmit={e => { e.preventDefault(); send(); }}>
      <input value={s.text} oninput={e => { s.text = e.currentTarget.value; }} onkeydown={e => { if (props.keys && e.key == 'Enter') send(); }} />
      <button type="button" onclick={send}>Send</button>
    </form>;
  };

  for (const [name, go, keys] of [['a submit', host => on(host.querySelector('form'), 'submit')], ['a click', host => on(host.querySelector('button'), 'click')],
    ['Enter', host => on(host.querySelector('input'), 'keydown', { key: 'Enter' }), true]]) {
    it(`a field that is typed in and cleared by ${name} within a frame is empty`, async () => {
      const sent = [], host = mount(<Form sent={sent} keys={keys} />), input = host.querySelector('input');
      for (const text of ['milk', 'eggs']) {
        typed(input, text);
        go(host);
        await frame();
        expect(input.value).to.equal('');
      }
      expect(sent).to.deep.equal(['milk', 'eggs']);
    });
  }

  it('a submit inside a shadow root counts too', async () => {
    const sent = [], outer = mount(<div />).firstChild, host = outer.attachShadow({ mode: 'open' }).appendChild(document.createElement('div'));
    render(<Form sent={sent} />, host);
    typed(host.querySelector('input'), 'milk');
    on(host.querySelector('form'), 'submit');
    await frame();
    expect([sent.join(), host.querySelector('input').value]).to.deep.equal(['milk', '']);
    render(null, host);
  });

  it('a handler that uses a value from the render sees the last one', async () => {
    const App = () => { const s = state({ on: false }), on = s.on; return <button onclick={() => { s.on = !on; }}>{String(on)}</button>; };
    const host = mount(<App />), button = host.querySelector('button');
    on(button, 'click');
    on(button, 'click');
    await frame();
    expect(button.textContent).to.equal('false');
  });

  it('renders once for it, not again on the frame, and not at all when nothing was written', async () => {
    let runs = 0;
    const app = store({ n: 0 }), App = () => { runs++; return <button>{app.n}</button>; };
    const host = mount(<App />), button = host.querySelector('button');
    runs = 0;
    on(button, 'click');
    expect(runs).to.equal(0);
    app.n = 1;
    on(button, 'click');
    expect([runs, button.textContent]).to.deep.equal([1, '1']);
    await frame();
    expect(runs).to.equal(1);
    app.n = 2;
    await frame();
    expect([runs, button.textContent]).to.deep.equal([2, '2']);
  });

  it('runs before every handler, not between two of one event', () => {
    const app = store({ open: true }), seen = [];
    const App = () => <div onclick={() => seen.push(host.querySelectorAll('button').length)}>{app.open && <button onclick={() => { app.open = false; }}>x</button>}</div>;
    const host = mount(<App />);
    on(host.querySelector('button'), 'click');
    expect(seen).to.deep.equal([1]);
  });

  it('other keys wait for the frame, so fast typing cannot queue up renders', async () => {
    const app = store({ n: 0 }), host = mount(h(() => <input title={app.n} />)), input = host.querySelector('input');
    app.n = 1;
    on(input, 'keydown', { key: 'a' });
    expect(input.title).to.equal('0');
    await frame();
    expect(input.title).to.equal('1');
  });

  for (const shadow of [false, true]) {
    it(`a checkbox clicked twice within a frame ends as it began${shadow ? ', in a shadow root too' : ''}`, async () => {
      const s = store({ on: false }), outer = mount(<div />).firstChild;
      const host = shadow ? outer.attachShadow({ mode: 'open' }).appendChild(document.createElement('div')) : outer;
      render(h(() => <label>on <input type="checkbox" checked={s.on} onchange={e => { s.on = e.currentTarget.checked; }} /></label>), host);
      const box = host.querySelector('input');
      box.click(); box.click();
      await frame();
      expect([s.on, box.checked]).to.deep.equal([false, false]);
      box.click(); box.click(); box.click();
      await frame();
      expect([s.on, box.checked]).to.deep.equal([true, true]);
      host.querySelector('label').click(); host.querySelector('label').click();
      await frame();
      expect([s.on, box.checked]).to.deep.equal([true, true]);
      render(null, host);
    });
  }

  it('an effect that writes and then clicks does not start a render inside the one it belongs to', async () => {
    const app = store({ n: 0 }), log = [];
    const Child = props => { effect(() => { log.push('effect ' + props.name); if (props.name == 'a') { app.n = 1; document.getElementById('press').click(); log.push('clicked'); } }); return <i />; };
    const App = () => { log.push('render ' + app.n); return <p><Child name="a" /><Child name="b" /><button id="press" /></p>; };
    mount(<App />);
    expect(log).to.deep.equal(['render 0', 'effect a', 'clicked', 'effect b']);
    await frame();
    expect(log.slice(4)).to.deep.equal(['render 1']);
  });

  it('still works after a render or an effect has thrown', async () => {
    const app = store({ n: 0, bad: false }), App = () => { effect(() => { if (app.bad) throw new Error('effect'); }, [app.bad]); return <button>{app.n}</button>; };
    const host = mount(<App />), button = host.querySelector('button');
    app.bad = true;
    expect(() => render(<App />, host)).to.throw('effect');
    app.bad = false;
    await frame();
    app.n = 1;
    on(button, 'click');
    expect(button.textContent).to.equal('1');
  });
});

describe('watch()', () => {
  it('fires (key, next, prev) once per changed write, in registration order', () => {
    const s = store({ a: 1 });
    const log = [];
    watch(s, (k, n, p) => log.push(['first', k, n, p]));
    watch(s, (k, n, p) => log.push(['second', k, n, p]));
    s.a = 2;
    s.a = 2; // unchanged: ignored
    s.b = 'x';
    expect(log).to.deep.equal([
      ['first', 'a', 2, 1], ['second', 'a', 2, 1],
      ['first', 'b', 'x', undefined], ['second', 'b', 'x', undefined],
    ]);
  });

  it('runs synchronously, after the store already holds the new value', () => {
    const s = store({ a: 1 });
    let seen;
    watch(s, () => { seen = s.a; });
    s.a = 5;
    expect(seen).to.equal(5);
  });

  it('may write back to the store, and re-entrancy ends when a write is unchanged', () => {
    const s = store({ n: 0 });
    const log = [];
    watch(s, (k, next) => { log.push(next); if (next > 10) s.n = 10; });
    s.n = 50;
    expect(s.n).to.equal(10);
    expect(log).to.deep.equal([50, 10]);
  });

  it('dev: throws when called during a render, which would add a listener every time', function () {
    if (!(typeof __DEV__ === 'undefined' || __DEV__)) this.skip();
    const s = store({ a: 1 });
    const C = () => { watch(s, () => {}); return <p />; };
    const host = document.createElement('div');
    expect(() => render(<C />, host)).to.throw(/during a render/);
    render(null, host);   // the failed render is still the current one until removed
  });

  it('may be called from a state initializer, which runs once, and still throws in the body after it', () => {
    let hits = 0, made;
    const C = (props) => {
      state(() => { made = store({ a: 1 }); watch(made, () => hits++); return {}; });
      return <p />;
    };
    const host = document.createElement('div');
    render(<C />, host);
    render(<C />, host);
    made.a = 2;
    expect(hits).to.equal(1);
    render(null, host);
    if (!(typeof __DEV__ === 'undefined' || __DEV__)) return;
    const D = (props) => { state(() => ({})); watch(store({}), () => {}); return <p />; };
    expect(() => render(<D />, host)).to.throw(/during a render/);
    render(null, host);
  });

  it('may be called from effect', () => {
    const s = store({ a: 1 });
    let hits = 0;
    const C = (props) => { effect(() => { watch(s, () => hits++); }); return <p />; };
    const host = document.createElement('div');
    render(<C />, host);
    s.a = 2;
    expect(hits).to.equal(1);
    render(null, host);
  });

  it('is per store', () => {
    const a = store({ x: 0 }), b = store({ x: 0 });
    let hits = 0;
    watch(a, () => hits++);
    b.x = 1;
    expect(hits).to.equal(0);
  });
});

describe('dev: deep freeze on assignment', () => {

  devOnly('freezes assigned arrays so in-place mutation throws a TypeError', () => {
    const s = store({});
    s.items = [1];
    expect(() => s.items.push(2)).to.throw(TypeError);
  });

  devOnly('freezes nested plain objects and arrays', () => {
    const s = store({});
    s.user = { name: 'a', tags: ['x'] };
    expect(() => { 'use strict'; s.user.name = 'b'; }).to.throw(TypeError);
    expect(() => s.user.tags.push('y')).to.throw(TypeError);
  });

  // No 'use strict' here on purpose: this is how app code is written. The build has to make it strict (see build.js),
  // or the browser ignores the write instead of throwing.
  devOnly('a plain assignment to a stored object throws too', () => {
    const s = store({});
    s.items = [{ done: false }];
    expect(() => { s.items[0].done = true; }).to.throw(TypeError);
  });

  it('allows replacing values', () => {
    const s = store({ items: [1] });
    s.items = [...s.items, 2];
    expect(s.items).to.deep.equal([1, 2]);
  });

  it('never freezes non-plain objects (DOM nodes, Date, Map, class instances)', () => {
    class Thing { constructor() { this.v = 1; } }
    const s = store({});
    const el = document.createElement('i');
    s.el = el; s.when = new Date(0); s.map = new Map(); s.thing = new Thing();
    el.id = 'ok'; s.when.setFullYear(2000); s.map.set('k', 1); s.thing.v = 2;
    expect(el.id).to.equal('ok');
    expect(s.thing.v).to.equal(2);
  });

  it('copes with cycles, primitives and already-frozen values', () => {
    const s = store({});
    const a = {}; a.self = a;
    s.a = a; s.n = 1; s.str = 'x'; s.nil = null; s.f = Object.freeze({ k: 1 });
    expect(s.a.self).to.equal(a);
  });

  devOnly('freezes the initial values, but not the initial object: fields can be assigned', () => {
    const s = store({ items: [], user: { name: 'a' }, n: 0 });
    expect(() => s.items.push(1)).to.throw(TypeError);
    expect(() => { s.user.name = 'b'; }).to.throw(TypeError);
    s.n = 1; s.items = [1]; s.added = 2;
    expect([s.n, s.items.length, s.added]).to.deep.equal([1, 1, 2]);
  });

  it('leaves a store given as an initial value alone: it can still be written', () => {
    const cart = store({ n: 0 });
    const C = () => { state({ cart }); return <p />; };
    mount(<C />);
    cart.n = 1;
    expect(cart.n).to.equal(1);
  });

  devOnly('freezes the initial values of state, given as an object or a function', () => {
    let a, b;
    const C = () => { a = state({ list: [] }); b = state(() => ({ list: [] }), 'b'); return <p />; };
    mount(<C />);
    expect(() => a.list.push(1)).to.throw(TypeError);
    expect(() => b.list.push(1)).to.throw(TypeError);
  });

  it('does not run a getter to freeze what is there: what it needs may come later', () => {
    let ran = 0;
    const make = () => ({ user: null, get name() { ran++; return this.user.name; } });
    const s = store({ form: make() }), t = store(make());
    s.other = make();
    expect(ran).to.equal(0);
    t.user = { name: 'a' };
    expect(t.name).to.equal('a');
  });

  devOnly('throws when a value computed by a getter is assigned, and tells nobody of a change', () => {
    const s = store({ n: 1, get twice() { return this.n * 2; }, get half() { return this.n / 2; }, set half(v) { this.n = v * 2; } }), seen = [];
    let local;
    watch(s, k => seen.push(k));
    expect(() => { s.twice = 4; }).to.throw(/"twice" of a store or state is computed by a getter/);
    expect(seen).to.deep.equal([]);
    s.half = 2;
    expect(s.twice).to.equal(8);
    const C = () => { local = state({ get one() { return 1; } }); return <p />; };
    mount(<C />);
    expect(() => { local.one = 1; }).to.throw(/"one" of a store/);
  });

  devOnly('also applies to state', () => {
    let local;
    const C = (p) => { local = state({}); return <p />; };
    mount(<C />);
    local.list = [1];
    expect(() => local.list.push(2)).to.throw(TypeError);
  });
});

describe('ref()', () => {
  it('is one persistent object across renders and never renders', async () => {
    const seen = [];
    let calls = 0;
    const C = () => { calls++; const r = ref(() => ({ n: 0 })); seen.push(r); r.n++; return <p>{r.n}</p>; };
    const host = mount(<C />);
    render(<C />, host);
    expect(seen[0]).to.equal(seen[1]);
    expect(host.textContent).to.equal('2');
    seen[0].anything = 'x';
    await frame();
    expect(calls).to.equal(2); // writing a ref never renders
  });

  it('is separate for separate instances, and a key gives a component a second slot', () => {
    const seen = [];
    const C = () => { seen.push(ref(() => ({})), ref(() => ({}), 'other')); return <p />; };
    mount(<div><C /><C /></div>);
    expect(seen[0]).to.not.equal(seen[2]);
    expect(seen[0]).to.not.equal(seen[1]);
  });

  it('takes an object directly as well as a function that makes one', () => {
    let a, b;
    const C = () => { a = ref({ x: 1 }); b = ref(() => ({ y: 2 }), 'k'); return <p />; };
    mount(<C />);
    expect(a.x).to.equal(1);
    expect(b.y).to.equal(2);
  });
});

describe('hooks outside a render, and ref misuse (dev)', () => {
  devOnly('state, effect and ref say they were called outside a component render', () => {
    expect(() => state({})).to.throw(/state: called outside a component render/);
    expect(() => effect(() => {})).to.throw(/effect: called outside a component render/);
    expect(() => ref(() => ({}))).to.throw(/ref: called outside a component render/);
  });

  devOnly('a second unkeyed ref in one render throws; keyed ones and a later render are fine', () => {
    const Bad = () => { ref(() => ({})); ref(() => ({})); return <p />; };
    const Good = () => { ref(() => ({})); ref(() => ({}), 'a'); ref(() => ({}), 'b'); return <p />; };
    expect(() => mount(<Bad />)).to.throw(/second unkeyed ref/);
    const host = mount(<Good />);
    expect(() => render(<Good />, host)).to.not.throw();
  });

  devOnly('a ref whose init is not an object throws, instead of quietly forgetting it every render', () => {
    expect(() => mount((() => { const C = () => { ref(() => 0); return <p />; }; return <C />; })())).to.throw(/must be, or make, an object/);
    expect(() => mount((() => { const C = () => { ref(() => null, 'x'); return <p />; }; return <C />; })())).to.throw(/must be, or make, an object/);
  });

  it('hooks still work in the outer component after a render() nested inside it', () => {
    const inner = document.createElement('div');
    let s;
    const Inner = () => <i />;
    const Outer = () => { render(<Inner />, inner); s = state({ n: 1 }); return <p>{s.n}</p>; };
    expect(() => mount(<Outer />)).to.not.throw();
    expect(s.n).to.equal(1);
  });
});

describe('state()', () => {
  it('persists across renders and ignores later init values', async () => {
    const C = (props) => {
      const s = state({ n: props.start });
      return <button onclick={() => s.n++}>{s.n}</button>;
    };
    const host = mount(<C start={5} />);
    expect(host.textContent).to.equal('5');
    host.querySelector('button').click();
    await frame();
    expect(host.textContent).to.equal('6');
    render(<C start={99} />, host);
    expect(host.textContent).to.equal('6');
  });

  it('accepts a lazy initializer that runs once', () => {
    let inits = 0;
    const C = (p) => { const s = state(() => (inits++, { n: 1 })); return <p>{s.n}</p>; };
    const host = mount(<C />);
    render(<C />, host);
    render(<C />, host);
    expect(inits).to.equal(1);
  });

  it('a write from an event handler renders once', async () => {
    let calls = 0;
    const C = (p) => { calls++; const s = state({ a: 0, b: 0 }); return <button onclick={() => { s.a++; s.b++; }}>{s.a + s.b}</button>; };
    const host = mount(<C />);
    host.querySelector('button').click();
    await frame();
    expect(calls).to.equal(2);
    expect(host.textContent).to.equal('2');
  });

  it('a write during the owner\'s own render does not schedule another render', async () => {
    let calls = 0;
    const C = ({ id }) => {
      calls++;
      const s = state({ id: null, text: '' });
      if (s.id !== id) { s.id = id; s.text = 't' + id; }
      return <p>{s.text}</p>;
    };
    const host = mount(<C id={1} />);
    await frame();
    expect(calls).to.equal(1);
    expect(host.textContent).to.equal('t1');
    render(<C id={2} />, host);
    await frame();
    expect(calls).to.equal(2);
    expect(host.textContent).to.equal('t2');
  });

  it('keeps separate state per instance', async () => {
    const C = ({ label }) => {
      const s = state({ n: 0 });
      return <button class={label} onclick={() => s.n++}>{s.n}</button>;
    };
    const host = mount(<div><C label="a" /><C label="b" /></div>);
    host.querySelector('.a').click();
    await frame();
    expect(host.querySelector('.a').textContent).to.equal('1');
    expect(host.querySelector('.b').textContent).to.equal('0');
  });

  it('state follows keys when a keyed list is reordered', async () => {
    const Item = ({ id }) => {
      const s = state({ n: 0 });
      return <button class={id} onclick={() => s.n++}>{id}{s.n}</button>;
    };
    const list = ids => <div>{ids.map(id => <Item key={id} id={id} />)}</div>;
    const host = mount(list(['a', 'b']));
    host.querySelector('.a').click();
    await frame();
    render(list(['b', 'a']), host);
    expect(host.firstChild.firstChild.className).to.equal('b');
    expect(host.querySelector('.a').textContent).to.equal('a1');
    expect(host.querySelector('.b').textContent).to.equal('b0');
  });

  it('keyed slots are independent of each other and of the default slot', async () => {
    const K1 = Symbol('k1');
    let main, one, two;
    const C = (p) => {
      main = state({ v: 'm' });
      one = state({ v: 'one' }, K1);
      two = state({ v: 'two' }, 'k2');
      return <p>{main.v}{one.v}{two.v}</p>;
    };
    const host = mount(<C />);
    one.v = 'ONE';
    await frame();
    expect(host.textContent).to.equal('mONEtwo');
    render(<C />, host); // slots persist across renders
    expect(host.textContent).to.equal('mONEtwo');
  });

  it('a conditional call is fine: slots are found by key, not by order', () => {
    let s;
    const C = ({ on }) => { if (on) { s = state({ n: 1 }); s.n++; } return <p>{on ? s.n : '-'}</p>; };
    const host = mount(<C on={true} />);
    expect(host.textContent).to.equal('2');
    render(<C on={false} />, host);
    expect(host.textContent).to.equal('-');
    render(<C on={true} />, host);
    expect(host.textContent).to.equal('3'); // state survived, incremented again
  });

  devOnly('dev: claiming the default slot twice in one render throws', () => {
    const C = (p) => { state({}); state({}); return <p />; };
    expect(() => mount(<C />)).to.throw(/state:/);
  });

  devOnly('dev: claiming the same key twice in one render throws; different keys are fine', () => {
    const Bad = (p) => { state({}, 'k'); state({}, 'k'); return <p />; };
    const Good = (p) => { state({}, 'a'); state({}, 'b'); return <p />; };
    expect(() => mount(<Bad />)).to.throw(/state:/);
    expect(() => mount(<Good />)).to.not.throw();
  });

  it('writes to the state of an unmounted instance are silent no-ops', async () => {
    let calls = 0, s;
    const C = (p) => { calls++; s = state({ n: 0 }); return <p>{s.n}</p>; };
    const host = mount(<C />);
    render(null, host);
    expect(() => { s.n = 5; }).to.not.throw();
    await frame();
    expect(calls).to.equal(1);
  });
});

describe('props (live object)', () => {
  it('is one object per instance, updated in place', () => {
    const seen = [];
    const C = (props) => { seen.push(props); return <p>{props.label}</p>; };
    const host = mount(<C label="a" />);
    render(<C label="b" />, host);
    expect(seen[0]).to.equal(seen[1]);
    expect(seen[1].label).to.equal('b');
    expect(host.textContent).to.equal('b');
  });

  it('deletes props that disappeared', () => {
    let props;
    const C = (p) => { props = p; return <p />; };
    const host = mount(<C label="a" extra="x" />);
    render(<C label="b" />, host);
    expect('extra' in props).to.equal(false);
  });

  it('includes children and updates them', () => {
    const C = ({ children }) => <div>{children}</div>;
    const host = mount(<C><i>1</i></C>);
    render(<C><i>2</i><b>3</b></C>, host);
    expect(host.textContent).to.equal('23');
  });

  it('a long-lived callback reading props.x sees the latest value', () => {
    const got = [];
    const C = (props) => {
      effect(() => {
        const fn = () => got.push(props.label);
        window.addEventListener('ping', fn);
        return () => window.removeEventListener('ping', fn);
      });
      return <p />;
    };
    const host = mount(<C label="a" />);
    render(<C label="b" />, host);
    window.dispatchEvent(new Event('ping'));
    expect(got).to.deep.equal(['b']);
  });

  it('documented rule: a destructured name in a long-lived callback is a stale snapshot', () => {
    const got = [];
    const C = ({ label }) => {
      effect(() => {
        const fn = () => got.push(label);
        window.addEventListener('ping', fn);
        return () => window.removeEventListener('ping', fn);
      });
      return <p />;
    };
    const host = mount(<C label="a" />);
    render(<C label="b" />, host);
    window.dispatchEvent(new Event('ping'));
    expect(got).to.deep.equal(['a']);
  });
});

describe('effect()', () => {
  it('runs once, after the first commit, with the DOM attached', () => {
    const log = [];
    const C = (p) => {
      effect(() => { log.push(!!document.getElementById('m1')); });
      return <p id="m1" />;
    };
    const host = mount(<C />);
    render(<C />, host);
    render(<C />, host);
    expect(log).to.deep.equal([true]);
  });

  it('runs cleanups on unmount, in registration order', () => {
    const log = [];
    const C = (p) => {
      effect(() => () => log.push(1));
      effect(() => () => log.push(2));
      return <p />;
    };
    const host = mount(<C />);
    expect(log).to.deep.equal([]);
    render(null, host);
    expect(log).to.deep.equal([1, 2]);
  });

  it('ignores a non-function return value', () => {
    const C = (p) => { effect(() => 42); return <p />; };
    const host = mount(<C />);
    expect(() => render(null, host)).to.not.throw();
  });

  it('unmounting an ancestor runs descendant cleanups, including when the type changes', () => {
    const log = [];
    const Child = (p) => { effect(() => () => log.push('child')); return <i />; };
    const Parent = () => <div><Child /></div>;
    const host = mount(<Parent />);
    render(<section />, host);
    expect(log).to.deep.equal(['child']);
  });

  it('removing a keyed item runs its cleanup', () => {
    const log = [];
    const Item = ({ id }) => { effect(() => () => log.push(id)); return <i />; };
    const list = ids => <div>{ids.map(id => <Item key={id} id={id} />)}</div>;
    const host = mount(list(['a', 'b']));
    render(list(['a']), host);
    expect(log).to.deep.equal(['b']);
  });

  it('repeated unconditional calls on later renders are ignored, not an error', () => {
    let runs = 0;
    const C = (p) => { effect(() => { runs++; }); return <p />; };
    const host = mount(<C />);
    expect(() => { render(<C />, host); render(<C />, host); }).to.not.throw();
    expect(runs).to.equal(1);
  });

  devOnly('dev: registering more mounts than the first render did throws', () => {
    const C = ({ late }) => { effect(() => {}); if (late) effect(() => {}); return <p />; };
    const host = mount(<C late={false} />);
    expect(() => render(<C late={true} />, host)).to.throw(/effect:/);
  });

  it('components first mounted by a state-triggered render still run their mounts', async () => {
    const s = store({ show: false });
    let ran = 0;
    const Child = (p) => { effect(() => { ran++; }); return <i />; };
    const App = () => <div>{s.show && <Child />}</div>;
    mount(<App />);
    expect(ran).to.equal(0);
    s.show = true;
    await frame();
    expect(ran).to.equal(1);
  });

  it('a throwing mount does not stop the others; the first error is rethrown', () => {
    const ran = [];
    const C = (p) => {
      effect(() => { ran.push(1); throw new Error('boom'); });
      effect(() => { ran.push(2); });
      return <p />;
    };
    expect(() => mount(<C />)).to.throw('boom');
    expect(ran).to.deep.equal([1, 2]);
  });

  it('a throwing mount in a state-triggered render does not drop the rest either', async () => {
    const s = store({ show: false });
    const ran = [];
    const Child = (p) => {
      effect(() => { ran.push(1); throw new Error('boom'); });
      effect(() => { ran.push(2); });
      return <i />;
    };
    const App = () => <div>{s.show && <Child />}</div>;
    mount(<App />);
    const cap = captureErrors();
    s.show = true;
    await frame();
    cap.restore();
    expect(ran).to.deep.equal([1, 2]);
    expect(cap.errs.length).to.equal(1);
  });

  it('a throwing component does not stop its siblings mounting, and its own mounts do not run', () => {
    const ran = [];
    const Ok = (p) => { effect(() => { ran.push('sibling'); }); return <i />; };
    const Bad = (p) => { effect(() => { ran.push('bad'); }); throw new Error('render failed'); };
    expect(() => mount(<div><Ok /><Bad /></div>)).to.throw('render failed');
    expect(ran).to.deep.equal(['sibling']);
    const Good = (p) => { effect(() => { ran.push('good'); }); return <p />; };
    mount(<Good />);
    expect(ran).to.deep.equal(['sibling', 'good']);
  });
});

describe('dev: render-loop check', () => {
  devOnly('throws after 25 consecutive render-triggered re-renders, naming the key', async function () {
    this.timeout(8000);
    const g = store({ n: 0 });
    const C = () => { g.n = g.n + 1; return <p>{g.n}</p>; };
    const cap = captureErrors();
    mount(<C />);
    for (let i = 0; i < 60 && !cap.errs.length; i++) await frame();
    cap.restore();
    expect(cap.errs.length).to.be.greaterThan(0);
    expect(cap.errs[0].message).to.match(/render loop/);
    expect(cap.errs[0].message).to.match(/"n"/);
  });

  devOnly('recovers: later writes still render after a loop error', async function () {
    this.timeout(8000);
    const g = store({ n: 0 });
    const C = () => { g.n = g.n + 1; return <p>{g.n}</p>; };
    const cap = captureErrors();
    const host = mount(<C />);
    for (let i = 0; i < 60 && !cap.errs.length; i++) await frame();
    cap.restore();
    render(null, host);
    const s = store({ v: 'a' });
    let calls = 0;
    const D = () => { calls++; return <p>{s.v}</p>; };
    const host3 = mount(<D />);
    s.v = 'b';
    await frame();
    expect(host3.textContent).to.equal('b');
    expect(calls).to.equal(2);
  });

  it('a render-time write that converges is not an error', async () => {
    const g = store({ n: 0 });
    const C = () => { if (g.n < 3) g.n = g.n + 1; return <p>{g.n}</p>; };
    const cap = captureErrors();
    const host = mount(<C />);
    for (let i = 0; i < 6; i++) await frame();
    cap.restore();
    expect(cap.errs.length).to.equal(0);
    expect(host.textContent).to.equal('3');
  });

  devOnly('a component writing its own state during render never counts as a loop', async () => {
    const C = (p) => { const s = state({ n: 0 }); s.n = s.n + 1; return <p>{s.n}</p>; };
    const cap = captureErrors();
    mount(<C />);
    for (let i = 0; i < 4; i++) await frame();
    cap.restore();
    expect(cap.errs.length).to.equal(0);
  });
});

describe('effect(): deps and position', () => {
  it('a deps list that gets shorter counts as changed', () => {
    const log = [];
    const C = ({ list }) => { effect(() => { log.push(list.length); }, list); return <i />; };
    const host = mount(<C list={[1, 2]} />);
    render(<C list={[1]} />, host);
    expect(log).to.deep.equal([2, 1]);
  });

  it('a cleanup that throws on unmount does not stop the next one; the first error is rethrown', () => {
    const log = [];
    const C = (p) => { effect(() => () => { throw new Error('first'); }); effect(() => () => log.push('second')); return <i />; };
    const host = mount(<C />);
    expect(() => render(null, host)).to.throw('first');
    expect(log).to.deep.equal(['second']);
  });

  it('a function that returns a promise is not mistaken for a cleanup', () => {
    const C = (p) => { effect(async () => {}); return <i />; };
    const host = mount(<C />);
    expect(() => render(null, host)).to.not.throw();
  });

  it('called outside a render (from a handler) it does not stop the component\'s state from rendering', async () => {
    let s;
    const C = (p) => { s = state({ n: 0 }); return <p id="after-late">{s.n}</p>; };
    const host = mount(<C />);
    try { effect(() => {}); } catch (e) { /* dev: throws, by design */ }
    s.n = 5;
    await frame();
    expect(host.querySelector('#after-late').textContent).to.equal('5');
  });

  it('an effect queued by a component that then throws runs on its next good render', () => {
    const log = [];
    const C = ({ bad }) => { effect(() => { log.push('ran'); }); if (bad) throw new Error('boom'); return <i />; };
    const host = document.createElement('div');
    expect(() => render(<C bad />, host)).to.throw('boom');
    expect(log).to.deep.equal([]);
    render(<C />, host);
    expect(log).to.deep.equal(['ran']);
  });

  devOnly('dev: a render that skips an effect the first render called throws, since the ones after it would take its place', () => {
    const C = ({ x }) => {
      if (x) effect(() => {}, [1]);
      effect(() => {}, [2]);
      return <i />;
    };
    const host = mount(<C x />);
    expect(() => render(<C x={false} />, host)).to.throw(/effect:/);
  });

  it('a skipped effect does not run its neighbour: effects keep their own cleanups while the order holds', () => {
    const log = [];
    const C = ({ a, b }) => {
      effect(() => { log.push('A' + a); return () => log.push('undoA' + a); }, [a]);
      effect(() => { log.push('B' + b); return () => log.push('undoB' + b); }, [b]);
      return <i />;
    };
    const host = mount(<C a={1} b={1} />);
    render(<C a={1} b={2} />, host);
    render(null, host);
    expect(log).to.deep.equal(['A1', 'B1', 'undoB1', 'B2', 'undoA1', 'undoB2']);
  });

  it('a cleanup that throws before a rerun does not stop the rerun; the error is still rethrown', () => {
    const log = [];
    const C = ({ v }) => {
      effect(() => { log.push('run ' + v); return () => { log.push('cleanup ' + v); throw new Error('cleanup boom'); }; }, [v]);
      return <i />;
    };
    const host = mount(<C v={1} />);
    expect(() => render(<C v={2} />, host)).to.throw('cleanup boom');
    expect(log).to.deep.equal(['run 1', 'cleanup 1', 'run 2']);
    expect(() => render(null, host)).to.throw('cleanup boom');
    expect(log).to.deep.equal(['run 1', 'cleanup 1', 'run 2', 'cleanup 2']);
  });
});

describe('dev checks that catch silent mistakes', () => {
  devOnly('a component that returns an array, true, a function or a plain object throws and names what it returned', () => {
    const arr = () => [<a />, <b />], yes = () => true, fn = () => () => {}, obj = () => ({ x: 1 });
    expect(() => mount(<div><Arr /></div>)).to.throw(/Arr returned an array/);
    function Arr() { return arr(); }
    function Yes() { return yes(); }
    function Fn() { return fn(); }
    function Obj() { return obj(); }
    expect(() => mount(<div><Yes /></div>)).to.throw(/Yes returned true/);
    expect(() => mount(<div><Fn /></div>)).to.throw(/Fn returned a function/);
    expect(() => mount(<div><Obj /></div>)).to.throw(/Obj returned an object that h\(\) did not build/);
  });

  it('what a component may return: an element, a string, a number (0 too), null, undefined or false', () => {
    const Zero = () => 0, Str = () => 'text', Nope = () => null, Undef = () => undefined, No = () => false, El = () => <b>x</b>;
    const host = mount(<p><Zero /><Str /><Nope /><Undef /><No /><El /></p>);
    expect(host.innerHTML).to.equal('<p>0text<b>x</b></p>');
  });

  devOnly('an object, a Date or a function as a child of an element throws; a function child of a component is allowed', () => {
    expect(() => <p>{{ x: 1 }}</p>).to.throw(/Object was passed as a child of <p>/);
    expect(() => <p>{new Date(0)}</p>).to.throw(/Date was passed as a child of <p>/);
    expect(() => <p>{() => {}}</p>).to.throw(/function was passed as a child of <p>/);
    const List = ({ children }) => <ul>{children[0](2)}</ul>;
    const host = mount(<List>{n => <li>{n}</li>}</List>);
    expect(host.innerHTML).to.equal('<ul><li>2</li></ul>');
  });

  devOnly('a style value the browser ignores throws and says why: a missing unit, a bad value, an unknown name', () => {
    expect(() => mount(<div style={{ top: 40 }} />)).to.throw(/ignored top: 40 \(numbers need units: write "40px"\)/);
    expect(() => mount(<div style={{ color: 'notacolor' }} />)).to.throw(/ignored color: "notacolor"/);
    expect(() => mount(<div style={{ backgroundcolour: 'red' }} />)).to.throw(/does not know the property backgroundcolour/);
  });

  it('style values the browser accepts do not throw: units, unitless properties, 0, custom properties, null to remove', () => {
    const host = mount(<div id="okstyle" style={{ top: '40px', opacity: 0.5, zIndex: 3, margin: 0, '--x': 'y', width: null }} />);
    const st = host.querySelector('#okstyle').style;
    expect([st.top, st.opacity, st.zIndex, st.margin].join(' ')).to.equal('40px 0.5 3 0px');
    render(<div id="okstyle" style={{ top: '10px', opacity: 1 }} />, host);
    expect(host.querySelector('#okstyle').style.opacity).to.equal('1');
  });

  devOnly('an effect swapped for a different one at the same position throws, even when the count is unchanged', () => {
    const C = ({ flip }) => {
      const a = () => { document.title = 'a'; }, b = () => { document.title = 'b'; };
      effect(flip ? b : a);
      effect(flip ? a : b);
      return <i />;
    };
    const host = mount(<C />);
    expect(() => render(<C flip />, host)).to.throw(/not the one the first render registered/);
  });

  it('an effect with the same code on every render, even as a new closure each time, is the same effect', () => {
    const log = [];
    const C = ({ n }) => { effect(() => { log.push('run ' + n); return () => log.push('undo ' + n); }, [n]); return <i />; };
    const host = mount(<C n={1} />);
    render(<C n={2} />, host);
    render(<C n={2} />, host);
    expect(log).to.deep.equal(['run 1', 'undo 1', 'run 2']);
  });
});

describe('effect: stale destructured props (dev warning)', () => {
  let warnings, prev;
  beforeEach(() => { warnings = []; prev = console.warn; console.warn = m => warnings.push(m); });
  afterEach(() => { console.warn = prev; });

  devOnly('warns once when a destructured prop used in a run-once effect changes', () => {
    const Room = ({ roomId, onMessage }) => {
      effect(() => { const t = setTimeout(() => onMessage(roomId)); return () => clearTimeout(t); });
      return <p />;
    };
    const host = mount(<Room roomId="a" onMessage={null} />);
    expect(warnings).to.deep.equal([]);
    render(<Room roomId="b" onMessage={null} />, host);
    expect(warnings.length).to.equal(1);
    expect(warnings[0]).to.contain('Room').and.to.contain('"roomId"').and.to.contain('props.roomId');
    render(<Room roomId="c" onMessage={null} />, host);
    expect(warnings.length).to.equal(1);
  });

  devOnly('says nothing while the prop is unchanged', () => {
    const C = ({ step }) => { effect(() => { sink.t = step; }); return <p />; };
    const host = mount(<C step={1} />);
    render(<C step={1} />, host);
    render(<C step={1} />, host);
    expect(warnings).to.deep.equal([]);
  });

  devOnly('says nothing when the name is in deps, since a change re-runs the effect', () => {
    const C = ({ id }) => { effect(() => { sink.t = id; }, [id]); return <p />; };
    const host = mount(<C id={1} />);
    render(<C id={2} />, host);
    render(<C id={3} />, host);
    expect(warnings).to.deep.equal([]);
  });

  devOnly('warns for a destructured name the deps leave out', () => {
    const C = ({ id, label }) => { effect(() => { sink.t = id + label; }, [id]); return <p />; };
    const host = mount(<C id={1} label="a" />);
    render(<C id={1} label="b" />, host);
    expect(warnings.length).to.equal(1);
    expect(warnings[0]).to.contain('"label"');
  });

  devOnly('says nothing for props.x, or a property that merely shares the name', () => {
    const C = (props) => { effect(() => { sink.t = props.step; }); return <p />; };
    const D = ({ step }) => { effect(() => { sink.t = sink.step; }); return <p />; };
    const host = mount(<div><C step={1} /><D step={1} /></div>);
    render(<div><C step={2} /><D step={2} /></div>, host);
    expect(warnings).to.deep.equal([]);
  });

  devOnly('follows renames and defaults, and ignores ...rest', () => {
    const C = ({ a: first, b = 2, ...rest }) => { effect(() => { sink.t = [first, b, rest]; }); return <p />; };
    const host = mount(<C a={1} b={1} c={1} />);
    render(<C a={9} b={9} c={9} />, host);
    expect(warnings.length).to.equal(2);
    expect(warnings[0]).to.contain('"first"').and.to.contain('props.a has changed');
    expect(warnings[1]).to.contain('"b"');
  });

  devOnly('when only fields are read, compares those fields, not the replaced object', () => {
    const Row = ({ task }) => { effect(() => { sink.t = task.id; }); return <p />; };
    const host = mount(<Row task={{ id: 1, secs: 9 }} />);
    render(<Row task={{ id: 1, secs: 8 }} />, host);
    render(<Row task={{ id: 1, secs: 7 }} />, host);
    expect(warnings).to.deep.equal([]);
    render(<Row task={{ id: 2, secs: 7 }} />, host);
    expect(warnings.length).to.equal(1);
    expect(warnings[0]).to.contain('"task.id"').and.to.contain('props.task.id has changed');
  });

  devOnly('a bare use of the object compares the whole object', () => {
    const Row = ({ task }) => { effect(() => { sink.t = [task.id, task]; }); return <p />; };
    const host = mount(<Row task={{ id: 1, secs: 9 }} />);
    render(<Row task={{ id: 1, secs: 8 }} />, host);
    expect(warnings.length).to.equal(1);
  });

  devOnly('ignores effects made by helpers, whose own names (target, event) mean nothing to the component', () => {
    const C = ({ target, event }) => { listen(window, 'ping', () => {}); return <p />; };
    const host = mount(<C target={1} event={1} />);
    render(<C target={2} event={2} />, host);
    expect(warnings).to.deep.equal([]);
  });

  devOnly('warns once per prop even when a deps change re-runs the effect in between', () => {
    const C = ({ id, label }) => { effect(() => { sink.t = id + label; }, [id]); return <p />; };
    const host = mount(<C id={1} label="a" />);
    render(<C id={1} label="b" />, host);
    render(<C id={2} label="b" />, host);
    render(<C id={2} label="c" />, host);
    expect(warnings.length).to.equal(1);
  });

  devOnly('stays off for minified components, whose short names would match unrelated variables', () => {
    // What a minifier makes of ({ roomId }) => { effect(() => { addEventListener('x', e => e); }); return null; }
    const C = new Function('t', 'return ({roomId:e})=>{t(()=>{addEventListener("x",e=>e)});return null}')(effect);
    const host = mount(h(C, { roomId: 1 }));
    render(h(C, { roomId: 2 }), host);
    expect(warnings).to.deep.equal([]);
  });

  devOnly('listen: warns once when its handler uses a destructured prop that has changed', () => {
    const Dialog = ({ onClose }) => { listen(window, 'ping', () => onClose()); return <p />; };
    const a = () => {}, b = () => {};
    const host = mount(<Dialog onClose={a} />);
    render(<Dialog onClose={a} />, host);
    expect(warnings).to.deep.equal([]);
    render(<Dialog onClose={b} />, host);
    render(<Dialog onClose={a} />, host);
    expect(warnings.length).to.equal(1);
    expect(warnings[0]).to.contain('Dialog: a listen handler uses "onClose" from the first render')
      .and.to.contain('Read props.onClose inside the handler.').and.not.to.contain('deps');
  });

  devOnly('listen: checks a handler declared in the body, and not one declared outside the component', () => {
    const outside = () => {};
    const C = ({ step }) => {
      const onPing = () => { sink.t = step; };
      listen(window, 'ping', onPing);
      listen(window, 'pong', outside);
      return <p />;
    };
    const host = mount(<C step={1} />);
    render(<C step={2} />, host);
    expect(warnings.length).to.equal(1);
    expect(warnings[0]).to.contain('"step"');
  });

  devOnly('listen: says nothing for props.x', () => {
    const C = (props) => { listen(window, 'ping', () => { sink.t = props.step; }); return <p />; };
    const host = mount(<C step={1} />);
    render(<C step={2} />, host);
    expect(warnings).to.deep.equal([]);
  });

  devOnly('listen: the handler it hands over does not leak to the next effect', () => {
    const C = ({ id }) => {
      listen(window, 'ping', () => { sink.t = id; });
      effect(() => {}, [1]);
      return <p />;
    };
    const host = mount(<C id={1} />);
    render(<C id={2} />, host);
    expect(warnings.length).to.equal(1);
    expect(warnings[0]).to.contain('a listen handler');
  });

  devOnly('function components with a destructured first parameter are read too', () => {
    function Timer({ ms }) { effect(() => { sink.t = ms; }); return <p />; }
    const host = mount(<Timer ms={1} />);
    render(<Timer ms={2} />, host);
    expect(warnings.length).to.equal(1);
  });
});

describe('effect: stale destructured state (dev warning)', () => {
  let warnings, prev;
  beforeEach(() => { warnings = []; prev = console.warn; console.warn = m => warnings.push(m); });
  afterEach(() => { console.warn = prev; });

  devOnly('warns once when an effect uses a name destructured from state that has since changed', async () => {
    const Counter = () => {
      const s = state({ count: 0 });
      const { count } = s;
      sink.s = s;
      effect(() => { sink.t = setInterval(() => sink.last = count, 1000); return () => clearInterval(sink.t); });
      return <p>{s.count}</p>;
    };
    mount(<Counter />);
    expect(warnings).to.deep.equal([]);
    sink.s.count = 1;
    await frame();
    expect(warnings.length).to.equal(1);
    expect(warnings[0]).to.contain('Counter: an effect uses "count", a copy of s.count').and.to.contain('Read s.count inside the effect');
    sink.s.count = 2;
    await frame();
    expect(warnings.length).to.equal(1);
  });

  devOnly('works for a destructure straight from state(), a keyed slot, and a rename', async () => {
    const C = () => {
      const { a, b: bee } = state({ a: 1, b: 1 }, 'ab');
      sink.s = null;
      sink.slot = state({}, 'other');
      effect(() => { sink.t = a + bee; });
      return <p />;
    };
    const A = () => {
      const { total } = state({ total: 0 }, 'tot');
      effect(() => { sink.t = total; });
      return <p />;
    };
    mount(<A />);
    expect(warnings).to.deep.equal([]);
    expect(() => mount(<C />)).not.to.throw();
  });

  devOnly('warns for a handler passed to listen', async () => {
    const Panel = () => {
      const s = state({ open: false });
      const { open } = s;
      sink.s = s;
      listen(window, 'ping', () => { sink.t = open; });
      return <p />;
    };
    mount(<Panel />);
    sink.s.open = true;
    await frame();
    expect(warnings.length).to.equal(1);
    expect(warnings[0]).to.contain('Panel: a listen handler uses "open"').and.to.contain('Read s.open inside the handler.');
  });

  devOnly('reports the field it read when the effect only reads fields of the copy', async () => {
    const C = () => {
      const s = state({ user: { id: 1, name: 'a' } });
      const { user } = s;
      sink.s = s;
      effect(() => { sink.t = user.id; });
      return <p />;
    };
    mount(<C />);
    sink.s.user = { id: 1, name: 'b' };
    await frame();
    expect(warnings).to.deep.equal([]);
    sink.s.user = { id: 2, name: 'b' };
    await frame();
    expect(warnings.length).to.equal(1);
    expect(warnings[0]).to.contain('"user.id"').and.to.contain('s.user.id');
  });

  devOnly('says nothing: reading the live object, deps that include the value, an unchanged value', async () => {
    const Live = () => { const s = state({ n: 0 }); sink.s = s; effect(() => { sink.t = setInterval(() => sink.last = s.n, 1000); return () => clearInterval(sink.t); }); return <p />; };
    const Dep = () => { const s = state({ n: 0 }); const { n } = s; sink.d = s; effect(() => { sink.last = n; }, [n]); return <p />; };
    const Still = () => { const s = state({ n: 0, m: 0 }); const { n } = s; sink.m = s; effect(() => { sink.last = n; }); return <p />; };
    mount(<Live />); sink.s.n = 1; await frame();
    mount(<Dep />); sink.d.n = 1; await frame();
    mount(<Still />); sink.m.m = 5; await frame();
    expect(warnings).to.deep.equal([]);
  });

  devOnly('says nothing when it cannot be sure the name is that copy', async () => {
    const run = async C => { mount(<C />); sink.s.n = 1; await frame(); };
    // the effect binds the name itself (a parameter, a declaration, a pattern, a catch)
    await run(() => { const s = state({ n: 0 }); const { n } = s; sink.s = s; effect(() => { [1].map(n => sink.t = n); }); return <p />; });
    await run(() => { const s = state({ n: 0 }); const { n } = s; sink.s = s; effect(() => { const n = 5; sink.t = n; }); return <p />; });
    await run(() => { const s = state({ n: 0 }); const { n } = s; sink.s = s; effect(() => { const { n } = sink; sink.t = n; }); return <p />; });
    // only a property, a string, a comment or an object key
    await run(() => { const s = state({ n: 0 }); const { n } = s; sink.s = s; effect(() => { sink.t = sink.n + 'n' + { n: 1 }.n; /* n */ }); return <p />; });
    // let, a Symbol key, a key from a variable
    await run(() => { const s = state({ n: 0 }); let { n } = s; sink.s = s; effect(() => { sink.t = n; }); return <p />; });
    const K = Symbol();
    await run(() => { const s = state({ n: 0 }, K); const { n } = s; sink.s = s; effect(() => { sink.t = n; }); return <p />; });
    expect(warnings).to.deep.equal([]);
  });
});

// The source reading behind that warning, on hand-written source: a bundler may rename a shadowing name (esbuild does),
// so these must hold for any toolchain.
describe('destructured state: reading the source text (dev)', () => {
  const comp = body => { const f = () => {}; f.toString = () => `() => { const s = state({ n: 0 }); const { n } = s; ${body} }`; return _stateNames(f).map(e => e.local); };
  devOnly('reads a use of the name, with the field when only fields are read', () => {
    expect(_reads('() => { go(n); }', 'n')).to.deep.equal([undefined]);
    expect(_reads('() => { go(n.id, n?.name); }', 'n')).to.deep.equal(['id', 'name']);
    expect(_reads('() => `${n}!`', 'n')).to.have.length(1);
    expect(_reads('() => ({ n })', 'n')).to.have.length(1);
    expect(_reads('() => ok ? n : 0', 'n')).to.have.length(1);
  });
  devOnly('does not read a mention that is not a use', () => {
    for (const src of ['() => go(sink.n)', '() => go("n", \'n\')', '() => { /* n */ go() }', '() => { // n\n go() }', '() => go({ n: 1 })', '() => go(`n ${m}`)', '() => go(nn, n_, $n, n2)'])
      expect(_reads(src, 'n'), src).to.equal(null);
  });
  devOnly('bails when the effect binds the name itself', () => {
    for (const src of ['() => items.map(n => n + 1)', '() => items.map((n) => n)', '() => items.map((a, n = 1) => n)', '() => items.map(async n => n)',
      '() => { const n = 1; go(n); }', '() => { let n; go(n); }', '() => { function n() {} go(n); }', '() => { function f(n) { return n; } go(f); }',
      '() => { const { n } = obj; go(n); }', '() => { const { a: n } = obj; go(n); }', '() => { const [n] = obj; go(n); }', '() => { for (const n of xs) go(n); }',
      '() => { try { x(); } catch (n) { go(n); } }', '() => { class A { m(n) { go(n); } } }', '() => { const o = { m(n) { go(n); } }; }', '() => { const o = { set x(n) { go(n); } }; }'])
      expect(_reads(src, 'n'), src).to.equal(null);
  });
  devOnly('a call that merely mentions the name is still a use, so is a condition', () => {
    expect(_reads('() => { if (n) go(); }', 'n')).to.have.length(1);
    expect(_reads('() => { while (n) { go(); } }', 'n')).to.have.length(1);
    expect(_reads('() => { switch (n) { case 1: go(); } }', 'n')).to.have.length(1);
    expect(_reads('() => { go(n) }', 'n')).to.have.length(1);
  });
  devOnly('finds a destructure from a handle, from state() itself, with the slot key', () => {
    expect(comp('use(n);')).to.deep.equal(['n']);
    const f = () => {}; f.toString = () => `() => { const { a, b: bee, c = 3 } = state({}, 'k'); }`;
    expect(_stateNames(f)).to.deep.equal([]);                              // none of them is used elsewhere
    const g = () => {}; g.toString = () => `() => { const { a, b: bee, c = 3 } = state({}, 'k'); use(a, bee, c); }`;
    expect(_stateNames(g).map(e => [e.local, e.prop, e.key, e.handle])).to.deep.equal([['a', 'a', 'k', undefined], ['bee', 'b', 'k', undefined], ['c', 'c', 'k', undefined]]);
  });
  devOnly('leaves alone what it cannot read with certainty', () => {
    expect(comp('let { n } = s; use(n);')).to.deep.equal([]);              // a second binding of the name
    for (const body of ['const f = n => n; use(n);', 'function g(n) {} use(n);', 'use(n); { const n = 1; }', 'for (const n of xs) {} use(n);', 'try {} catch (n) {} use(n);', 'const { n: m } = z; const { m: n2 } = z; use(n); const o = { f(n) {} };'])
      expect(comp(body), body).to.deep.equal([]);
    for (const decl of ["let { n } = s;", "var { n } = s;", "const { n } = state({ n: 1 }, K);", "const { n } = state({ n: 1 }, 'a' + 'b');", "const { n } = other;", "const { n } = state(init, `${x}`);"]) {
      const f = () => {}; f.toString = () => `() => { const s = state({ n: 0 }); ${decl} use(n); }`;
      expect(_stateNames(f).filter(e => e.key === undefined || !['n'].includes(e.local)), decl).to.deep.equal([]);
    }
  });
});

describe('dev: an element\'s props and style do not change once made', () => {
  devOnly('throws on a write through another name, which specialize.js cannot see', () => {
    const own = { top: '1px' }, el = h('i', { style: own });
    const style = el.props.style, props = el.props;
    expect(() => { style['--x'] = '1'; }).to.throw(TypeError);
    expect(() => { style.top = '2px'; }).to.throw(TypeError);
    expect(() => { props.style = 'color: red'; }).to.throw(TypeError);
    expect(() => h('i', { style: 'top: 0' })).to.not.throw();
  });
});
