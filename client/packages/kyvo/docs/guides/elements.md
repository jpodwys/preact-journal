# Elements

JSX for elements is close to HTML. kyvo sets each prop the way the browser expects, attaches events by their browser
names, and writes nothing that didn't change since the last render.

## What kyvo leaves alone

kyvo compares each render with **its own previous render**, never with the live page. So:

- **Typing is safe.** Text typed into an input or a `contenteditable` element is replaced only when the value you render
  for it changes, never by an unrelated re-render.
- **Focus, selection and scroll position survive** re-renders, and moves within a parent in browsers with `moveBefore`.
- **Nodes kyvo didn't create stay.** An element rendered with no children is never looked inside, so a library can
  fill it ([Other libraries' widgets](other-libraries.md)). Nodes added beside kyvo's own stay, and an element moved
  elsewhere is still updated where it is.

The flip side: if something else changes an attribute kyvo set, kyvo puts its own value back only when that value next
changes.

## Props

```jsx
<a class="link" href={url} target="_blank" aria-label="Open">...</a>
<input type="checkbox" checked={done} disabled={locked} />
<label for="email">Email</label>
```

| Prop | What kyvo does |
|---|---|
| `children`, `key`, `ref` | Not set on the element. |
| `on*` | An event listener ([Events](#events)). |
| `style` | See [Styles](#styles). |
| A DOM property of the element (`value`, `checked`, `disabled`, `href`, `id`, `hidden`, ...), outside SVG | Sets the property. `null` or `undefined` clears it, and so does `false` unless the property is a true/false one, which is set to it (`spellcheck={false}`). |
| `width`, `height`, `spellcheck`, `draggable`, `translate` given a string | Sets the attribute, so `width="100%"` and `spellcheck="false"` mean what they do in HTML. On a custom element with a `width` property of its own, say, pass a number to set the property. |
| Anything else (`class`, `for`, `aria-*`, `data-*`, custom attributes, `list`, `form`, all of SVG) | Sets the attribute. `true` sets it empty; `null`, `undefined` or `false` removes it. |
| `innerHTML`, `outerHTML` | Ignored. Set HTML you trust in a [ref](#refs). |

- Write `class` and `for`, as in HTML. `className` and `htmlFor` aren't translated.
- A prop no longer passed is removed.
- `aria-*` values are strings: `aria-expanded={String(open)}`, since `false` would remove the attribute.
- `value` and `checked` are set after the children and other props, so a `<select>` has its options and a range input its
  `min` and `max` first.

**Don't spread data you don't control** (`<a {...link} />` with `link` from a server). It chooses which props exist,
not only their values: a `javascript:` `href`, a `style` that covers the page, or an attribute the browser runs as
script. Pass the fields you want by name: `<a href={link.url}>{link.label}</a>`. (Background:
[spread safety](../design/spread-safety.md).)

## Events

```jsx
<button onclick={save}>Save</button>
<input oninput={e => { s.text = e.currentTarget.value; }} onkeydown={e => e.key === 'Enter' && submit()} />
```

- A prop starting with `on` is a listener. The rest of the name is lowercased (`onClick` works), but the names are the
  browser's: `ondblclick`, not `onDoubleClick`. `oninput` fires on every keystroke, `onchange` when a field is
  committed.
- Handlers get the browser's own event. There are no synthetic events and no delegation.
- Inline arrow functions are fine: kyvo adds one listener per event per element and swaps the handler behind it.
- `null`, or leaving the prop out, disables the handler.

For `window`, `document` or anything outside the component, use [`listen`](../reference/helpers.md#listen).

## Styles

```jsx
<div style="display: grid; gap: 8px" />
<div style={{ top: y + 'px', backgroundColor: color, '--accent': accent }} />
```

- **Numbers need units:** `top: 40` is ignored; write `'40px'`. A development build throws on a value the browser
  ignores or a property name it doesn't know.
- An object is compared key by key: changed keys are written, removed keys cleared. A string replaces the whole
  attribute.
- Names are the DOM's camelCase ones; custom properties (`--accent`) work.

For classes, stylesheets and CSS Modules, see [Styling](styling.md).

## Refs

A `ref` prop is a function that receives the element. Keep the element in a [`ref(init)`](../reference/core.md#refinit-key)
object, per-instance storage that never renders:

```jsx
import { effect, ref } from './kyvo/core.js';

function Search(props) {
  const r = ref(() => ({}));
  // refs run before effects, so r.input is set
  effect(() => r.input.focus());
  return <input ref={el => { r.input = el; }} type="search" />;
}
```

- It's called **after the render is on the page**, before any effect, once when the element is created and with
  `null` when it's removed.
- It's **not** called again on later renders, so an inline arrow is fine. To start over, give the element a new `key`.
- There are no ref objects like React's `{ current }`: keep the element on the object `ref(init)` returns.
- On a component, `ref` is an ordinary prop kyvo never calls.

## SVG

Elements inside an `<svg>` are created in the SVG namespace and their props are set as attributes, spelled as SVG spells
them:

```jsx
<svg viewBox="0 0 100 20" width="100" height="20">
  <polyline points={points} fill="none" stroke="currentColor" stroke-width="2" />
</svg>
```

Inside a `<foreignObject>` you're back to HTML.

## Conditionals and text

`{cond && <X />}` renders an empty text node when `cond` is false, which holds the position so later siblings keep
their state. Strings and numbers become text nodes, written only when the text changes. Keys and lists are covered in
[Lists and keys](lists-and-keys.md).
