# Forms and editable text

## Controlled inputs

Keep the value in state and render it back:

```jsx
function NameField(props, ctx) {
  const s = ctx.state({ name: '' });
  return <input value={s.name} oninput={e => { s.name = e.currentTarget.value; }} />;
}
```

kyvo compares `value` with the value **it rendered last time**, not with what is in the input. Two consequences:

- **Unrelated re-renders never disturb typing.** Something else in the app can re-render a hundred times while the user
  types; the input is only written when the value you render changes.
- **Inputs are not forced back to their value.** If a handler rejects a keystroke and leaves the state unchanged, the
  rendered value has not changed, so kyvo does not write it, and the rejected character stays on screen. To undo the
  user's edit, set the input directly:

  ```jsx
  oninput={e => {
    const v = e.currentTarget.value.replace(/\D/g, '');   // digits only
    s.digits = v;
    e.currentTarget.value = v;                              // put the cleaned value back
  }}
  ```

## Uncontrolled inputs

If nothing but the user ever sets a field, leave `value` out and read the element when you need it, from the event or a
ref. A search box that only reports what was typed is a good fit:

```jsx
<input type="search" oninput={e => { app.query = e.currentTarget.value; }} />
```

## Checkboxes, radios and selects

```jsx
<input type="checkbox" checked={s.agree} onchange={e => { s.agree = e.currentTarget.checked; }} />

<select value={s.size} onchange={e => { s.size = e.currentTarget.value; }}>
  <option value="s">Small</option>
  <option value="m">Medium</option>
</select>

<input type="range" min="0" max="200" value={s.volume} oninput={e => { s.volume = +e.currentTarget.value; }} />
```

`value` and `checked` are applied after an element's children and other attributes, so a `<select>` finds its options
and a range input knows its `min` and `max` before its value is set.

## Submitting

Handle `onsubmit` on the form and call `e.preventDefault()`. A `<button>` inside a form submits it by default, and so
does Enter in a text field.

```jsx
function Signup(props, ctx) {
  const s = ctx.state({ email: '', busy: false, error: null });
  const errors = () => (/.+@.+/.test(s.email) ? [] : ['Enter an email address']);

  const submit = async e => {
    e.preventDefault();
    if (errors().length || s.busy) return;
    Object.assign(s, { busy: true, error: null });
    try { await api.signup(s.email); props.onDone(); }
    catch (err) { s.error = err.message; }
    finally { s.busy = false; }
  };

  return (
    <form onsubmit={submit}>
      <input type="email" value={s.email} oninput={e => { s.email = e.currentTarget.value; }} />
      <button disabled={s.busy}>Sign up</button>
      {s.error && <p role="alert">{s.error}</p>}
    </form>
  );
}
```

Validation is a function (`errors()`), called inside the handler too: a value computed during render could be a
keystroke behind when the submit arrives.

## Debouncing input

To wait until the user pauses, wrap the handler with [`debounced`](../reference/helpers.md#debounced):

```jsx
const search = debounced(ctx, e => { app.query = e.target.value; }, 200);
<input type="search" oninput={search} />
```

Use `e.target` in a debounced handler: by the time it runs, the browser has cleared `e.currentTarget`.

## Autosave

`debounced` never drops a pending call: if the component is removed before the timer fires, the call runs
immediately. That makes it safe for saving drafts. Give each item its own key so switching items never lets one item's
save replace another's:

```jsx
function NoteEditor({ note }, ctx) {
  const save = debounced(ctx, (id, text) => saveNote(id, text), 500, String(note.id));
  return <textarea value={note.text} oninput={e => save(note.id, e.currentTarget.value)} />;
}
```

## Editable text (`contenteditable`)

A `contenteditable` element holds text the user is changing, so kyvo should render it from a value that changes only
when *you* change it, not on every keystroke:

```jsx
function Entry({ entry }, ctx) {
  const s = ctx.state({ id: undefined, text: '' });
  if (s.id !== entry.id) Object.assign(s, { id: entry.id, text: entry.text });   // seed when the entry changes
  const save = debounced(ctx, (id, text) => updateEntry(id, text), 500, String(entry.id));

  return (
    <div key={entry.id} contenteditable="true" oninput={e => save(entry.id, e.currentTarget.innerText)}>
      {s.text}
    </div>
  );
}
```

- The rendered text (`s.text`) changes only when the entry changes, so kyvo never overwrites what is being typed.
- Keying the element by the entry id gives each entry a fresh element, so the browser's edit history and cursor never
  carry over from another entry.
- kyvo tolerates the browser rearranging the text nodes inside the element while the user types.

Examples: the gallery's [text input](../../examples/gallery/src/scenarios/text-input.js),
[settings form](../../examples/gallery/src/scenarios/settings.js), [sign-up form](../../examples/gallery/src/scenarios/signup.js)
and [autosaving notes](../../examples/gallery/src/scenarios/notes.js). The journal's editor is the `contenteditable`
pattern above: [`components/entry`](../../../../components/entry/index.js).
