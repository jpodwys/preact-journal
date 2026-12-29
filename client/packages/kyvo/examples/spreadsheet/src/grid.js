// The grid, virtualized on both axes: only the cells near the viewport exist. Headers are sticky, so they follow a
// scroll at once; cells follow on the next render, which the overscan hides.
//
// Two things stay mounted whatever is scrolled into view: the scroller, which has the keyboard while moving around,
// and one editor placed over the active cell (it doubles as the selection outline). Neither belongs to a cell, so
// scrolling the active cell away destroys nothing that holds focus or unsaved text.
import { effect } from '../../../core.js';
import { colName, isError } from './formula.js';
import { app, sheet, shown, els, select, startEdit, commit, cancel, write, reveal, focusGrid, activeId, ROW_H, COL_W, HEAD_H, GUTTER_W } from './state.js';

const OVER_ROWS = 4, OVER_COLS = 2;

const format = v => {
  if (v === null) return '';
  if (typeof v == 'number') return Number.isInteger(v) ? v : Math.round(v * 100) / 100;
  if (typeof v == 'boolean') return v ? 'TRUE' : 'FALSE';
  return isError(v) ? v.error : v;
};

const cellView = (id, col, v) => (
  <div key={col} class={isError(v) ? 'cell err' : typeof v == 'number' ? 'cell num' : 'cell'} data-id={id} style={`left:${GUTTER_W + col * COL_W}px`}>
    {format(v)}
  </div>
);
// The value is a prop, so with kyvo's MEMO on an edit runs only the cells that show something else.
const Cell = ({ id, col, value }) => cellView(id, col, value);

// `components` off draws the same elements without a component per cell, to measure what the components cost.
const Row = ({ row, c0, c1, components }) => {
  const cells = [], now = shown();
  for (let col = c0; col < c1; col++) {
    const id = now.id(row, col), value = now.value(id);
    cells.push(components ? <Cell key={col} id={id} col={col} value={value} /> : cellView(id, col, value));
  }
  return <div class="row" style={`top:${HEAD_H + row * ROW_H}px`}>{cells}</div>;
};

// ---------------------------------------------------------------- events
const PAGE = () => Math.max(1, Math.floor((els.grid.clientHeight - HEAD_H) / ROW_H) - 1);

// Keys on the grid itself (not in an editor). Everything is read from the store when the key arrives: two keys can
// come before the next render.
function gridKey(e) {
  if (e.target !== els.grid) return;
  const { row, col } = app, jump = e.ctrlKey || e.metaKey;
  const moves = {
    ArrowUp: [jump ? 0 : row - 1, col],
    ArrowDown: [jump ? sheet.rows : row + 1, col],
    ArrowLeft: [row, jump ? 0 : col - 1],
    ArrowRight: [row, jump ? sheet.cols : col + 1],
    PageUp: [row - PAGE(), col],
    PageDown: [row + PAGE(), col],
    Home: [jump ? 0 : row, 0],
    End: [jump ? sheet.rows : row, sheet.cols],
    Enter: [row + (e.shiftKey ? -1 : 1), col],
    Tab: [row, col + (e.shiftKey ? -1 : 1)]
  };
  if (moves[e.key]) { e.preventDefault(); select(...moves[e.key]); }
  else if (e.key === 'F2') { e.preventDefault(); startEdit(sheet.raw(activeId())); }
  else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); write(activeId(), ''); }
  // A printable character starts a fresh edit. The default is not prevented: it types into the editor, now focused.
  else if (e.key.length === 1 && !jump && !e.altKey) startEdit('');
}

// Enter, Tab and Escape end an edit, in either editor.
export function editKey(e) {
  if (e.isComposing) return;
  if (e.key === 'Escape') { e.preventDefault(); cancel(); focusGrid(); }
  else if (e.key === 'Enter' || e.key === 'Tab') {
    e.preventDefault();
    const back = e.shiftKey ? -1 : 1;
    commit();
    select(app.row + (e.key === 'Enter' ? back : 0), app.col + (e.key === 'Tab' ? back : 0));
    focusGrid();
  }
}

function click(e) {
  const id = e.target.dataset.id;
  if (id === undefined) return;
  const row = Math.floor(id / sheet.cols), col = id % sheet.cols;
  const again = row === app.row && col === app.col;
  commit();
  select(row, col);
  focusGrid();
  // a finger has no double click worth relying on: tapping the selected cell edits it
  if (again && e.pointerType === 'touch') startEdit(sheet.raw(+id));
}

function doubleClick(e) {
  if (e.target.dataset.id !== undefined) startEdit(sheet.raw(+e.target.dataset.id));
}

// ---------------------------------------------------------------- the grid
const range = (from, to, fn) => {
  const out = [];
  for (let k = from; k < to; k++) out.push(fn(k));
  return out;
};

export const Grid = ({ components }) => {
  effect(() => {
    const el = els.grid, measure = () => { app.width = el.clientWidth; app.height = el.clientHeight; };
    const watcher = new ResizeObserver(measure);
    watcher.observe(el);
    measure();
    focusGrid();
    return () => watcher.disconnect();
  });
  const { top, left, width, height, row, col, editing } = app;
  const r0 = Math.max(0, Math.floor(top / ROW_H) - OVER_ROWS);
  const r1 = height ? Math.min(sheet.rows, Math.ceil((top + height - HEAD_H) / ROW_H) + OVER_ROWS) : 0;
  const c0 = Math.max(0, Math.floor(left / COL_W) - OVER_COLS);
  const c1 = width ? Math.min(sheet.cols, Math.ceil((left + width - GUTTER_W) / COL_W) + OVER_COLS) : 0;
  const W = GUTTER_W + sheet.cols * COL_W, H = HEAD_H + sheet.rows * ROW_H;
  return (
    <div class="grid" tabindex="0" ref={el => { els.grid = el; }} onkeydown={gridKey}
      onscroll={e => { app.top = e.currentTarget.scrollTop; app.left = e.currentTarget.scrollLeft; }}>
      <div class="canvas" style={`width:${W}px;height:${H}px`} onclick={click} ondblclick={doubleClick}
        onmousedown={e => { if (e.target !== els.editor) e.preventDefault(); }}>
        <div class="colheads">
          <div class="corner" />
          {range(c0, c1, c => <div key={c} class={c === col ? 'colhead on' : 'colhead'} style={`left:${GUTTER_W + c * COL_W}px`}>{colName(c)}</div>)}
        </div>
        <div class="rowheads">
          {range(r0, r1, r => <div key={r} class={r === row ? 'rowhead on' : 'rowhead'} style={`top:${r * ROW_H}px`}>{r + 1}</div>)}
        </div>
        <div class="cells">
          {range(r0, r1, r => <Row key={r} row={r} c0={c0} c1={c1} components={components} />)}
        </div>
        <input class={editing ? 'editor editing' : 'editor'} aria-label="Cell editor" tabindex="-1" autocomplete="off" spellcheck="false"
          style={`left:${GUTTER_W + col * COL_W}px;top:${HEAD_H + row * ROW_H}px`}
          value={app.draft} ref={el => { els.editor = el; }}
          oninput={e => { app.editing ||= 'cell'; app.draft = e.target.value; reveal(); }}
          onkeydown={editKey}
          onblur={e => { if (app.editing === 'cell' && e.relatedTarget !== els.bar) commit(); }} />
      </div>
    </div>
  );
};
