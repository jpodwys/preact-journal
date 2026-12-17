# Styling

kyvo has no styling system. It sets `class` and `style` on elements, and everything else is CSS and your build. This page
is the setup that has worked well: CSS Modules, which [esbuild](setup.md) supports without a plugin.

## Three ways in

| Use | For |
|---|---|
| A plain stylesheet | page-wide rules: fonts, colours, resets |
| A CSS Module (`*.module.css`) | a component's own rules |
| The [`style` prop](elements.md#styles) | values that change while the app runs |

A `style` object can't express `:hover`, `::before` or a media query, so it isn't a replacement for a stylesheet.

## CSS Modules

A file ending in `.module.css` has its class and `@keyframes` names made unique by the build, so two components can both
have a `.row`. Tell esbuild to treat it that way:

```js
loader: { '.js': 'jsx', '.module.css': 'local-css' },
```

With `outfile: 'dist/app.js'`, the build writes the CSS to `dist/app.css`. Link it:

```html
<link rel="stylesheet" href="dist/app.css">
```

Import class names one by one:

```jsx
import { row, selected } from './row.module.css';
```

A misspelt name is then a build error. With `import styles from ...`, `styles.slected` is silently `undefined`. Named
imports can't contain `-`, so write `.dangerButton` rather than `.danger-button`.

In TypeScript, declare the files once with `declare module '*.module.css';`. The type checker then accepts any name, and
the build is what catches a wrong one.

## Conditional classes

`class` takes a string. [`classes`](../reference/helpers.md#classes) joins the names that apply:

```jsx
import { classes } from './kyvo/helpers.js';

<li class={classes(row, props.selected && selected)} />
```

## One of several states

Classes suit yes-or-no states. When an element is in exactly one of several, a data attribute is simpler than a map of
class names:

```jsx
<li class={row} data-status={file.status} />
```

```css
.row { --tone: royalblue; color: var(--tone) }
.row[data-status="done"] { --tone: green }
.row[data-status="failed"] { --tone: crimson }
```

## Values that change

Put the value in a custom property and let the stylesheet decide what it means:

```jsx
<span class={bar} style={{ '--progress': file.progress + '%' }} />
```

```css
.bar::after { content: ""; display: block; height: 4px; width: var(--progress); background: currentColor }
```

The same idea handles density and theming: a modifier class changes a variable, and every rule inside that reads it
follows.

```css
.list { --pad: 10px }
.compact { --pad: 3px }
.row { padding: var(--pad) }
```

## Variants and overrides

Make a variant a prop, and accept a `class` so a parent can add its own:

```jsx
import { button, primaryButton } from './button.module.css';

export const Button = ({ primary, class: extra, children, key, ...rest }) => (
  <button type="button" class={classes(button, primary && primaryButton, extra)} {...rest}>{children}</button>
);
```

Between two single-class rules, the one later in the built stylesheet wins, not the one later in the `class` string. An
override in another file depends on import order, so give it a more specific selector, such as `.toolbar .toggle`.

## Global rules still apply

A module makes its own names unique. It doesn't stop page-wide rules such as `button { ... }` from reaching your
elements, and a selector like `.page button` beats a single class. Putting global rules in a cascade layer lets every
module win over them:

```css
@layer base {
  button { padding: 4px 10px }
}
```

Minified builds shorten module class names to a letter or two. If you also load CSS you don't control, check that its
class names can't collide with those.

## Animation

Entering is CSS alone, and leaving uses `Exit`: see [Animations](animations.md). In a module, the `@keyframes` name is
made unique along with the classes, and `[data-exit]` rules work as usual.

## Without a separate file

A component can render a `<style>` element using [`@scope`](https://developer.mozilla.org/en-US/docs/Web/CSS/@scope). It
needs no build setup, but its rules reach into child components unless you give the scope a lower limit, its
`@keyframes` names are global, every instance adds another copy, and older browsers ignore `@scope`.

Example: the gallery's [styled upload queue](../../examples/gallery/src/scenarios/uploads/index.js) and its
[stylesheet](../../examples/gallery/src/scenarios/uploads/uploads.module.css).
