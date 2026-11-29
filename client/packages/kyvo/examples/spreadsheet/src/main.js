// Options come from the URL, e.g. index.html?memo=0&rows=2000  (components=0 draws cells without a component each;
// the seed needs at least 16 columns).
import { h, render } from '../../../core.js';
import { App } from './app.js';
import * as state from './state.js';

const q = new URLSearchParams(location.search);
const number = (key, fallback) => (q.has(key) ? +q.get(key) : fallback);

state.init({ rows: number('rows', 10000), cols: number('cols', 100), memo: number('memo', 1) });
render(<App components={number('components', 1)} />, document.getElementById('app'));
// for the tests and measure.js
window.__spreadsheet = state;
