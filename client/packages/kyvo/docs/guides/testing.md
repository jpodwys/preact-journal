# Testing

Test kyvo apps the way a user meets them: mount into a real DOM, drive them with real events, and assert on what is on
the page, in the stores, and in the network calls. kyvo needs a real browser DOM (a headless browser such as Chrome
under Karma or a similar runner); it has no test renderer and needs none.

## A small harness

```js
import { render } from './kyvo/core.js';

// Renders happen on the next animation frame. kyvo's frame callback was registered before ours, so two frames
// guarantee the render has run.
export const settle = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));

let hosts = [];
export function mount(vnode) {
  const host = document.createElement('div');
  document.body.appendChild(host);
  hosts.push(host);
  render(vnode, host);
  return host;
}

afterEach(async () => {
  // unmounting runs every cleanup
  for (const host of hosts) { render(null, host); host.remove(); }
  hosts = [];
  // let a render this test scheduled finish here
  await settle();
});
```

```js
it('counts clicks', async () => {
  const host = mount(<Counter />);
  host.querySelector('button').click();
  await settle();
  expect(host.textContent).to.contain('Clicked 1 times');
});
```

## Waiting

- **A store write doesn't change the DOM until the next frame.** After a click, a direct store write, a timer or a
  resolved promise, `await settle()` (or a helper that retries an assertion until it passes) before asserting.
- **A click, Enter or a submit renders what was written before it**, never what its own handlers write.
- **`render(vnode, host)` is synchronous**, so it can force a render when a test needs one immediately.
- **Avoid fixed sleeps.** Wait for the condition you expect instead:

  ```js
  export async function waitFor(assertion, timeout = 2000) {
    const end = Date.now() + timeout;
    for (;;) {
      try { return assertion(); }
      catch (e) { if (Date.now() > end) throw e; await settle(); }
    }
  }
  ```

## Isolating tests

- **Stores are module singletons.** Reset them before each test, for example with a `reset()` that assigns every field
  its initial value: `Object.assign(app, initialState())`.
- **Unmount in `afterEach`** so effects and listeners from one test can't leak into the next.
- **Let the last frame drain** in `afterEach` (the harness above does): a render scheduled at the end of a test would
  otherwise run during the next one.

## Testing hooks and helpers

`state`, `effect`, `ref` and the helpers built on them (`listen`, `debounced`) only work during a component's render,
so a custom hook or helper would otherwise need a component written around it. `renderHook` from `kyvo/testing` is that
component: it runs your function as the body of a throwaway component.

```js
import { renderHook } from './kyvo/testing.js';
import { debounced } from './kyvo/helpers.js';

it('saves the latest call after the pause', () => {
  const clock = sinon.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  const saved = [];
  const hook = renderHook(props => debounced(text => saved.push([props.id, text]), 100), { id: 1 });

  hook.result('a');
  hook.result('ab');
  clock.tick(100);
  expect(saved).to.eql([[1, 'ab']]);

  hook.unmount();   // cleanups run
  clock.restore();
});
```

`renderHook(fn, props?)` returns `{ result, rerender(props?), unmount() }`. `result` is what `fn` returned on the latest
render, `rerender(props?)` renders again in the same instance (with no argument, the props it started with), and
`unmount()` runs the cleanups.

- **Several hooks may be live at once.** They share one throwaway tree, so a render of one is a render of all, as it is
  for components in an app.
- **Don't also `render()` an app in the same test.** kyvo has one root, so the app would replace the hooks' tree (or
  the other way round). Mount components with the harness above in one test, and hooks with `renderHook` in another.
- **Anything still mounted when a test ends is unmounted,** so a failing test can't leak a listener.
- Nothing in app code imports `kyvo/testing`, so it is never bundled.

## Fake timers

With sinon, fake only the timers your code uses and **leave `requestAnimationFrame` real**, or kyvo's render never runs:

```js
const clock = sinon.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
// ... trigger a debounced save ...
clock.tick(500);
await settle();
clock.restore();
```

## Dev checks

Production builds remove every development check. A test that expects a development error should skip itself when
running against a production bundle:

```js
export const devOnly = (typeof __DEV__ === 'undefined' || __DEV__) ? it : it.skip;

devOnly('throws on in-place mutation', () => {
  // values are frozen when assigned
  app.items = [];
  expect(() => app.items.push(1)).to.throw(TypeError);
});
```

Running the whole suite against both a development and a production (minified, `__DEV__` false, and if you use it,
`mangleProps`) bundle catches code that only works with the checks in place.

## Render errors

An error thrown during a scheduled render surfaces as an uncaught error (`window.onerror`), not at the line that wrote
the state. To assert on one, capture it:

```js
const errors = [];
const prev = window.onerror;
window.onerror = (msg, src, line, col, err) => { errors.push(err); return true; };
// ... write state, await settle() ...
window.onerror = prev;
```

Or call `render(...)` directly, which throws the error to the caller.

## Browser quirks

- Chrome silently ignores `history.pushState` and `replaceState` after about 200 calls in 10 seconds. A long suite that
  navigates needs Chrome's `--disable-ipc-flooding-protection` flag.

Working examples: kyvo's own harness in [`test/core.spec.js`](../../test/core.spec.js), and the
[reading list's specs](../../examples/reading-list/test/reading-list.spec.js).
