# Working on kyvo

kyvo lives in `client/packages/kyvo/` of the journal app's repository. The journal app is its main user, and its tests
are part of kyvo's safety net.

## Layout

| Path | What it is |
|---|---|
| `core.js`, `helpers.js` | The framework. |
| `core.d.ts`, `helpers.d.ts` | Hand-written type declarations. The JavaScript is the source of truth. |
| `docs/` | These docs. `nav.md` is the sidebar, in order. |
| `site/` | Renders `docs/` as the site at `/kyvo/`. `node site/serve.js` previews it at http://127.0.0.1:4300/kyvo/; a GitHub Action publishes it to [GitHub Pages](https://jpodwys.github.io/preact-journal/) when it changes on `master`. |
| `test/` | The framework's specs (`core`, `helpers`, `renderer`, `robustness`, including a seeded keyed-diff fuzz), their build and Karma config, `size.js`, and `stale-oracle.js` (checks the destructured-`state` warning's source reading against TypeScript's scope analysis over the repo's own effects; `--wide` stress-tests it on a few thousand functions from `node_modules`). |
| `types-test/` | Type tests: `positive.tsx`, `negative.tsx`, an editor-behavior check, and a seeded-mistakes run over the journal app. |
| `examples/` | Six example apps, each with its own tests (see [Examples](examples.md)). |
| `THIRD-PARTY-NOTICES.md` | The Preact license for the code adapted from it. Keep it with any copy of `core.js`. |

## Running the tests

From the repository root:

| Command | Runs |
|---|---|
| `npm run test:kyvo` | The framework's specs three times: development build, minified production build, and minified with `_` fields mangled. Development-only specs skip themselves in production. Then the stale-state oracle. |
| `npm run test:examples` | Every example app's specs. |
| `npm run test:types` | The type tests. Set `TS_PATH` to try a different TypeScript 5.1+ install. |
| `npm test`, `npm run test:all` | The journal app (and, for `test:all`, everything above). |
| `node client/packages/kyvo/test/size.js` | Production sizes, brotli q11. |

The type tests check three things: `positive.tsx` must compile cleanly; every `@ts-expect-error` line in `negative.tsx`
(about 50 mistakes) must be a real error; and TypeScript's language service, the engine behind editor autocomplete, is
driven at cursor positions to check completions, hovers and errors. A fourth run type-checks the journal app with
seeded mistakes: 7 of 8 are caught in plain JavaScript with no annotations at all.

## Changing the core

- **Every behavior in the [reference](reference/core.md) is a contract.** A change to one needs a spec, and a change
  to the docs in the same commit.
- **Measure size** with `node test/size.js` before and after, and say what the bytes buy.
- **Development checks** go behind `typeof __DEV__ === 'undefined' || __DEV__`, so production removes them. Each needs a
  spec that uses `devOnly`, and an entry in [Dev errors](reference/errors.md).
- **Internal fields start with `_`**, so `mangleProps` can shorten them. Public names never do.
- **Prefer a helper.** If a feature can be written as a function that calls `state`, `effect` or `ref`, it belongs in `helpers.js`, where an
  app that doesn't import it pays nothing.
- **Performance changes need a realistic case.** Use the dashboard and spreadsheet measurement scripts, on a phone if
  possible. Record ideas that aren't adopted in the [design notes](design/README.md).
- **Run all three test modes.** Some bugs only appear minified or mangled.

## Writing docs

- **Comments in code samples go on their own line, above the code they describe**, never at the end of a line. A phone
  shows about 40 characters of a code block, so a comment at the end of a line is usually off screen.
- **Write the way you'd say it:** use contractions (`it's`, `doesn't`, `can't`) except where the phrase ends a sentence
  or is stressed.
- **Code samples import only what they use.** A tutorial step shows only the names it adds to the file.
