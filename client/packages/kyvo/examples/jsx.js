// Injected into every example's build (esbuild `inject`), so JSX needs no `import { h }`. The same one-line file the setup guide
// (docs/guides/setup.md) has you add to an app; here it points at this package's own core.js.
export { h } from '../core.js';
