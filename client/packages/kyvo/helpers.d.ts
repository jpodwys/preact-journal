// Hand-written types for helpers.js. See core.d.ts.
import type { Ctx, Component, Child } from './core';

type Opts = boolean | AddEventListenerOptions;

/** Joins the class names that apply, skipping false, null, undefined, 0 and ''. */
export function classes(...names: Array<string | false | null | undefined | 0>): string;

/** Adds the listener on mount, removes it on unmount. `fn` is the first render's closure: read `props.x`. */
export function listen<K extends keyof WindowEventMap>(ctx: Ctx, target: Window, event: K, fn: (e: WindowEventMap[K]) => void, opts?: Opts): void;
export function listen<K extends keyof DocumentEventMap>(ctx: Ctx, target: Document, event: K, fn: (e: DocumentEventMap[K]) => void, opts?: Opts): void;
export function listen<K extends keyof HTMLElementEventMap>(ctx: Ctx, target: HTMLElement, event: K, fn: (e: HTMLElementEventMap[K]) => void, opts?: Opts): void;
/** Any other EventTarget takes a free-form event name (a typo on window/document/an element is still caught above). */
export function listen<T extends EventTarget>(ctx: Ctx, target: T, event: T extends Window | Document | HTMLElement ? never : string, fn: (e: Event) => void, opts?: Opts): void;

/**
 * Debounces calls to the LATEST `fn`, passing the most recent call's arguments. Each `key` has its own timer;
 * a pending call is never lost: it runs once if the component unmounts.
 */
export function debounced<A extends any[]>(ctx: Ctx, fn: (...args: A) => void, ms: number, key?: string): (...args: A) => void;

/** What `lazy` hands its `Failed` component. */
export interface LazyFailure { error: unknown; retry(): void }

/**
 * A component whose code loads on first render: `lazy(() => import('./stats.js'))`. Loads once, shows `Loading` meanwhile
 * (nothing if omitted) and `Failed` if the load rejects (`retry()` tries again). `preload()` starts the load early.
 * It has exactly the props of the component it loads.
 */
export function lazy<C extends Component<any>>(
  load: () => Promise<C | { default: C }>,
  Loading?: Component<{}> | null,
  Failed?: Component<LazyFailure> | null
): C & { preload(): Promise<void> };

/**
 * A wrapper element that keeps a removed keyed child on the page, marked `data-exit`, until its animations and
 * transitions have finished, so a stylesheet rule such as `[data-exit] { animation: fade-out .2s forwards }` can play.
 * `tag` is the wrapper element (default 'div'); other props go to it.
 */
export const Exit: Component<{ tag?: keyof HTMLElementTagNameMap; children?: Child[] } & Omit<JSX.IntrinsicElements['div'], 'children'>>;
