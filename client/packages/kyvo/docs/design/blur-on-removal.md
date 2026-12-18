# `blur` as an element is removed (if you ever want it gone)

> Written when components took a `ctx` argument (`ctx.state`, `ctx.effect`); those are now the imported `state` and `effect`, and `ref` replaced fields on ctx.

**Status: not adopted.** The fix below was tried on a copy of `core.js`, then left out. Measured in December 2026.

## The gap

Chromium fires `blur` on a focused input as kyvo removes it, and the handler still runs. Other browsers may not. A field
that saves on `blur` and cancels on Escape therefore saves what Escape just cancelled:

```jsx
const save = () => { rename(s.draft); s.editing = false; };
const keydown = e => { if (e.key === 'Escape') s.editing = false; };   // the render removes the input: blur, save()
```

The tasks example had this bug. Today the fix belongs in the component: `save` returns early when the edit is already
over, as in [Editing in place](../guides/forms.md#editing-in-place).

```jsx
const save = () => { if (!s.editing) return; rename(s.draft); s.editing = false; };
```

React ignores events fired while it is changing the DOM, so the same component written in React has no such bug.

## The fix in kyvo

Drop an element's handlers as it is removed. In `core.js`, at the top of `unmount`:

```js
function unmount(i) {
  // no handlers while leaving: Chromium fires blur as a focused element is removed, other browsers may not
  const l = i._dom?._l;
  for (const e in l) l[e] = 0;
  ...
```

And in `test/renderer.spec.js`:

```js
describe('events while an element is removed', () => {
  it('a focused input that is removed does not run its blur handler', () => {
    let blurs = 0;
    const view = on => <div>{on ? <input id="gone" onblur={() => blurs++} /> : null}</div>;
    const host = mount(view(true));
    host.querySelector('#gone').focus();
    render(view(false), host);
    expect(blurs).to.equal(0);
  });
});
```

## Cost and limits

| Minified, brotli | Today | With the fix |
|---|---|---|
| Core | 1,744 B | 1,756 B |
| Core, `_` names mangled | 1,716 B | 1,733 B |

With the fix, kyvo's specs passed, and the tasks example cancelled on Escape without its own guard (checked in Chrome
only).

- A focused input that is **moved**, as when a list reorders in a browser without `Element.moveBefore`, is not removed,
  so it is not covered.
- A `focusout` handler on an ancestor that stays still runs: only the removed elements' own handlers are dropped.
- Code that relies on Chromium's `blur` to save an edit as its field goes away would stop saving. Save from an effect's
  cleanup instead, as [Editing in place](../guides/forms.md#editing-in-place) does.
