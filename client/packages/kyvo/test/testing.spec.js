const { expect } = window.chai; // karma-chai global: a mangled bundle must not rewrite chai itself
import { state, effect, ref } from '../core.js';
import { renderHook } from '../testing.js';
import { frame } from './core.spec.js';

describe('renderHook()', () => {
  it('runs the function as a component body, so hooks work, and returns what it returned', () => {
    const hook = renderHook(() => { const s = state({ n: 1 }); return s; });
    expect(hook.result.n).to.equal(1);
  });

  it('rerender keeps the instance and passes the new props; with no argument it reuses the first props', () => {
    const seen = [];
    const hook = renderHook(props => { const r = ref(() => ({ renders: 0 })); r.renders++; seen.push([props.id, r.renders]); return r; }, { id: 1 });
    hook.rerender({ id: 2 });
    hook.rerender();
    expect(seen).to.deep.equal([[1, 1], [2, 2], [1, 3]]);
  });

  it('a state write renders the hook again, and result is the latest return value', async () => {
    let renders = 0;
    const hook = renderHook(() => { renders++; const s = state({ n: 0 }); return { s, n: s.n }; });
    hook.result.s.n = 5;
    await frame();
    expect(renders).to.equal(2);
    expect(hook.result.n).to.equal(5);
  });

  it('effects run after the commit, and unmount runs their cleanups once', () => {
    const log = [];
    const hook = renderHook(() => { effect(() => { log.push('run'); return () => log.push('clean'); }); });
    expect(log).to.deep.equal(['run']);
    hook.unmount();
    hook.unmount();
    expect(log).to.deep.equal(['run', 'clean']);
  });

  describe('cleanup after a test', () => {
    let fired = 0;
    const onPing = () => { fired++; };
    it('leaves a hook mounted on purpose', () => {
      renderHook(() => { effect(() => { window.addEventListener('testing-ping', onPing); return () => window.removeEventListener('testing-ping', onPing); }); });
      window.dispatchEvent(new Event('testing-ping'));
      expect(fired).to.equal(1);
    });
    it('and the next test finds it unmounted', () => {
      window.dispatchEvent(new Event('testing-ping'));
      expect(fired).to.equal(1);
    });
  });
});
