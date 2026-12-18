// Hand-written types for testing.js. See core.d.ts.

/** What `renderHook` returns. */
export interface HookHandle<R, P extends object> {
  /** What `fn` returned on the latest render. */
  readonly result: R;
  /** Renders again in the same instance. With no argument it reuses the props the hook was first rendered with. Throws after `unmount()`. */
  rerender(props?: P): void;
  /** Unmounts the throwaway component, so effect cleanups run. A second call does nothing. */
  unmount(): void;
}

/**
 * Runs `fn(props)` as the body of a throwaway component, so hooks (`state`, `effect`, `ref`) and the helpers built on
 * them have an instance to work in. Several hooks may be live at once (they share one throwaway tree, so a render of one
 * renders all). Anything still mounted when a test ends is unmounted for it. Do not also `render()` an app in the same
 * test: kyvo has one root.
 */
export function renderHook<R, P extends object = {}>(fn: (props: P) => R, props?: P): HookHandle<R, P>;
