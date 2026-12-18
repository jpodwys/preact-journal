// Test utility, not part of an app bundle: nothing imports this file, so it is never bundled.
//
// Hooks (`state`, `effect`, `ref`) and the helpers built on them (`listen`, `debounced`) only work inside a
// component's render. `renderHook(fn, props)` runs `fn(props)` as the body of a throwaway component, so a test can
// exercise one without writing a component around it.
//
//   const hook = renderHook(props => debounced(() => save(props.id), 100), { id: 1 });
//   hook.result();                 // what `fn` returned on the latest render
//   hook.rerender({ id: 2 });      // render again, same instance, new props
//   hook.unmount();                // cleanups run
//
// Everything still mounted when a test ends is unmounted for it (so a failing test cannot leak a listener).
import { h, render } from './core.js';

const live = new Set();
if (typeof afterEach == 'function') afterEach(() => { for (const u of [...live]) u(); });

export function renderHook(fn, props = {}) {
  const host = document.createElement('div');
  let result;
  const Hook = p => { result = fn(p); return null; };
  const unmount = () => { if (live.delete(unmount)) render(null, host); };
  live.add(unmount);
  render(h(Hook, props), host);
  return {
    get result() { return result; },
    rerender: next => render(h(Hook, next ?? props), host),
    unmount
  };
}
