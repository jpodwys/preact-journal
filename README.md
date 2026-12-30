# preact-journal

8 kB offline-capable journaling PWA using [kyvo](client/packages/kyvo), a tiny UI framework that lives in this repo, plus node, MySQL, and IndexedDB.

The repo name predates the framework: the front end was originally built on Preact 8 and now runs on kyvo (1.7 KB brotli for all of its core, against 3.1 KB for Preact 8 alone). The build [leaves out what the app does not use](client/packages/kyvo/docs/guides/setup.md#leaving-out-what-an-app-does-not-use), so this app ships with about 1.4 KB of it, helpers included. Served as a single inlined `index.html`, the app is about 8.0 KB brotli.

## Layout

- `client/` is the front end (one inlined HTML file when built).
  - `client/packages/kyvo/` is the UI framework: source, TypeScript declarations, specs, docs ([README](client/packages/kyvo/README.md), [SPEC](client/packages/kyvo/SPEC.md)) and an example app.
- `server/` and `app.js` are the Express back end. `test/` holds the app's test infrastructure ([test/README.md](test/README.md)).

## Scripts

- `npm run go` builds the front end and starts the server (the server reads `.env`).
- `npm test` runs the app's specs in headless Chrome. `npm run test:all` also runs the minified bundle, the boot smoke tests, the server middleware spec, the built-artifact test, the framework's specs, the example app and the type checks.
- `npm run record:kyvo` runs the specs and boot tests to see which optional parts of kyvo the app needs, and writes the rest to `kyvo-left-out.json`, which the build leaves out. Commit that file: Heroku's build only reads it. A test has to exercise a part for it to be seen, so code no test runs can break in production.
- `npm run fuzz:kyvo` looks for what the tests missed: it drives the whole app at random, on all of kyvo and on kyvo as it ships, and fails if the screen ever differs. CI runs it.
- Run `git config core.hooksPath .githooks` once per clone, and a push records again and stops if the file has changed.

## Performance ideas not adopted

What was tried for the app itself in December 2026. (For kyvo, see its [render ideas](client/packages/kyvo/docs/design/render-ideas.md).) Times are main-thread ms of the built page in headless Chrome at 4x CPU slowdown, on a shared cloud machine, not a phone.

- **Saving only the entries that changed** (not built). Every change writes the whole list to IndexedDB, and an edit does that twice: when it is made and when the server confirms it. This is the largest cost left in an edit. With the write switched off, which is the best case, toggling a favorite went from 49 to 33 ms with 2,000 entries and from 269 to 47 ms with 20,000. It needs a data migration, and care with offline edits and switching accounts. Worth it only if people have many thousands of entries.
- **Searching with a case-insensitive regex** instead of `toLowerCase().indexOf()`. About twice as fast for whole words, slower for a single letter, which is where every search starts.
- **Sorting less** is not worth it: the server sends the entries sorted, and sorting a sorted list is cheap. (Benchmarks with shuffled entries say otherwise.)

## Build notes

### Terser `unsafe` flags (`terserOptions()` in `build-options.js`)

The production bundle is minified with terser `unsafe: true, unsafe_arrows: true`. They save about 25 B of the served brotli page (about 0.25%) and are the only build settings that can change runtime semantics. If the minified bundle (`test:prod`, `test:boot-prod`, `test:artifact`, or the real site) misbehaves while the dev build and `npm test` pass, **suspect these flags first**: remove them from `build-options.js` and rebuild. `test:prod` and `test:boot-prod` build with the same flags, property mangling and class name shortening as the shipped bundle, so a change there is tested.

What they rewrite, and when each is wrong:

- `String(x)` becomes `x + ""`, and template literals become concatenation. These differ if `x` is a Symbol (throws) or an object with a custom `valueOf`/`Symbol.toPrimitive`. Today `x` is always a string or number id.
- `function () {}` becomes an arrow function (`unsafe_arrows`). This breaks if the function is used with `new`, `.call`/`.bind` (for `this`), or relies on `arguments`. Terser checks `this` and `arguments` but not `new`. In the app these are only local IIFEs and callbacks. Third-party code can differ: a bundled library that `new`s one of its own `function`s would break.

Measured alone against the raw esbuild output (brotli q11): none 8,098 B, `unsafe` 8,074, `unsafe_arrows` 8,077, both 8,073. Two more flags were tried and dropped: `unsafe_methods` (turns arrow properties into method shorthand, so `this` becomes the object; saves about nothing and makes raw output larger) and `pure_getters` (changed nothing). Details of the shrink hunt are in `kyvo-load-test/shrink-hunt/` (outside this repo).
