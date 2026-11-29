// The screen: demo buttons, the formula bar, the grid and a status line.
import { h } from '../../../core.js';
import { cellName, parseName, isError } from './formula.js';
import { app, sheet, els, select, commit, setMemo, reset, focusGrid, activeId, cascades } from './state.js';
import { Grid, editKey } from './grid.js';

// A button press commits any edit first (the editor loses focus), then hands the keyboard back to the grid.
const Button = ({ name, title, onPress, label }) => <button data-do={name} title={title} onclick={() => { onPress(); focusGrid(); }}>{label}</button>;

const Toolbar = () => (
  <div class="toolbar">
    <Button name="chain" label="Long chain" title="A1 + 1: every cell in column A changes" onPress={cascades.chain} />
    <Button name="fanOut" label="Fan-out" title="B1 + 1: every cell in column C changes" onPress={cascades.fanOut} />
    <Button name="ranges" label="Range sums" title="G1 + 1: the large sums in column D change" onPress={cascades.ranges} />
    <Button name="cycle" label="Cycle" title="Make A1 depend on the end of its own chain, or undo that" onPress={cascades.cycle} />
    <Button name="reset" label="Reset" title="Forget your edits" onPress={reset} />
    <label><input type="checkbox" checked={sheet.memo} onchange={e => { setMemo(e.target.checked); focusGrid(); }} />Memo</label>
  </div>
);

// Type a cell name and press Enter to go there. Its value is only re-set when the active cell changes.
const NameBox = () => (
  <input class="namebox" aria-label="Cell name" value={cellName(app.row, app.col)} onfocus={e => e.target.select()}
    onkeydown={e => {
      if (e.key !== 'Enter' && e.key !== 'Escape') return;
      const to = e.key === 'Enter' && parseName(e.target.value.trim());
      if (to) select(to.row, to.col);
      e.target.value = cellName(app.row, app.col);
      focusGrid();
    }} />
);

const FormulaBar = () => {
  const value = sheet.value(activeId());
  return (
    <div class="formulabar">
      <NameBox />
      <span class="fx">fx</span>
      <input class="bar" aria-label="Formula" autocomplete="off" spellcheck="false"
        ref={el => { els.bar = el; }}
        value={app.editing ? app.draft : sheet.raw(activeId())}
        onfocus={e => { if (!app.editing) app.draft = e.target.value = sheet.raw(activeId()); app.editing = 'bar'; }}
        oninput={e => { app.draft = e.target.value; }}
        onkeydown={editKey}
        onblur={e => { if (app.editing === 'bar' && e.relatedTarget !== els.editor) commit(); }} />
      <span class={isError(value) ? 'problem' : 'problem none'} role="status">
        {isError(value) ? value.error + (value.error === '#CYCLE!' ? ' circular reference' : '') : ''}
      </span>
    </div>
  );
};

export const App = ({ components }) => {
  sheet.newPass();
  return (
    <div class="sheet">
      <Toolbar />
      <FormulaBar />
      <Grid components={components} />
      <div class="status">{app.note}</div>
    </div>
  );
};
