# Elements and the diff

How kyvo turns a vnode for an element into DOM, and how it updates it.

## The rule behind everything else

**The DOM is written only when the virtual tree changes.** Text, attributes and properties (including `value` and
`checked`) are compared with the previous vnode, never with the live DOM. So:

- text typed into an input or a `contenteditable` element is left alone by unrelated renders, and replaced only when
  the value kyvo renders for it changes;
- a change made to the DOM by something else stays until kyvo's own value for it changes.

## Props

For each prop, in this order of precedence:

| Prop | What kyvo does |
|---|---|
| `children`, `key`, `ref` | Not set on the element (see below). |
| `innerHTML`, `outerHTML` | Ignored. Set trusted HTML through a ref. |
| `on*` | An event listener (see [Events](#events)). |
| `style` | See [Style](#style). |
| a name the element has as a DOM property (`value`, `checked`, `disabled`, `href`, `id`, `hidden`, `tabIndex`, ...), outside SVG, except `list` and `form` | Sets the property. `null`, `undefined` or `false` sets it to `''` and removes the attribute. |
| anything else (`class`, `for`, `aria-*`, `data-*`, custom attributes, `list`, `form`, every SVG attribute) | `setAttribute`. `true` sets an empty value; `null`, `undefined` or `false` removes it. |

- A prop present last render and missing now is removed as if set to `null`.
- `value` and `checked` are applied **after** the element's children and its other props, so a `<select>` has its
  options and a range input its `min` and `max` when the value is set.
- `list` and `form` are always attributes, because their DOM properties are read-only.
- Names are not translated: write `class` and `for`, not `className` and `htmlFor`.

## Events

- A prop whose name starts with `on` is an event. The rest of the name is lowercased to give the event type, so
  `onclick` and `onClick` both listen for `click`, and `onmy-event` listens for `my-event`.
- kyvo adds **one listener per event type per element**, once, and keeps the current handler in a table behind it.
  Changing the handler (including a new inline function every render) replaces it; it is never added twice.
- A `null` or missing handler does nothing when the event fires.
- The handler receives the browser's event. There are no synthetic events, and no delegation.

## Style

- **A string** sets the whole `style` attribute (`cssText`).
- **An object** is compared key by key with the previous object: changed keys are written, keys no longer present are
  cleared. Switching between a string and an object, or from no style, starts from scratch.
- Values are used as they are: numbers are **not** given units. Keys are DOM style names (`backgroundColor`); names
  starting with `-` (custom properties such as `--accent`) go through `setProperty`.
- `null` or `undefined` for a key clears it.
- **Development builds** throw when the browser does not know a property name, and when it reads back a value it was
  given as empty (a number without a unit, an invalid colour). See [Dev errors](errors.md#style-the-browser-does-not-know-the-property).

## Refs

`ref={el => ...}`, a callback:

- Called with the element **after the commit**, when the element is attached, before any effect runs.
- Called once when the element is created, and with `null` when it is removed (the ref function from the last render
  is the one called).
- **Not** called when the function changes on an existing element, so inline functions are fine.
- A ref added to an existing element (none before) is called with the element; a ref taken off one is called with
  `null`.
- Only callback refs exist; there are no ref objects.
- On a component, `ref` is an ordinary prop.

## Children and keys

- Each child is matched to a previous child by **key**. An unkeyed child's key is its position (counted after arrays
  are flattened and empty children turned into `''`).
- Keys are strings or numbers, compared by identity: `1` and `'1'` are different keys, and `0` is valid. A missing,
  `null` and `undefined` key all mean "no key". (Avoid string keys of the form `'#3'`, which kyvo uses internally for
  positions.)
- **A node is kept** only if both its type and its key match. Otherwise the old one is removed (cleanups run) and a new
  one is created in its place. This applies among an element's children, to a component's result, and at the root.
- Children that are going away are removed before the remaining ones are placed, so removing one child does not move
  its later siblings.
- Kept children are moved into order with `moveBefore` when the browser has it (focus, selection and running CSS
  animations survive), otherwise `insertBefore`. A node already in the right place is not touched.
- **Development builds** throw on a duplicate key among one element's children:
  `duplicate key "3" among one element's children; keys must be unique`.

## Text

Strings and numbers become text nodes. A text node's value is written only when the rendered text changes.

## SVG

An `<svg>` element and everything inside it is created with `createElementNS` in the SVG namespace. Inside SVG, every
prop except events, `style` and `ref` is set with `setAttribute`.

## Nodes kyvo did not create

- An element rendered **with no children** is never looked inside: a library can fill it freely.
- Nodes added beside kyvo's own children stay (they may shift as kyvo places its own).
- An element of kyvo's that something else moved elsewhere stays there, is still updated, and is removed from there.
- A node of kyvo's that something else took out of the page (a `contenteditable` edit, say) stays out; kyvo does not put
  it back.
- Attributes something else added stay until kyvo's own value for that attribute changes. Then `class` and a `style`
  string are set as a whole (losing the additions); a `style` object writes only its own keys.
- Existing children of the [`render`](render.md) host are left alone.

## Not supported

Fragments, portals, `dangerouslySetInnerHTML`, `className`/`htmlFor` aliases, object refs, synthetic events, automatic
units on numbers. See [Not included](not-included.md).

See also: [Elements guide](../guides/elements.md) · [Lists and keys](../guides/lists-and-keys.md)
