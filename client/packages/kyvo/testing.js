// Test utility, not part of an app bundle: nothing imports this file, so it is never bundled.
//
// Hooks (`state`, `effect`, `ref`) and the helpers built on them (`listen`, `debounced`) only work inside a
// component's render. `renderHook(fn, props)` runs `fn(props)` as the body of a throwaway component, so a test can
// exercise one without writing a component around it.
//
//   const hook = renderHook(props => debounced(() => save(props.id), 100), { id: 1 });
//   hook.result;                   // what `fn` returned on the latest render
//   hook.rerender({ id: 2 });      // render again, same instance, new props
//   hook.unmount();                // cleanups run
//
// kyvo renders one tree from one root, so every live hook is a child of one shared throwaway tree: several hooks can be
// live at once. A render of one is a render of all, as it is for components in an app. (Do not also `render()` an app of your own in the same
// test: that would replace the root.) Everything still mounted when a test ends is unmounted for it, so a failing test
// cannot leak a listener.
import { h, render } from './core.js';

const host = document.createElement('div'), live = new Map();
let nextId = 0;
const draw = () => render(live.size ? h('div', null, ...[...live.values()].map(e => h(e.Hook, { ...e.props, key: e.id }))) : null, host);
// A hook that throws is dropped before the error propagates, so it cannot make every later renderHook in the test throw too.
const drawOrDrop = e => { try { draw(); } catch (err) { live.delete(e.id); draw(); throw err; } };
if (typeof afterEach == 'function') afterEach(() => { live.clear(); draw(); });

export function renderHook(fn, props = {}) {
  const e = { id: nextId++, props, result: undefined };
  e.Hook = p => { e.result = fn(p); return null; };
  live.set(e.id, e);
  drawOrDrop(e);
  return {
    get result() { return e.result; },
    rerender(next) {
      if (!live.has(e.id)) throw new Error('renderHook: rerender() after unmount()');
      e.props = next ?? props;
      drawOrDrop(e);
    },
    unmount() { if (live.delete(e.id)) draw(); }
  };
}
