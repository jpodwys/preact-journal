# `h`: how JSX works

```js
h(type, props, ...children) → vnode
```

You do not need to learn `h`. It is the function JSX compiles to: `<div class="a">hi</div>` becomes
`h('div', { class: 'a' }, 'hi')`. The build adds `import { h }` to each file that uses JSX
([Getting started](../getting-started.md#2-configure-the-build)), so you never write it. This page is for the curious, and
for code that builds elements without JSX.

## Parameters

- **`type`**: a tag name (`'div'`, `'svg'`, `'my-element'`) or a component function `(props, ctx) => result`.
- **`props`**: an object, or `null`. It is copied, never modified.
- **`children`**: any number of children: elements, strings, numbers, `null`, `undefined`, booleans, and arrays of
  these, nested to any depth.

## Returns

A vnode: `{ type, props, key }`, where `props` is a copy of the given props plus `children`, and `key` is `props.key`
(`undefined` when there is none). `props.key` is also left in `props`.

A vnode also carries a private marker symbol. Only objects built by `h` are ever rendered as elements, so data that
happens to have the same shape (parsed JSON, say) can never be rendered as markup.

## Children

`props.children` is always a flat array:

- Nested arrays are flattened.
- `null`, `undefined`, `true` and `false` become `''`, an empty text node. This keeps the child's position, so
  `{cond && <X />}` occupies one slot whether or not it renders, and the siblings after it keep matching their previous
  nodes.
- `0` and other numbers are kept.
- Any other object that `h` did not build is dropped, rendering `''`.

## Development checks

- An object that is not a vnode (a `Date`, a plain object, a `Map`) as a child throws:
  `h(): Date was passed as a child of <p>; objects are not rendered. Pass a string, a number or an element.`
- A function as a child of an *element* throws (it would be drawn as its source text):
  `h(): a function was passed as a child of <div>; call it, or pass it as a prop.`
  A function child of a *component* is allowed, for render props.

## Example

```js
h('ul', { class: 'list' }, items.map(i => h('li', { key: i.id }, i.name)));
// same as <ul class="list">{items.map(i => <li key={i.id}>{i.name}</li>)}</ul>
```

There is no fragment factory: kyvo has no fragments.

See also: [Components](../concepts/components.md#children) · [Elements and the diff](elements.md)
