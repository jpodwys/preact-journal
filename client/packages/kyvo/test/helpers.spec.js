const { expect } = window.chai; // karma-chai global: a mangled bundle must not rewrite chai itself
import { h, render } from '../core.js';
import { listen, debounced, lazy, Exit } from '../helpers.js';
import { mount, frame } from './core.spec.js';
import { store } from '../core.js';

const wait = ms => new Promise(r => setTimeout(r, ms));

describe('listen()', () => {
  it('adds the listener on mount and removes it on unmount', () => {
    const got = [];
    const C = (p, ctx) => { listen(ctx, window, 'ping', () => got.push(1)); return <p />; };
    const host = mount(<C />);
    window.dispatchEvent(new Event('ping'));
    expect(got).to.deep.equal([1]);
    render(null, host);
    window.dispatchEvent(new Event('ping'));
    expect(got).to.deep.equal([1]);
  });

  it('registers once even though the body calls it every render', () => {
    const got = [];
    const C = (p, ctx) => { listen(ctx, window, 'ping', () => got.push(1)); return <p />; };
    const host = mount(<C />);
    render(<C />, host);
    render(<C />, host);
    window.dispatchEvent(new Event('ping'));
    expect(got.length).to.equal(1);
  });

  it('passes the event and sees current props via props.x', () => {
    const got = [];
    const C = (props, ctx) => {
      listen(ctx, window, 'ping', e => got.push([e.type, props.label]));
      return <p />;
    };
    const host = mount(<C label="a" />);
    render(<C label="b" />, host);
    window.dispatchEvent(new Event('ping'));
    expect(got).to.deep.equal([['ping', 'b']]);
  });

  it('calls the latest fn, so destructured props are current', () => {
    const got = [];
    const C = ({ label }, ctx) => {
      listen(ctx, window, 'ping', e => got.push([e.type, label]));
      return <p />;
    };
    const host = mount(<C label="a" />);
    window.dispatchEvent(new Event('ping'));
    render(<C label="b" />, host);
    window.dispatchEvent(new Event('ping'));
    expect(got).to.deep.equal([['ping', 'a'], ['ping', 'b']]);
  });

  it('keeps one listener per call: swapping fn adds and removes nothing', () => {
    const added = [], removed = [], target = new EventTarget();
    const add = target.addEventListener.bind(target), rem = target.removeEventListener.bind(target);
    target.addEventListener = (...a) => { added.push(a[1]); add(...a); };
    target.removeEventListener = (...a) => { removed.push(a[1]); rem(...a); };
    const got = [];
    const C = ({ n }, ctx) => {
      listen(ctx, target, 'x', () => got.push('first ' + n));
      listen(ctx, target, 'x', () => got.push('second ' + n));
      return <p />;
    };
    const host = mount(<C n={1} />);
    render(<C n={2} />, host);
    render(<C n={3} />, host);
    target.dispatchEvent(new Event('x'));
    expect(added.length).to.equal(2);
    expect(removed.length).to.equal(0);
    expect(got).to.deep.equal(['first 3', 'second 3']);
    render(null, host);
    expect(removed).to.deep.equal(added);
  });

  it('a render that throws does not swap in its handler', () => {
    const got = [];
    const C = ({ v }, ctx) => {
      listen(ctx, window, 'ping', () => got.push(v));
      if (v === 'bad') throw new Error('render failed');
      return <p>{v}</p>;
    };
    const host = mount(<C v="good" />);
    try { render(<C v="bad" />, host); } catch (e) {}
    window.dispatchEvent(new Event('ping'));
    expect(host.textContent).to.equal('good');
    expect(got).to.deep.equal(['good']);
    render(<C v="fixed" />, host);
    window.dispatchEvent(new Event('ping'));
    expect(got).to.deep.equal(['good', 'fixed']);
  });

  it('calls a function with this as the target, and accepts a { handleEvent } object', () => {
    const el = document.createElement('div'), got = [];
    const obj = { handleEvent(e) { got.push([this === obj, e.type]); } };
    const C = (p, ctx) => {
      listen(ctx, el, 'a', function (e) { got.push([this === el, e.type]); });
      listen(ctx, el, 'b', obj);
      return <p />;
    };
    mount(<C />);
    el.dispatchEvent(new Event('a'));
    el.dispatchEvent(new Event('b'));
    expect(got).to.deep.equal([[true, 'a'], [true, 'b']]);
  });

  it('passes options to add and remove (capture)', () => {
    const got = [];
    const C = (p, ctx) => { listen(ctx, window, 'ping', () => got.push(1), { capture: true }); return <p />; };
    const host = mount(<C />);
    window.dispatchEvent(new Event('ping'));
    render(null, host);
    window.dispatchEvent(new Event('ping'));
    expect(got).to.deep.equal([1]);
  });

  it('several listens in one component all register and all clean up', () => {
    const got = [];
    const C = (p, ctx) => {
      listen(ctx, window, 'a-evt', () => got.push('a'));
      listen(ctx, window, 'b-evt', () => got.push('b'));
      return <p />;
    };
    const host = mount(<C />);
    window.dispatchEvent(new Event('a-evt'));
    window.dispatchEvent(new Event('b-evt'));
    render(null, host);
    window.dispatchEvent(new Event('a-evt'));
    window.dispatchEvent(new Event('b-evt'));
    expect(got).to.deep.equal(['a', 'b']);
  });
});

describe('debounced()', () => {
  it('collapses rapid calls into one call after the delay', async () => {
    const calls = [];
    let trigger;
    const C = (p, ctx) => { trigger = debounced(ctx, () => calls.push(1), 20); return <p />; };
    mount(<C />);
    trigger(); trigger(); trigger();
    expect(calls.length).to.equal(0);
    await wait(60);
    expect(calls.length).to.equal(1);
  });

  it('calls the latest fn passed on the most recent render', async () => {
    const calls = [];
    let trigger;
    const C = ({ tag }, ctx) => { trigger = debounced(ctx, () => calls.push(tag), 20); return <p />; };
    const host = mount(<C tag="a" />);
    trigger();
    render(<C tag="b" />, host);
    await wait(60);
    expect(calls).to.deep.equal(['b']);
  });

  it('passes the most recent call\'s arguments to fn', async () => {
    const got = [];
    let trigger;
    const C = (p, ctx) => { trigger = debounced(ctx, (...a) => got.push(a), 20); return <p />; };
    mount(<C />);
    trigger(1); trigger(2, 'x');
    await wait(60);
    expect(got).to.deep.equal([[2, 'x']]);
  });

  it('never causes a render by itself', async () => {
    let renders = 0, trigger;
    const C = (p, ctx) => { renders++; trigger = debounced(ctx, () => {}, 10); return <p />; };
    mount(<C />);
    trigger();
    await wait(40);
    await frame();
    expect(renders).to.equal(1);
  });

  it('runs a pending call on unmount, once, so it is never lost', async () => {
    const calls = [];
    let trigger;
    const C = (p, ctx) => { trigger = debounced(ctx, (...a) => calls.push(a), 20); return <p />; };
    const host = mount(<C />);
    trigger(1); trigger(2);
    render(null, host);
    expect(calls).to.deep.equal([[2]]);
    await wait(60);
    expect(calls).to.deep.equal([[2]]);   // and the timer does not run it a second time
  });

  it('two uses in one component are independent when given keys', async () => {
    const calls = [];
    let t1, t2;
    const C = (p, ctx) => {
      t1 = debounced(ctx, () => calls.push('one'), 20, 'one');
      t2 = debounced(ctx, () => calls.push('two'), 20, 'two');
      return <p />;
    };
    mount(<C />);
    t1(); t2();
    await wait(60);
    expect(calls.sort()).to.deep.equal(['one', 'two']);
  });

  it('a trigger keeps the same identity across renders', () => {
    const seen = [];
    const C = (p, ctx) => { seen.push(debounced(ctx, () => {}, 10)); return <p />; };
    const host = mount(<C />);
    render(<C />, host);
    expect(seen[0]).to.equal(seen[1]);
  });
});

describe('debounced(): one name per component', () => {
  const devOnlyIt = (typeof __DEV__ === 'undefined' || __DEV__) ? it : it.skip;

  devOnlyIt('dev: throws when two share a key, since the second would silently take over the first', () => {
    const C = (props, ctx) => { debounced(ctx, () => {}, 10); debounced(ctx, () => {}, 10); return <p />; };
    expect(() => mount(<C />)).to.throw(/debounced: .*key/);
  });

  it('allows separate keys, the same key on a later render, and a key that changes', () => {
    const C = (props, ctx) => { debounced(ctx, () => {}, 10, props.id); debounced(ctx, () => {}, 10, 'other'); return <p />; };
    const host = mount(<C id="a" />);
    expect(() => { render(<C id="a" />, host); render(<C id="b" />, host); render(<C id="a" />, host); }).to.not.throw();
  });
});

describe('debounced(): unmounting', () => {
  it('does nothing on unmount when nothing is pending', () => {
    const calls = [];
    const C = (p, ctx) => { debounced(ctx, () => calls.push(1), 20); return <p />; };
    const host = mount(<C />);
    render(null, host);
    expect(calls.length).to.equal(0);
  });

  it('uses the latest fn when it runs the pending call on unmount', () => {
    const calls = [];
    let trigger;
    const C = ({ tag }, ctx) => { trigger = debounced(ctx, () => calls.push(tag), 20); return <p />; };
    const host = mount(<C tag="a" />);
    trigger();
    render(<C tag="b" />, host);
    render(null, host);
    expect(calls).to.deep.equal(['b']);
  });

  it('runs every key\'s pending call on unmount, including a key first used on a later render', async () => {
    const calls = [];
    let one, two, dynamic;
    const C = ({ id }, ctx) => {
      one = debounced(ctx, () => calls.push('one'), 20, 'one');
      two = debounced(ctx, () => calls.push('two'), 20, 'two');
      dynamic = debounced(ctx, () => calls.push('id' + id), 20, String(id));   // same call count; the key changes
      return <p />;
    };
    const host = mount(<C id={1} />);
    render(<C id={2} />, host);          // key '2' did not exist when the component mounted
    one(); two(); dynamic();
    render(null, host);
    expect(calls.sort()).to.deep.equal(['id2', 'one', 'two']);
    await wait(60);
    expect(calls.length).to.equal(3);
  });

  it('keys keep separate pending calls, so a second key never replaces the first', async () => {
    const calls = [];
    let a, b;
    const C = (p, ctx) => {
      a = debounced(ctx, v => calls.push('a' + v), 20, 'a');
      b = debounced(ctx, v => calls.push('b' + v), 20, 'b');
      return <p />;
    };
    mount(<C />);
    a(1); b(2);
    await wait(60);
    expect(calls.sort()).to.deep.equal(['a1', 'b2']);
  });

  it('exposes no flush or cancel: the trigger is just a function', () => {
    let trigger;
    const C = (p, ctx) => { trigger = debounced(ctx, () => {}, 20); return <p />; };
    mount(<C />);
    expect(Object.keys(trigger)).to.deep.equal([]);
  });
});

describe('lazy()', () => {
  // A load that a spec settles by hand, and counts.
  const deferred = () => { const d = { calls: 0 }; d.load = () => { d.calls++; return new Promise((res, rej) => { d.res = res; d.rej = rej; }); }; return d; };
  const Page = ({ id, children }) => <section data-id={id}>{children}</section>;

  it('renders Loading, then the loaded component with the same props and children', async () => {
    const d = deferred();
    const L = lazy(d.load, () => <p>loading</p>);
    const host = mount(<L id="7"><b>kid</b></L>);
    expect(host.textContent).to.equal('loading');
    d.res({ default: Page });
    await frame();
    expect(host.querySelector('section').dataset.id).to.equal('7');
    expect(host.querySelector('section b').textContent).to.equal('kid');
  });

  it('takes the component itself as well as a module with a default export', async () => {
    const host = mount(<div />);
    const L = lazy(() => Promise.resolve(Page));
    render(<L id="1" />, host);
    await frame();
    expect(host.querySelector('section')).to.exist;
  });

  it('renders nothing while loading when there is no Loading component', () => {
    const d = deferred();
    const L = lazy(d.load);
    const host = mount(<L />);
    expect(host.textContent).to.equal('');
  });

  it('loads once however many instances there are, and wakes every one of them', async () => {
    const d = deferred();
    const L = lazy(d.load, () => <p>loading</p>);
    const host = mount(<div><L id="a" /><L id="b" /></div>);
    d.res({ default: Page });
    await frame();
    expect(d.calls).to.equal(1);
    expect(host.querySelectorAll('section').length).to.equal(2);
  });

  it('renders a later instance straight away, with no Loading frame', async () => {
    const L = lazy(() => Promise.resolve({ default: Page }), () => <p>loading</p>);
    mount(<L id="1" />);
    await frame();
    const host = mount(<L id="2" />);
    expect(host.querySelector('section').dataset.id).to.equal('2');
    expect(host.textContent).to.not.include('loading');
  });

  it('passes updated props through on a re-render', async () => {
    const L = lazy(() => Promise.resolve({ default: Page }));
    const host = mount(<L id="1" />);
    await frame();
    render(<L id="2" />, host);
    expect(host.querySelector('section').dataset.id).to.equal('2');
  });

  it('a keyed instance remounts the loaded component without loading again', async () => {
    let n = 0;
    const L = lazy(() => { n++; return Promise.resolve({ default: Page }); });
    const host = mount(<L key="a" id="1" />);
    await frame();
    render(<L key="b" id="2" />, host);
    expect(host.querySelector('section').dataset.id).to.equal('2');
    expect(n).to.equal(1);
  });

  it('shows Failed with the error, and does not try again by itself', async () => {
    const d = deferred();
    const boom = new Error('offline');
    let seen;
    const L = lazy(d.load, null, p => { seen = p; return <p role="alert">failed</p>; });
    const host = mount(<L />);
    d.rej(boom);
    await frame();
    expect(host.querySelector('[role=alert]')).to.exist;
    expect(seen.error).to.equal(boom);
    render(<L />, host);                 // more renders, still one attempt
    await frame();
    expect(d.calls).to.equal(1);
  });

  it('retry() loads again and then renders the component', async () => {
    let fail = true, calls = 0, retry;
    const L = lazy(() => { calls++; return fail ? Promise.reject(new Error('x')) : Promise.resolve({ default: Page }); },
      () => <p>loading</p>, p => { retry = p.retry; return <p role="alert">failed</p>; });
    const host = mount(<L id="9" />);
    await frame();
    expect(host.querySelector('[role=alert]')).to.exist;
    fail = false;
    retry();
    await frame();
    expect(calls).to.equal(2);
    expect(host.querySelector('section').dataset.id).to.equal('9');
  });

  it('treats a load that throws synchronously as a failure', async () => {
    const L = lazy(() => { throw new Error('sync'); }, null, () => <p role="alert">failed</p>);
    const host = mount(<L />);
    await frame();
    expect(host.querySelector('[role=alert]')).to.exist;
  });

  it('preload() starts the load before any render and returns the promise', async () => {
    const d = deferred();
    const L = lazy(d.load, () => <p>loading</p>);
    const p = L.preload();
    expect(d.calls).to.equal(1);
    d.res({ default: Page });
    await p;
    const host = mount(<L id="3" />);
    expect(host.querySelector('section').dataset.id).to.equal('3');
    expect(d.calls).to.equal(1);
  });

  it('an instance unmounted before the load settles does not break the others', async () => {
    const d = deferred();
    const L = lazy(d.load, () => <p>loading</p>);
    const gone = mount(<L id="gone" />);
    const kept = mount(<L id="kept" />);
    render(null, gone);
    d.res({ default: Page });
    await frame();
    expect(kept.querySelector('section').dataset.id).to.equal('kept');
  });
});

const devOnly = (typeof __DEV__ === 'undefined' || __DEV__) ? it : it.skip;
const tick = () => new Promise(r => queueMicrotask(r));

describe('effect()', () => {
  let log;
  beforeEach(() => { log = []; });
  const C = (props, ctx) => {
    ctx.effect(() => {
      const id = props.id;
      log.push('run ' + id);
      return () => log.push('undo ' + id);
    }, [props.id]);
    return <p>{props.id}</p>;
  };

  it('runs after commit, with the element attached', () => {
    let seen;
    const E = (props, ctx) => {
      ctx.effect(() => { seen = ctx.el && ctx.el.isConnected; }, []);
      return <p ref={el => { ctx.el = el; }} />;
    };
    mount(<E />);
    expect(seen).to.equal(true);
  });

  it('does not rerun while the deps are the same', async () => {
    const host = mount(<C id={1} />);
    render(<C id={1} />, host);
    await tick();
    expect(log).to.deep.equal(['run 1']);
  });

  it('cleans up, then reruns, after the DOM shows the new value', async () => {
    const E = (props, ctx) => {
      ctx.effect(() => { log.push('dom ' + document.querySelector('#e').textContent); return () => log.push('undo'); }, [props.id]);
      return <p id="e">{props.id}</p>;
    };
    const host = mount(<E id={1} />);
    render(<E id={2} />, host);
    expect(log).to.deep.equal(['dom 1', 'undo', 'dom 2']);
  });

  it('runs once for several changes before it gets to run, with the latest values', async () => {
    const host = mount(<C id={1} />);
    render(<C id={2} />, host);
    render(<C id={3} />, host);
    await tick();
    expect(log).to.deep.equal(['run 1', 'undo 1', 'run 2', 'undo 2', 'run 3']);
  });

  it('cleans up on unmount, and a rerun still waiting never happens', async () => {
    const host = mount(<C id={1} />);
    render(<C id={2} />, host);
    render(null, host);
    await tick();
    expect(log).to.deep.equal(['run 1', 'undo 1', 'run 2', 'undo 2']);
  });

  it('[] runs once; NaN deps count as unchanged; a different length counts as changed', async () => {
    const E = (props, ctx) => {
      ctx.effect(() => { log.push('once'); }, []);
      ctx.effect(() => { log.push('list ' + props.list.length); }, props.list);
      return <p />;
    };
    const host = mount(<E list={[NaN]} />);
    render(<E list={[NaN]} />, host);
    await tick();
    render(<E list={[NaN, 1]} />, host);
    await tick();
    expect(log).to.deep.equal(['once', 'list 1', 'list 2']);
  });

  it('follows store values as well as props, on the scheduled render', async () => {
    const s = store({ user: 'a', other: 0 });
    const E = (props, ctx) => {
      ctx.effect(() => { log.push(s.user); }, [s.user]);
      return <p />;
    };
    mount(<E />);
    s.other = 1;
    await frame();
    s.user = 'b';
    await frame();
    expect(log).to.deep.equal(['a', 'b']);
  });

  it('ignores a returned value that is not a function', async () => {
    const E = (props, ctx) => { ctx.effect(async () => {}, [props.id]); return <p />; };
    const host = mount(<E id={1} />);
    render(<E id={2} />, host);
    await tick();
    expect(() => render(null, host)).to.not.throw();
  });

  it('does not call a cleanup twice when the rerun throws', async () => {
    const E = (props, ctx) => {
      ctx.effect(() => { if (props.id > 1) throw new Error('boom'); return () => log.push('undo'); }, [props.id]);
      return <p />;
    };
    const host = mount(<E id={1} />);
    expect(() => render(<E id={2} />, host)).to.throw('boom');
    render(null, host);
    expect(log).to.deep.equal(['undo']);
  });

  it('never runs for a component that has not rendered successfully', async () => {
    const E = props => <p>{props.id}</p>;
    const F = (props, ctx) => {
      ctx.effect(() => { log.push('run ' + props.id); return () => log.push('undo ' + props.id); }, [props.id]);
      if (props.bad) throw new Error('boom');
      return <E id={props.id} />;
    };
    const host = document.createElement('div');
    expect(() => render(<F id={1} bad />, host)).to.throw('boom');
    expect(() => render(<F id={2} bad />, host)).to.throw('boom');
    await tick();
    expect(log).to.deep.equal([]);
    render(<F id={3} />, host);
    await tick();
    render(null, host);
    expect(log).to.deep.equal(['run 3', 'undo 3']);
  });
});

describe('Exit', () => {
  // Real CSS: an animation on .anim, a transition on .fade, nothing on anything else.
  let sheet;
  before(() => {
    sheet = document.head.appendChild(document.createElement('style'));
    sheet.textContent = `@keyframes kyvo-out { to { opacity: 0 } }
      .anim[data-exit] { animation: kyvo-out 120ms forwards }
      .fade { transition: opacity 120ms } .fade[data-exit] { opacity: 0 }`;
  });
  after(() => sheet.remove());
  const until = async (check, ms = 2000) => {
    for (const end = Date.now() + ms; ; await wait(10)) { if (check()) return; if (Date.now() > end) throw new Error('timed out'); }
  };
  const list = (keys, cls = 'anim') => <Exit tag="ul" class="list">{keys.map(k => <li key={k} class={cls}>{k}</li>)}</Exit>;
  const items = host => [...host.querySelectorAll('li')].map(li => li.textContent + (li.hasAttribute('data-exit') ? '*' : ''));

  it('keeps a removed child where it was, marked data-exit, until its animation ends', async () => {
    const host = mount(list(['a', 'b', 'c']));
    expect(host.firstChild.tagName).to.equal('UL');
    expect(host.firstChild.className).to.equal('list');
    render(list(['a', 'c']), host);
    expect(items(host)).to.deep.equal(['a', 'b*', 'c']);
    expect([...host.querySelectorAll('li')].map(li => li.inert)).to.deep.equal([false, true, false]);
    await wait(40);
    await frame();
    expect(items(host)).to.deep.equal(['a', 'b*', 'c']);
    await until(() => items(host).join() === 'a,c');
  });

  it('waits for a transition the same way', async () => {
    const host = mount(list(['a', 'b'], 'fade'));
    await frame();   // a transition needs a style to start from: the element has to have been drawn once
    render(list(['b'], 'fade'), host);
    await wait(40);
    await frame();
    expect(items(host)).to.deep.equal(['a*', 'b']);
    await until(() => items(host).join() === 'b');
  });

  it('with no exit animation, a child goes on the next frame', async () => {
    const host = mount(list(['a', 'b'], 'plain'));
    render(list(['b'], 'plain'), host);
    expect(items(host)).to.deep.equal(['a*', 'b']);
    await frame();
    await frame();
    expect(items(host)).to.deep.equal(['b']);
  });

  it('a key that comes back while leaving keeps its element and stays', async () => {
    const host = mount(list(['a', 'b']));
    const b = host.querySelectorAll('li')[1];
    render(list(['a']), host);
    await wait(30);
    render(list(['a', 'b']), host);
    expect(host.querySelectorAll('li')[1]).to.equal(b);
    expect(items(host)).to.deep.equal(['a', 'b']);
    expect(b.inert).to.equal(false);
    await wait(200);
    await frame();
    expect(items(host)).to.deep.equal(['a', 'b']);
    // and it can leave again
    render(list(['a']), host);
    await until(() => items(host).join() === 'a');
  });

  it('several leave at once, each in its place, while others are added and moved', async () => {
    const host = mount(list(['a', 'b', 'c', 'd', 'e']));
    render(list(['e', 'a', 'x', 'c']), host);
    expect(items(host)).to.deep.equal(['e', 'a', 'b*', 'x', 'c', 'd*']);
    render(list(['c', 'e', 'a', 'x']), host);
    expect(items(host).filter(k => k.endsWith('*')).sort()).to.deep.equal(['b*', 'd*']);
    await until(() => items(host).join() === 'c,e,a,x');
  });

  it('animates a conditional child out, driven by a store', async () => {
    const app = store({ open: true, n: 0 });
    const App = () => <Exit>{app.open && <p key="toast" class="anim">Saved</p>}<span>{app.n}</span></Exit>;
    const host = mount(<App />);
    app.open = false;
    await frame();
    expect(host.querySelector('p').hasAttribute('data-exit')).to.equal(true);
    app.n = 1;   // unrelated renders while it leaves
    await frame();
    expect(host.querySelector('p')).to.not.equal(null);
    await until(() => !host.querySelector('p'));
    expect(host.textContent).to.equal('1');
  });

  it('animates component children out too, rendered with their last props while they leave', async () => {
    const Row = ({ label }) => <li class="anim">{label}</li>;
    const view = keys => <Exit tag="ul">{keys.map(k => <Row key={k} label={k} />)}</Exit>;
    const host = mount(view(['a', 'b', 'c']));
    render(view(['a', 'c']), host);
    await frame();
    expect(items(host)).to.deep.equal(['a', 'b*', 'c']);
    await until(() => items(host).join() === 'a,c');
  });

  it('removing the whole Exit takes its leaving children with it, and nothing runs afterwards', async () => {
    const host = mount(list(['a', 'b']));
    render(list(['a']), host);
    render(null, host);
    await wait(200);
    expect(host.innerHTML).to.equal('');
  });
});
