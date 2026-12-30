const { expect } = window.chai; // karma-chai global: a mangled bundle must not rewrite chai itself
import { h, render, state, effect } from '../core.js';
import { mount, frame, devOnly } from './core.spec.js';

// Behaviours adopted from reading Preact 11's renderer (see PREACT11-IDEAS.md): handler table, per-key style diff, moveBefore,
// value/checked after children, list/form as attributes. (Lazy positional child matching was tried and removed: +102 B for a 10-15% gain.)

// Counts the DOM calls a render makes on `el`.
const spy = (el, names) => {
  const n = {}, orig = {};
  for (const k of names) { n[k] = 0; orig[k] = el[k]; if (orig[k]) el[k] = function (...a) { n[k]++; return orig[k].apply(this, a); }; }
  return n;
};

describe('event handlers', () => {
  it('swapping the handler on every render adds and removes no listeners, and the latest one runs', () => {
    const calls = [];
    const host = mount(<button onclick={() => calls.push(0)} />);
    const btn = host.firstChild, n = spy(btn, ['addEventListener', 'removeEventListener']);
    for (let i = 1; i <= 20; i++) render(<button onclick={() => calls.push(i)} />, host);
    btn.click();
    expect(calls).to.deep.equal([20]);
    expect(n.addEventListener + n.removeEventListener).to.equal(0);
  });

  it('a handler set to null stops being called, and a later handler works again', () => {
    const calls = [];
    const host = mount(<button onclick={() => calls.push('a')} />);
    render(<button onclick={null} />, host);
    host.firstChild.click();
    expect(calls).to.deep.equal([]);
    render(<button onclick={() => calls.push('b')} />, host);
    host.firstChild.click();
    expect(calls).to.deep.equal(['b']);
  });

  it('two events on one element keep separate handlers', () => {
    const calls = [];
    const host = mount(<button onclick={() => calls.push('click')} onmouseover={() => calls.push('over')} />);
    render(<button onclick={() => calls.push('click2')} onmouseover={() => calls.push('over2')} />, host);
    host.firstChild.dispatchEvent(new Event('mouseover'));
    host.firstChild.click();
    expect(calls).to.deep.equal(['over2', 'click2']);
  });
});

describe('style objects', () => {
  it('only keys whose value changed are written (a value changed from outside is left alone)', () => {
    const host = mount(<div style={{ color: 'red', width: '1px' }} />);
    const el = host.firstChild;
    el.style.color = 'blue';
    render(<div style={{ color: 'red', width: '2px' }} />, host);
    expect(el.style.color).to.equal('blue');
    expect(el.style.width).to.equal('2px');
  });

  it('removed keys are cleared', () => {
    const host = mount(<div style={{ color: 'red', width: '1px' }} />);
    render(<div style={{ width: '1px' }} />, host);
    expect(host.firstChild.style.color).to.equal('');
    expect(host.firstChild.style.width).to.equal('1px');
  });

  it('CSS custom properties work in a style object and can change and be removed', () => {
    const host = mount(<div style={{ '--x': '3px' }} />);
    expect(host.firstChild.style.getPropertyValue('--x')).to.equal('3px');
    render(<div style={{ '--x': '4px' }} />, host);
    expect(host.firstChild.style.getPropertyValue('--x')).to.equal('4px');
    render(<div style={{}} />, host);
    expect(host.firstChild.style.getPropertyValue('--x')).to.equal('');
  });

  it('moving between string, object and nothing still lands on the right style', () => {
    const host = mount(<div style="color: red" />);
    render(<div style={{ width: '2px' }} />, host);
    expect(host.firstChild.style.color).to.equal('');
    expect(host.firstChild.style.width).to.equal('2px');
    render(<div style="color: green" />, host);
    expect(host.firstChild.style.width).to.equal('');
    expect(host.firstChild.style.color).to.equal('green');
    render(<div />, host);
    expect(host.firstChild.getAttribute('style') || '').to.equal('');
  });
});

describe('matching children by position and key', () => {
  const li = keys => <ul>{keys.map(k => <li key={k}>{k}</li>)}</ul>;
  const nodes = host => [...host.querySelectorAll('li')];
  const text = host => nodes(host).map(n => n.textContent).join(',');

  it('appending keeps every existing node and adds the new ones in order', () => {
    const host = mount(li([1, 2, 3]));
    const [a, b, c] = nodes(host);
    render(li([1, 2, 3, 4, 5]), host);
    expect(text(host)).to.equal('1,2,3,4,5');
    expect(nodes(host).slice(0, 3)).to.deep.equal([a, b, c]);
  });

  it('removing from the end, the middle and the front keeps the survivors', () => {
    const host = mount(li([1, 2, 3, 4, 5]));
    const n = nodes(host);
    render(li([1, 2, 3, 4]), host);
    render(li([1, 2, 4]), host);
    render(li([2, 4]), host);
    expect(text(host)).to.equal('2,4');
    expect(nodes(host)).to.deep.equal([n[1], n[3]]);
  });

  it('inserting at the front and in the middle keeps existing nodes', () => {
    const host = mount(li([2, 3, 4]));
    const [b, c, d] = nodes(host);
    render(li([1, 2, 3, 4]), host);
    render(li([1, 2, 99, 3, 4]), host);
    expect(text(host)).to.equal('1,2,99,3,4');
    const now = nodes(host);
    expect([now[1], now[3], now[4]]).to.deep.equal([b, c, d]);
  });

  it('moving the first child to the end, and the last to the front, keeps every node', () => {
    const host = mount(li([1, 2, 3, 4]));
    const n = nodes(host);
    render(li([2, 3, 4, 1]), host);
    expect(nodes(host)).to.deep.equal([n[1], n[2], n[3], n[0]]);
    render(li([1, 2, 3, 4]), host);
    expect(nodes(host)).to.deep.equal(n);
  });

  it('swapping two children and reversing keep every node', () => {
    const host = mount(li([1, 2, 3, 4, 5]));
    const n = nodes(host);
    render(li([1, 4, 3, 2, 5]), host);
    expect(nodes(host)).to.deep.equal([n[0], n[3], n[2], n[1], n[4]]);
    render(li([5, 2, 3, 4, 1]), host);
    expect(nodes(host)).to.deep.equal([n[4], n[1], n[2], n[3], n[0]]);
  });

  it('a new child is inserted with exactly one DOM insertion', () => {
    const host = mount(<ul><li key={2}>2</li><li key={3}>3</li></ul>);
    const ul = host.firstChild, n = spy(ul, ['insertBefore', 'moveBefore', 'appendChild']);
    render(<ul><li key={1}>1</li><li key={2}>2</li><li key={3}>3</li></ul>, host);
    expect(n.insertBefore + n.moveBefore + n.appendChild).to.equal(1);
  });

  it('a key moving to a different position does not take over another child that already matched by position', () => {
    const host = mount(<ul><li key="a">a</li><li key="b">b</li><li key="c">c</li></ul>);
    const [a, b, c] = nodes(host);
    render(<ul><li key="b">b</li><li key="a">a</li><li key="c">c</li></ul>, host);
    expect(nodes(host)).to.deep.equal([b, a, c]);
  });

  devOnly('dev: duplicate keys throw and name the key, on mount and on update', () => {
    expect(() => mount(li([1, 1, 2]))).to.throw(/duplicate key "1"/);
    const host = mount(li([1, 2]));
    expect(() => render(li([2, 1, 1]), host)).to.throw(/duplicate key "1"/);
  });

  it('keyed and unkeyed children mixed through reorders, inserts and removals', () => {
    const view = parts => <div>{parts.map(p => (typeof p == 'number' ? <i key={p}>{p}</i> : <b>{p}</b>))}</div>;
    const host = mount(view([1, 'x', 2, 'y']));
    render(view(['x', 2, 1, 'y', 3]), host);
    expect(host.firstChild.textContent).to.equal('x21y3');
    render(view([3, 'x']), host);
    expect(host.firstChild.textContent).to.equal('3x');
  });

  it('a child that throws mid-list leaves the next render correct', () => {
    const Bad = () => { throw new Error('boom'); };
    const host = mount(li([1, 2, 3]));
    expect(() => render(<ul><li key={3}>3</li><Bad key={9} /><li key={1}>1</li></ul>, host)).to.throw('boom');
    render(li([1, 2, 3]), host);
    expect(text(host)).to.equal('1,2,3');
    render(li([3, 2, 1]), host);
    expect(text(host)).to.equal('3,2,1');
  });

  it('a long random walk of edits always matches the expected order', () => {
    let seed = 7;
    const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
    let keys = Array.from({ length: 40 }, (_, i) => i), next = 100;
    const host = mount(li(keys));
    for (let step = 0; step < 200; step++) {
      const op = rnd();
      if (op < 0.25) keys = keys.slice().sort(() => rnd() - 0.5);
      else if (op < 0.5 && keys.length > 3) keys = keys.filter(() => rnd() > 0.15);
      else if (op < 0.75) keys = keys.concat([next++, next++]);
      else { const k = keys.slice(); const i = (rnd() * k.length) | 0, j = (rnd() * k.length) | 0; [k[i], k[j]] = [k[j], k[i]]; keys = k; }
      render(li(keys), host);
      expect(text(host)).to.equal(keys.join(','));
    }
  });
});

describe('a conditional child holds its position', () => {
  let mounts;
  const Field = (props) => { effect(() => { mounts++; }); return <input />; };
  beforeEach(() => { mounts = 0; });

  for (const off of [false, null, undefined, true]) {
    it(`${off} -> element -> ${off} before a component keeps its node, typed value and focus`, () => {
      const view = on => <form>{on ? <p>Error</p> : off}<Field /></form>;
      const host = mount(view(false));
      const input = host.querySelector('input');
      input.value = 'typed';
      input.focus();
      for (const on of [true, false, true]) {
        render(view(on), host);
        expect(host.querySelector('input')).to.equal(input);
        expect(host.firstChild.textContent).to.equal(on ? 'Error' : '');
        expect(host.firstChild.lastChild).to.equal(input);
      }
      expect([input.value, document.activeElement === input, mounts]).to.deep.equal(['typed', true, 1]);
    });
  }

  it('several conditionals toggle independently without disturbing unkeyed siblings', () => {
    const view = (a, b) => <div>{a && <p>a</p>}<i />{b && <p>b</p>}<i /></div>;
    const host = mount(view(false, false));
    const kept = [...host.querySelectorAll('i')];
    for (const [a, b] of [[true, false], [true, true], [false, true], [false, false]]) {
      render(view(a, b), host);
      expect([...host.querySelectorAll('i')]).to.deep.equal(kept);
      expect(host.textContent).to.equal((a ? 'a' : '') + (b ? 'b' : ''));
      expect(host.firstChild.childNodes.length).to.equal(4);
    }
  });

  it('a placeholder deleted by a contenteditable edit can still be replaced', () => {
    const view = on => <div contenteditable>{on && <b>x</b>}</div>;
    const host = mount(view(false));
    host.firstChild.textContent = 'typed'; // what an edit does: every child node goes, the placeholder included
    expect(() => render(view(true), host)).to.not.throw();
    expect(host.firstChild.textContent).to.equal('xtyped');
  });
});

// Typing in a contenteditable, a browser extension or a library adds nodes that kyvo did not make.
describe('nodes that kyvo did not make', () => {
  const names = el => [...el.childNodes].map(n => n.data ?? (n.id || n.localName)).join(' ');
  const list = (ids, n = 0) => <div title={String(n)}>{ids.map(id => <i key={id} id={id} class={'c' + n} />)}</div>;
  const plain = n => <div title={String(n)}><i id="a" class={'c' + n} /><i id="b" /><i id="c" /></div>;
  const add = (el, at, name) => el.insertBefore(name.length > 1 ? document.createTextNode(name) : Object.assign(document.createElement('u'), { id: name }), el.childNodes[at] || null);

  it('stay where they are when a render moves nothing: before, between and after its own, keyed or not', () => {
    for (const view of [n => list(['a', 'b', 'c'], n), plain]) {
      const host = mount(view(0)), el = host.firstChild;
      add(el, 3, 'after'); add(el, 2, 'x'); add(el, 1, 'mid'); add(el, 0, 'front'); add(el, 0, 'y');
      const n = spy(el, ['insertBefore', 'moveBefore', 'appendChild', 'removeChild']), was = [...el.childNodes];
      for (let i = 1; i < 4; i++) render(view(i), host);
      expect([...el.childNodes]).to.deep.equal(was);
      expect(names(el)).to.equal('y front a mid b x c after');
      expect(n).to.deep.equal({ insertBefore: 0, moveBefore: 0, appendChild: 0, removeChild: 0 });
      expect(el.querySelector('#a').className).to.equal('c3');
    }
  });

  it('do not stop kyvo from putting its own back in order when other code has reordered them', () => {
    const perms = ([x, ...rest]) => x === undefined ? [[]] : perms(rest).flatMap(p => [...p, 0].map((_, i) => [...p.slice(0, i), x, ...p.slice(i)]));
    for (const order of perms(['a', 'b', 'c', 'd'])) for (const foreign of [[], [0], [2], [4], [0, 2, 5]]) {
      const host = mount(list(['a', 'b', 'c', 'd'])), el = host.firstChild;
      for (const id of order) el.appendChild(el.querySelector('#' + id));
      foreign.forEach((at, i) => add(el, at, 'other' + i));
      render(list(['a', 'b', 'c', 'd'], 1), host);
      expect(names(el).replace(/other\d ?/g, '').trim(), order + ' with ' + foreign).to.equal('a b c d');
      expect(el.childNodes.length).to.equal(4 + foreign.length);
    }
  });

  it('a child that is replaced takes the place of the old one', () => {
    const view = Tag => <div><i id="a" /><Tag id="b" /><i id="c" /></div>;
    const host = mount(view('i')), el = host.firstChild;
    add(el, 2, 'after b'); add(el, 1, 'before b'); add(el, 0, 'front');
    render(view('b'), host);
    expect(names(el)).to.equal('front a before b b after b c');
    expect(el.querySelector('#b').localName).to.equal('b');
  });

  it('children added, removed and moved among them end up in order, and the others are kept', () => {
    const host = mount(list(['a', 'b', 'c'])), el = host.firstChild, own = () => [...el.querySelectorAll('i')].map(n => n.id).join('');
    add(el, 1, 'one'); add(el, 3, 'two');
    for (const ids of ['abcd', 'abd', 'dba', 'xdbya', 'a', 'cba', 'abc']) {
      render(list([...ids]), host);
      expect(own()).to.equal(ids);
      expect(names(el)).to.include('one').and.include('two');
    }
  });

  it('a line break typed into a contenteditable is not moved by the next render, nor is what is typed after it', () => {
    for (const editable of ['true', 'plaintext-only']) for (const at of [0, 2, 11]) {
      const view = n => <div contenteditable={editable} style={{ whiteSpace: 'pre-wrap' }} title={String(n)}>{'hello world'}</div>;
      const host = mount(view(0)), el = host.firstChild;
      const press = (command, text) => { document.execCommand(command, false, text); const html = el.innerHTML; render(view(++n), host); expect(el.innerHTML, `${editable} ${at} ${command}`).to.equal(html); };
      let n = 0;
      el.focus();
      getSelection().collapse(el.firstChild, at);
      press('insertLineBreak');
      press('insertText', 'X');
      press('insertLineBreak');
      press('insertText', 'Y');
      expect(el.innerText.replace(/\n+$/, '')).to.equal('hello world'.slice(0, at) + '\nX\nY' + 'hello world'.slice(at));
    }
  });
});

describe('a changed key replaces what is there, with or without an element around it', () => {
  let log;
  const Item = (props) => {
    const s = state({ n: 0 });
    effect(() => { log.push('+' + props.id); const id = props.id; return () => log.push('-' + id); });
    return <button onclick={() => s.n++}>{props.id}:{s.n}</button>;
  };
  const Direct = ({ id }) => <Item key={id} id={id} />;
  beforeEach(() => { log = []; });

  const click = async host => { host.querySelector('button').click(); await frame(); };
  const check = async view => {
    const host = mount(view(1));
    await click(host);
    const first = host.querySelector('button');
    render(view(1), host);                       // same key: same instance
    expect(host.querySelector('button')).to.equal(first);
    expect(first.textContent).to.equal('1:1');
    render(view(2), host);                       // new key: cleanup, fresh state, new node
    expect(host.querySelector('button')).to.not.equal(first);
    expect(host.textContent).to.equal('2:0');
    expect(log).to.deep.equal(['+1', '-1', '+2']);
  };

  it('a keyed component returned by a component', () => check(id => <Direct id={id} />));
  it('through a chain of components', () => {
    const Outer = ({ id }) => <Direct id={id} />;
    return check(id => <Outer id={id} />);
  });
  it('a keyed component passed straight to render()', () => check(id => <Item key={id} id={id} />));

  it('a keyed element returned by a component, or passed to render()', () => {
    const P = ({ id }) => <p key={id} />;
    for (const view of [id => <P id={id} />, id => <p key={id} />]) {
      const host = mount(view(1));
      const first = host.firstChild;
      render(view(1), host);
      expect(host.firstChild).to.equal(first);
      render(view(2), host);
      expect(host.firstChild).to.not.equal(first);
      expect(host.childNodes.length).to.equal(1);
    }
  });

  it('the replacement goes where the old node was', () => {
    const view = id => <div><i /><Direct id={id} /><b /></div>;
    const host = mount(view(1));
    render(view(2), host);
    expect([...host.firstChild.childNodes].map(n => n.nodeName)).to.deep.equal(['I', 'BUTTON', 'B']);
  });

  it('no key, a missing key and a null key all keep the instance', () => {
    const P = props => <Item {...props.k} id="x" />;
    const host = mount(<P k={{}} />);
    const first = host.firstChild;
    for (const k of [{}, { key: null }, { key: undefined }, {}]) {
      render(<P k={k} />, host);
      expect(host.firstChild).to.equal(first);
    }
    expect(log).to.deep.equal(['+x']);
  });

  it('a NaN key does not replace on every render', () => {
    const host = mount(<Direct id={NaN} />);
    const first = host.firstChild;
    render(<Direct id={NaN} />, host);
    expect(host.firstChild).to.equal(first);
  });
});

describe('removing children', () => {
  const log = [];
  const Row = (props) => { effect(() => () => log.push('unmount ' + props.id)); if (props.boom) throw new Error('boom'); return <li>{props.id}</li>; };
  const view = (ids, boom) => <ul>{ids.map(id => <Row key={id} id={id} boom={id === boom} />)}</ul>;

  for (const [name, after] of [['the first', 'bcd'], ['a middle', 'abd'], ['several', 'bd'], ['all but a new one', 'z']]) {
    it(`removing ${name} row leaves the others in place and cleans up once`, () => {
      log.length = 0;
      const host = mount(view([...'abcd']));
      const before = new Map([...host.querySelectorAll('li')].map(li => [li.textContent, li]));
      render(view([...after]), host);
      expect([...host.querySelectorAll('li')].map(li => li.textContent).join('')).to.equal(after);
      for (const li of host.querySelectorAll('li')) if (before.has(li.textContent)) expect(li).to.equal(before.get(li.textContent));
      expect(log.sort()).to.deep.equal([...'abcd'].filter(id => !after.includes(id)).map(id => 'unmount ' + id));
    });
  }

  it('a throw after rows were removed does not remove them, or run their cleanup, again', () => {
    log.length = 0;
    const host = mount(view([...'abcd']));
    expect(() => render(view([...'bcd'], 'c'), host)).to.throw('boom');
    render(view([...'bcd']), host);
    expect([...host.querySelectorAll('li')].map(li => li.textContent).join('')).to.equal('bcd');
    expect(log).to.deep.equal(['unmount a']);
  });
});

describe('removing children without Element.moveBefore (Safari)', () => {
  let moveBefore;
  beforeEach(() => { moveBefore = Element.prototype.moveBefore; delete Element.prototype.moveBefore; });
  afterEach(() => { if (moveBefore) Element.prototype.moveBefore = moveBefore; });

  // Moving a node with insertBefore drops focus (and fires blur), so removing a row must not move the ones after it.
  it('removing an earlier row keeps focus in a later one, without a blur', () => {
    let blurs = 0;
    const view = ids => <ul>{ids.map(id => <li key={id}><input id={'f' + id} onblur={() => blurs++} /></li>)}</ul>;
    const host = mount(view([1, 2, 3, 4]));
    const input = host.querySelector('#f3');
    input.focus();
    render(view([2, 3, 4]), host);
    render(view([3, 4]), host);
    expect([document.activeElement === input, blurs]).to.deep.equal([true, 0]);
  });
});

describe('moving children', () => {
  it('a focused input in a moved row keeps focus (needs Element.moveBefore)', function () {
    if (!Element.prototype.moveBefore) return this.skip();
    const rows = order => <div>{order.map(k => <p key={k}><input id={'i' + k} /></p>)}</div>;
    const host = mount(rows([1, 2, 3]));
    host.querySelector('#i2').focus();
    render(rows([2, 3, 1]), host);
    expect(document.activeElement).to.equal(host.querySelector('#i2'));
  });
});

describe('value and checked are applied after the children', () => {
  it('a select shows its initial value', () => {
    const host = mount(<select value="b"><option value="a">a</option><option value="b">b</option></select>);
    expect(host.firstChild.value).to.equal('b');
  });

  it('a select follows a changed value, including a value whose option was just added', () => {
    const view = (v, opts) => <select value={v}>{opts.map(o => <option value={o}>{o}</option>)}</select>;
    const host = mount(view('a', ['a', 'b']));
    render(view('c', ['a', 'b', 'c']), host);
    expect(host.firstChild.value).to.equal('c');
  });

  it('a range input keeps a value above the default max when max is listed after value', () => {
    const host = mount(<input type="range" value="150" max="200" />);
    expect(host.firstChild.value).to.equal('150');
  });

  it('a checkbox follows checked, and an unrelated re-render does not undo a user toggle', () => {
    const host = mount(<input type="checkbox" checked={false} />);
    host.firstChild.checked = true;
    render(<input type="checkbox" checked={false} class="x" />, host);
    expect(host.firstChild.checked).to.equal(true);
    render(<input type="checkbox" checked={true} class="x" />, host);
    expect(host.firstChild.checked).to.equal(true);
  });
});

describe('attributes with read-only properties', () => {
  it('list on an input and form on a button are set as attributes and removed again', () => {
    const host = mount(<div><input list="dl" /><button form="f" /></div>);
    expect(host.querySelector('input').getAttribute('list')).to.equal('dl');
    expect(host.querySelector('button').getAttribute('form')).to.equal('f');
    render(<div><input /><button /></div>, host);
    expect(host.querySelector('input').hasAttribute('list')).to.equal(false);
    expect(host.querySelector('button').hasAttribute('form')).to.equal(false);
  });
});

describe('attributes whose value a property would misread', () => {
  const el = vnode => mount(vnode).firstChild;

  it('false turns off what is on by default, and taking the prop away brings the default back', () => {
    const host = mount(<div><textarea spellcheck={false} /><img draggable={false} /><p translate={false} /></div>);
    const [area, img, p] = host.firstChild.children;
    expect([area.spellcheck, img.draggable, p.translate]).to.deep.equal([false, false, false]);
    render(<div><textarea /><img draggable={null} /><p /></div>, host);
    expect([area.spellcheck, img.draggable, p.translate]).to.deep.equal([true, true, true]);
    expect([area, img, p].some(e => e.attributes.length)).to.equal(false);
  });

  it('as strings they mean what they do in HTML', () => {
    expect(el(<textarea spellcheck="false" />).spellcheck).to.equal(false);
    expect(el(<img draggable="false" />).draggable).to.equal(false);
    expect(el(<div draggable="true" />).draggable).to.equal(true);
    expect(el(<p translate="no" />).translate).to.equal(false);
  });

  it('they can change between string, boolean and nothing', () => {
    const host = mount(<img draggable="false" />), img = host.firstChild;
    for (const [value, is] of [[true, true], [false, false], ['true', true], [false, false], [null, true], ['false', false], [undefined, true]]) {
      render(<img draggable={value} />, host);
      expect(img.draggable, String(value)).to.equal(is);
    }
  });

  it('false still leaves no attribute on a true/false one, and clears one that is text', () => {
    const host = mount(<button disabled hidden title="t" />), button = host.firstChild;
    render(<button disabled={false} hidden={false} title={false} />, host);
    expect(button.outerHTML).to.equal('<button></button>');
  });

  it('width and height keep their unit, and still take a number', () => {
    const host = mount(<img width="100%" height={20} />), img = host.firstChild;
    expect([img.getAttribute('width'), img.getAttribute('height')]).to.deep.equal(['100%', '20']);
    render(<img height="50%" />, host);
    expect([img.hasAttribute('width'), img.getAttribute('height')]).to.deep.equal([false, '50%']);
  });
});

describe('a value the browser refuses', () => {
  const calls = [];
  const Row = () => { effect(() => { calls.push('run'); return () => calls.push('clean'); }); return <i />; };
  const view = (on, size) => <div>{on && <Row key="row" />}<input key="input" size={size} title={'size ' + size} /><b>{size}</b></div>;

  it('is thrown after the render, which finishes: other attributes, siblings and effects are not lost, nor is anything there twice', () => {
    calls.length = 0;
    const host = mount(view(false, 5)), input = host.querySelector('input');
    expect(() => render(view(true, 0), host)).to.throw(/size/);
    expect([host.querySelectorAll('i').length, input.title, host.querySelector('b').textContent]).to.deep.equal([1, 'size 0', '0']);
    expect(calls).to.deep.equal(['run']);
    render(view(true, 7), host);
    expect([host.querySelectorAll('i').length, input.size]).to.deep.equal([1, 7]);
    render(view(false, 7), host);
    expect(host.querySelectorAll('i').length).to.equal(0);
    expect(calls).to.deep.equal(['run', 'clean']);
  });

  it('on a new element, the element is there and the next render updates it', () => {
    const host = document.createElement('div');
    expect(() => render(<input size={0} />, host)).to.throw(/size/);
    render(<input size={3} />, host);
    expect([host.children.length, host.firstChild.size]).to.deep.equal([1, 3]);
  });
});

describe('foreignObject', () => {
  const HTML = 'http://www.w3.org/1999/xhtml', SVG = 'http://www.w3.org/2000/svg';
  it('holds HTML, also through a component, and an <svg> in that is SVG again', () => {
    const Card = () => <div><svg><path /></svg><input value="v" /></div>;
    const host = mount(<svg><foreignObject width="10"><Card /></foreignObject><g /></svg>);
    const ns = tag => host.querySelector(tag).namespaceURI;
    expect([ns('foreignObject'), ns('div'), ns('div svg'), ns('path'), ns('input'), ns('g')]).to.deep.equal([SVG, HTML, SVG, SVG, HTML, SVG]);
    expect(host.querySelector('input').value).to.equal('v');
    render(<svg><foreignObject width="20"><Card /><p /></foreignObject><g /></svg>, host);
    expect([ns('p'), host.querySelector('foreignObject').getAttribute('width')]).to.deep.equal([HTML, '20']);
  });
});
