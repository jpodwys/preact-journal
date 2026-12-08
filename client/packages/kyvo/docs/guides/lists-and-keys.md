# Lists and keys

```jsx
<ul>
  {app.items.map(item => <Item key={item.id} item={item} />)}
</ul>
```

When a list changes, kyvo has to decide which new child is which old one, so it can keep its DOM node, its state and its
effects. A `key` tells it: children with the same key are the same child. Without a key, a child is matched by its
position.

## Give list items stable keys

Use the item's id, or anything else that belongs to the item and does not change. Not the array index: when an item is
added at the front or removed from the middle, every index after it changes, and a row's editing state, focus and
effects move to the wrong item.

Keys are strings or numbers: `0` is valid, and `1` and `'1'` are different keys. They must be unique among one
element's children; a development build throws on a duplicate. (Avoid string keys like `'#3'`, which kyvo uses for
positions.)

## Lists next to other children

Children are matched after arrays are flattened, so a list and its siblings share one sequence of positions:

```jsx
<div>
  <Header />
  {items.map(i => <Row key={i.id} item={i} />)}
  <Footer />          {/* unkeyed: its position is "after however many rows there are" */}
</div>
```

When the list grows or shrinks, the unkeyed `Footer` is at a different position, so it is matched to a different old
child, and loses its state. Either key it too (`<Footer key="footer" />`), or put the list in its own element:

```jsx
<div>
  <Header />
  <ul>{items.map(i => <Row key={i.id} item={i} />)}</ul>
  <Footer />
</div>
```

Conditional children do not have this problem: `{cond && <X />}` always takes exactly one position, rendered or not.

## Starting over with a key

A changed key always replaces. The old instance is removed (its cleanups run) and a new one starts with fresh state and
effects. This works anywhere, not only in lists: on a single child, on a component's result, and on the root.

```jsx
<Profile key={userId} userId={userId} />
```

When `userId` changes, `Profile` starts over: its loading state resets, its effects run again from scratch, and the
cleanup of the old instance cancels any request still in flight. This is often simpler than resetting state by hand.
See [Fetching data](../concepts/effects.md#fetching-data) for when to use a key and when to use an effect's restart list.

A component can do the same to what it returns:

```jsx
const Detail = ({ id }) => <TaskView key={id} id={id} />;
```

## Long lists

Every rendered row costs a little on every render, so a list of thousands should render only the rows near the screen:
**virtualize** it. kyvo has no virtual list built in; it is a short component ([Performance](performance.md#virtualizing-a-list)
has one). Real ones: the journal's [`virtual-scroll`](../../../../components/virtual-scroll/index.js), the dashboard's
[grid](../../examples/dashboard/src/iter2/grid.js) and the spreadsheet's [two-way grid](../../examples/spreadsheet/src/grid.js).

## Reordering

kyvo moves existing nodes rather than recreating them, and uses the browser's `moveBefore` where available, which keeps
focus, selection and running CSS animations on a moved element. Rows removed from the list are taken out before the
others are placed, so deleting one row does not move the rows after it.

To animate rows out when they leave the list, see [Animations](animations.md). Examples: the gallery's
[todo list](../../examples/gallery/src/scenarios/todos.js) (per-row state) and
[drag to reorder](../../examples/gallery/src/scenarios/reorder.js).
