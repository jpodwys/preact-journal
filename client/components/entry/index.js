import { effect, ref } from '../../packages/kyvo/core';
import { debounced } from '../../packages/kyvo/helpers';
import Icon from '../icon';
import { app, viewEntries, selected } from '../../js/app-state';
import { createEntry, updateEntry, shiftEntry } from '../../js/actions/entry-actions';

// A module-level (stable) ref runs only when the element is created, which is
// exactly when a new entry should take focus (the element is keyed by entry id).
const focusIfNew = el => { if(el && app.view === '/new') el.focus(); };

// Everything is read when the input happens, not when the save runs: by then the page may be gone (so not the DOM), and a
// new entry may have its server id (so the entry itself is looked up again).
const save = ({ entry, property, date, text }) => {
  const current = app.entries.find(e => e.id === entry.id || e.clientId === entry.id);
  if(!current || current.deleted) return;
  if(current.newEntry) return createEntry({ ...current, date, text });
  // If it was new when typed, its POST has returned since, and may have carried neither field as it is now.
  const values = { date: date.trim(), text: text.trim() };
  (entry.newEntry ? ['date', 'text'] : [property]).forEach(p => updateEntry(current.id, p, values[p]));
};

const read = id => document.getElementById(id).innerText;

// A new entry getting its server id is not a change of entry: its page (caret, typing) is not rebuilt.
const pageKey = entry => entry.clientId || entry.id;

// One entry. The pages beside the one on screen are inert, and have no ids, until they are swiped to.
const Page = ({ entry, index, offset }) => {
  const active = !offset;
  // Local copy of the text, so re-renders never touch what the user is typing.
  const s = ref(() => ({}));
  // Until it is on screen, a page follows the store, unless what was typed in it is still to be saved. The text is also the
  // key, so new text gets new elements: the browser may have changed the nodes in the old ones.
  if(!(active && s.active) && !s.unsaved) Object.assign(s, entry);
  s.active = active;
  // Runs at once if the page goes away first (debounced never drops a call).
  const upsert = debounced(edit => { s.unsaved = false; save(edit); }, 500);
  const onInput = e => {
    s.unsaved = true;
    upsert({ entry, property: e.target.id === 'ed' ? 'date' : 'text', date: read('ed'), text: read('et') });
  };
  return (
    <div class="page" inert={!active} style={{ left: offset + '00%' }}>
      <div class="entry-header nav-set dark-fill">
        {app.view !== '/new' &&
          <Icon
            icon="left"
            onclick={() => shiftEntry(-1)}
            class={index > 0 ? '' : 'hidden'}
            role="button"
            aria-label="Previous entry"/>
        }
        <h1
          id={active && 'ed'}
          key={s.date}
          contenteditable
          oninput={onInput}
          class="entry-date">
          {s.date}
        </h1>
        {app.view !== '/new' &&
          <Icon
            icon="left"
            onclick={() => shiftEntry(1)}
            class={index < viewEntries().length - 1 ? 'rotate180' : 'hidden'}
            role="button"
            aria-label="Next entry"/>
        }
      </div>
      <div
        id={active && 'et'}
        key={s.text}
        contenteditable="plaintext-only"
        class="entry-text"
        oninput={onInput}
        ref={focusIfNew}>
        {s.text}
      </div>
    </div>
  );
};

// The entry on screen, with its neighbours in the list to either side. The row follows the finger, and on release an animation
// takes it the rest of the way at the finger's speed.
//
// These are for one swipe, and only one entry is ever open, so they are not kept per instance.
let row, slide, held, from, start, last, time, speed, offset;

export default () => {
  const [entry, index] = selected();
  const near = by => by ? app.view === '/entry' && viewEntries()[index + by] : entry;

  // From `x` pixels off to its place. The curve sets off at 1.7 times its average speed, so this is never slower than the finger.
  const settle = x => {
    row.style.translate = '';
    if(x && !matchMedia('(prefers-reduced-motion:reduce)').matches) slide = row.animate(
      { translate: [x + 'px', '0'] },
      { duration: Math.min(220, Math.abs(1.7 * x / speed)), easing: 'ease-out' }
    );
    offset = held = 0;
  };

  // Another entry is on screen, before the browser paints. After a swipe the row is where the finger left it; an arrow goes
  // straight to its entry, to keep up with a key held down.
  effect(() => { row && settle(held ? 0 : offset); }, [entry && pageKey(entry)]);

  const move = e => {
    if(!held) return;
    const x = e.clientX - from;
    if(!offset && Math.abs(x) < 6) return;
    speed = (e.clientX - last) / (e.timeStamp - time || 1);
    ({ clientX: last, timeStamp: time } = e);
    // No further than the neighbour: nothing is drawn beyond it.
    offset = near(-Math.sign(x)) ? Math.max(-innerWidth, Math.min(innerWidth, x)) : x / 3;
    row.style.translate = offset + 'px';
  };

  const down = e => {
    if(e.pointerType === 'mouse' || !e.isPrimary || row.contains(document.activeElement)) return;
    // The row may still be moving: take hold of it where it is.
    start = offset = row.getBoundingClientRect().left;
    slide?.cancel();
    row.style.translate = offset + 'px';
    held = 1;
    from = e.clientX - offset;
    ({ clientX: last, timeStamp: time } = e);
    speed = 0;
  };

  // A flick, or a drag past halfway, moves on. The browser cancels the touch when it turns out to be a vertical scroll.
  const up = e => {
    if(!held) return;
    held = 0;
    if(e.type !== 'pointerup' || e.timeStamp - time > 80) speed = 0;
    const by = -Math.sign(Math.abs(speed) > .2 ? speed : offset !== start && Math.abs(offset) > innerWidth / 2 ? offset : 0);
    if(by && near(by)) {
      offset += by * innerWidth;
      shiftEntry(by);
    } else settle(offset);
  };

  if(!entry) return <h2 class="center-text fade-up">Looks like that doesn't exist!</h2>
  return (
    <div class="pager fade-up" onpointerdown={down} onpointermove={move} onpointerup={up} onpointercancel={up}>
      <div class="row" ref={el => { row = el; }}>
        {[-1, 0, 1].map(by => near(by) && <Page key={pageKey(near(by))} entry={near(by)} index={index + by} offset={by}/>)}
      </div>
    </div>
  );
}
