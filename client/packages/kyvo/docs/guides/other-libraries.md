# Other libraries' widgets

Maps, charts, rich text editors and similar libraries want to own a piece of the DOM. kyvo makes that easy because it
only ever compares a render with its own previous render; it never reads the page back. An element that kyvo rendered
with no children is never looked inside, so a library can fill it however it likes.

## The pattern

1. Render an element with no children, and take it with a ref.
2. Create the library in an effect with no restart list; destroy it in the cleanup.
3. Pass prop changes in with a second effect that lists them.

```jsx
import { effect, ref } from './kyvo/core.js';

function Map(props) {
  const r = ref(() => ({}));
  effect(() => {
    // props.onMove: always current
    r.map = createMap(r.el, { onMove: center => props.onMove(center) });
    return () => r.map.destroy();
  });
  effect(() => r.map.setCenter(props.center), [props.center]);

  return <div class="map" ref={el => { r.el = el; }} />;
}
```

- Refs run before effects, so `r.el` is set when the first effect runs. Effects run in order, so `r.map` exists
  when the second one does.
- On the first render both effects run: the second sets the initial center. After that, only a changed `center`
  re-runs it.
- The library's callbacks read `props.x`, so they always reach the current handlers without re-creating the widget.

## Ownership

- **Nodes the library adds** inside the element, or beside kyvo's own children, stay, and stay where they are unless kyvo's own children
  change places. Children that the library puts in another order are put back at the next render (with `MEMO`, the next one that renders that element again).
- **An element the library moves elsewhere** (a tooltip moved to `<body>`) stays where it was put, keeps being updated,
  and is removed from there when kyvo removes it.
- **Attributes the library adds** stay until kyvo's own value for that attribute changes. Then kyvo writes its value:
  a `class` is set as a whole, so classes the library added are lost, and so is a `style` *string*. A `style` *object*
  writes only the keys it names.

If a library adds classes to the element you render, either give it an inner element of its own, or keep your `class`
constant.

## Other frameworks

A component from another UI framework can be mounted the same way: render an empty element, mount the foreign component
into it in an effect, pass prop changes through its own API, and unmount it in the cleanup.

## Web components

Custom elements work as ordinary elements: `<my-widget some-attr="x" onmy-event={handler} />`. kyvo sets a property when
the element has one, and an attribute otherwise. A custom element that's not yet defined has no properties, so its props
are set as attributes until it is.

Example: the gallery's [another library](../../examples/gallery/src/scenarios/widget/index.js) scenario, which wraps a
slider kyvo doesn't own. See also [What kyvo leaves alone](elements.md#what-kyvo-leaves-alone).
