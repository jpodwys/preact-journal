// The app's state and actions. The sheet is a big mutable object outside any store; `rev` is how kyvo hears
// that it changed. Everything else on screen is in `app`.
import { store } from '../../../core.js';
import { createSheet } from './sheet.js';
import { seed } from './seed.js';
import { saveEdit, loadEdits, forgetEdits } from './persist.js';

export const ROW_H = 24, COL_W = 88, HEAD_H = 24, GUTTER_W = 48;

export const app = store({
  row: 0, col: 0,                      // the active cell
  editing: '',                         // '', 'cell' or 'bar'
  draft: '',                           // the text being edited
  top: 0, left: 0, width: 0, height: 0,  // the grid's scroll position and size
  rev: 0,                              // bumped when the sheet changes
  note: ''
});

export let sheet;
// The sheet, for a component to read: reading `rev` with it is what ties the component to the sheet's changes.
export const shown = () => (app.rev, sheet);
// Elements the actions need. They are all mounted for as long as the app is, so none of them can go stale.
export const els = {};

export function init({ rows, cols, memo }) {
  sheet = createSheet(rows, cols);
  sheet.memo = memo;
  const start = performance.now();
  sheet.load(seed(rows, cols));
  sheet.setMany(loadEdits().filter(([id]) => id < rows * cols));
  app.note = `${(rows * cols).toLocaleString('en-US')} cells, ${sheet.formulaCount().toLocaleString('en-US')} formulas, loaded in ${Math.round(performance.now() - start)} ms`;
}

export const activeId = () => sheet.id(app.row, app.col);

export function write(id, text) {
  if (sheet.raw(id) === text) return;
  sheet.set(id, text);
  saveEdit(id, text);
  app.rev++;
  app.note = sheet.memo
    ? `Recalculated ${sheet.last.cells.length.toLocaleString('en-US')} cells in ${sheet.last.ms.toFixed(1)} ms`
    : 'Memo off: values are worked out on every render';
}

// ---------------------------------------------------------------- moving
const clamp = (v, max) => Math.max(0, Math.min(max, v));

// Scrolls the active cell into view, clear of the sticky headers. The new position goes into the store here rather
// than waiting for the scroll event, so the render that moves the selection already has the right cells.
export function reveal() {
  const el = els.grid, x = app.col * COL_W, y = app.row * ROW_H;
  const w = el.clientWidth - GUTTER_W, h = el.clientHeight - HEAD_H;
  if (y < el.scrollTop) el.scrollTop = y;
  else if (y + ROW_H > el.scrollTop + h) el.scrollTop = y + ROW_H - h;
  if (x < el.scrollLeft) el.scrollLeft = x;
  else if (x + COL_W > el.scrollLeft + w) el.scrollLeft = x + COL_W - w;
  app.top = el.scrollTop;
  app.left = el.scrollLeft;
}

export function select(row, col) {
  app.row = clamp(row, sheet.rows - 1);
  app.col = clamp(col, sheet.cols - 1);
  reveal();
}

// ---------------------------------------------------------------- editing
export const focusGrid = () => els.grid.focus({ preventScroll: true });

// kyvo compares an input's `value` with what it rendered last, not with what the input holds, so text typed and
// discarded between two frames would stay on screen. These two inputs are therefore also set directly.
function showText() {
  els.editor.value = app.draft;
  els.bar.value = app.editing ? app.draft : sheet.raw(activeId());
}

// Puts the keyboard in the cell editor. The editor is always mounted, so this works inside the event that asked for
// it: the next keystroke lands in it even though the screen has not been re-rendered yet.
export function startEdit(text) {
  app.editing = 'cell';
  app.draft = text;
  reveal();
  showText();
  els.editor.focus({ preventScroll: true });
  els.editor.setSelectionRange(text.length, text.length);
}

export function commit() {
  if (!app.editing) return;
  const text = app.draft;
  app.editing = '';
  app.draft = '';
  write(activeId(), text);
  showText();
}

export function cancel() {
  app.editing = '';
  app.draft = '';
  showText();
}

// ---------------------------------------------------------------- the demo buttons
const bump = (row, col) => write(sheet.id(row, col), String((Number(sheet.raw(sheet.id(row, col))) || 0) + 1));

export const cascades = {
  chain: () => bump(0, 0),
  fanOut: () => bump(0, 1),
  ranges: () => bump(0, 6),
  cycle: () => write(0, sheet.raw(0)[0] === '=' ? '1' : `=A${sheet.rows}`)
};

export function setMemo(on) {
  sheet.memo = on;
  app.rev++;
  app.note = on ? 'Memo on' : 'Memo off: values are worked out on every render';
}

export function reset() {
  forgetEdits();
  cancel();
  sheet.load(seed(sheet.rows, sheet.cols));
  app.rev++;
  app.note = 'Back to the seed data';
}
