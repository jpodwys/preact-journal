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
  for (const host of hosts) { render(null, host); host.remove(); }   // unmounting runs every cleanup
  hosts = [];
  await settle();                                                    // let a render this test scheduled finish here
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

- **A store write does not change the DOM until the next frame.** After a click, a direct store write, a timer or a
  resolved promise, `await settle()` (or a helper that retries an assertion until it passes) before asserting.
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
- **Unmount in `afterEach`** so effects and listeners from one test cannot leak into the next.
- **Let the last frame drain** in `afterEach` (the harness above does): a render scheduled at the end of a test would
  otherwise run during the next one.

## Fake timers

With sinon, fake only the timers your code uses and **leave `requestAnimationFrame` real**, or kyvo's render never runs:

```js
const clock = sinon.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
// ... trigger a debounced save ...
clock.tick(500);
await settle();
clock.restore();
```

## Development-only behavior

Production builds remove every development check. A test that expects a development error should skip itself when
running against a production bundle:

```js
export const devOnly = (typeof __DEV__ === 'undefined' || __DEV__) ? it : it.skip;

devOnly('throws on in-place mutation', () => {
  app.items = [];                                         // values are frozen when assigned
  expect(() => app.items.push(1)).to.throw(TypeError);
});
```

Running the whole suite against both a development and a production (minified, `__DEV__` false, and if you use it,
`mangleProps`) bundle catches code that only works with the checks in place.

## Errors from a scheduled render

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
