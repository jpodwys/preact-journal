# Elements

JSX for elements is close to HTML. kyvo sets each prop the way the browser expects it, attaches events by their
browser names, and never touches anything that did not change since the last render.

## Attributes and properties

```jsx
<a class="link" href={url} target="_blank" aria-label="Open">...</a>
<input type="checkbox" checked={done} disabled={locked} />
<label for="email">Email</label>
```

For each prop, kyvo sets the element's DOM **property** if it has one (`value`, `checked`, `disabled`, `href`, `id`,
`hidden`, ...) and an **attribute** otherwise (`class`, `for`, `aria-*`, `data-*`, custom attributes, and
everything in SVG).

- Write `class` and `for`, as in HTML. `className` and `htmlFor` are not translated.
- `null`, `undefined` and `false` remove the attribute. `true` on an attribute sets it with an empty value.
- A prop that is no longer passed is removed.
- `aria-*` values are strings: write `aria-expanded={String(open)}`, since `false` would remove the attribute.
- `innerHTML` and `outerHTML` are ignored, so data that ends up in props cannot inject markup. To set HTML you trust,
  use a [ref](#refs): `ref={el => { if (el) el.innerHTML = trusted; }}`.

**Do not spread data you do not control** onto an element (`<a {...link} />` with `link` from a server). It chooses
which props exist, not only their values: it can set `href` to a `javascript:` URL, set `style` to cover the page, or
name an attribute the browser runs as script. Pass the fields you want by name:

```jsx
<a href={link.url} title={link.title}>{link.label}</a>
```

[Spread safety](../design/spread-safety.md) has the details and a proposal.

## Events

```jsx
<button onclick={save}>Save</button>
<input oninput={e => { s.text = e.currentTarget.value; }} onkeydown={e => e.key === 'Enter' && submit()} />
```

- Any prop starting with `on` is an event listener. The name is lowercased, so `onclick` and `onClick` both work, but
  the event names are the browser's own: `ondblclick`, not `onDoubleClick`; `oninput` fires on every keystroke,
  `onchange` when a field is committed.
- Handlers receive the browser's own event. There are no synthetic events.
- An inline arrow function is fine. kyvo installs one listener per event name per element and swaps the handler behind
  it, so a new function on every render costs a property write, not a remove and add.
- `null` (or leaving the prop out) disables the handler.

For listeners on `window`, `document` or anything outside the component, use [`listen`](../reference/listen.md).

## Styles

`style` is a string or an object:

```jsx
<div style="display: grid; gap: 8px" />
<div style={{ top: y + 'px', backgroundColor: color, '--accent': accent }} />
```

- **Numbers need units.** Values are passed to the browser as they are, so `top: 40` is ignored. Write `'40px'`. A
  development build throws when the browser ignores a value (a missing unit, an invalid colour) or does not know a
  property name (a typo).
- Property names are the DOM's camelCase ones (`backgroundColor`). Custom properties (`--accent`) work too.
- An object is compared key by key with the previous render: only changed keys are written, removed keys are cleared.
  A string replaces the whole `style` attribute.

## Refs

A `ref` is a function that receives the element:

```jsx
<input ref={el => { ctx.input = el; }} />
```

- It is called **after the render is on the page**, so `el.focus()` and measuring work, and before any effect runs.
- It is called once when the element is created, and once with `null` when it is removed. It is **not** called again on
  later renders, even though an inline arrow is a new function every time.
- Swapping one ref function for another on the same element does nothing. To start over, give the element a new `key`.
- There are no ref objects. Keep the element on `ctx` (`ctx.input = el`); it persists and never causes a render.
- On a component, `ref` is an ordinary prop that kyvo never calls. Forward it to an element if you like:
  `const Field = props => <input ref={props.ref} />`.

```jsx
function Search(props, ctx) {
  ctx.effect(() => ctx.input.focus());               // refs have run before effects, so ctx.input is set
  return <input ref={el => { ctx.input = el; }} type="search" />;
}
```

## SVG

SVG works inline. Elements inside an `<svg>` are created in the SVG namespace automatically, and their props are set as
attributes:

```jsx
<svg viewBox="0 0 100 20" width="100" height="20">
  <polyline points={points} fill="none" stroke="currentColor" stroke-width="2" />
</svg>
```

Write attribute names as SVG spells them (`viewBox`, `stroke-width`).

## What kyvo leaves alone

kyvo compares each render with **its own previous render**, never with the live page. Text and attributes are written
only when the value kyvo renders changes. This matters because the app re-renders constantly:

- **Typing is safe.** Text typed into an input or a `contenteditable` element is not overwritten by an unrelated
  re-render. It is replaced only when the value you render changes.
- **Focus, selection and scroll position survive** re-renders, and, in browsers with `moveBefore`, an element moving
  within its parent.
- **Nodes kyvo did not create are left in place.** A library can add children beside kyvo's, or move an element
  somewhere else; kyvo keeps updating the element where it is. An element rendered with no children is never looked
  inside at all. See [Other libraries' widgets](other-libraries.md).

The flip side: if something else changes an attribute kyvo set, kyvo will not notice, and puts its own value back only
when that value next changes.

## Conditionals

```jsx
{loading && <Spinner />}
{error ? <Error error={error} /> : <Results items={items} />}
```

A condition that is false renders an empty text node in its place. It holds the position, so the siblings after it keep
matching their previous selves and keep their state.

Related: [Elements and the diff reference](../reference/elements.md) · [Lists and keys](lists-and-keys.md) ·
[Forms](forms.md)
