// Saves what the user typed (not the seed) to localStorage, half a second after the last change, so that typing
// and editing never wait for storage. A plain timer rather than kyvo's debounced(): saving belongs to no component.
const KEY = 'kyvo-spreadsheet';
let edits = {}, timer = 0;

export function loadEdits() {
  try { edits = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { edits = {}; }
  return Object.entries(edits).map(([id, text]) => [+id, String(text)]);
}

function flush() {
  if (!timer) return;
  clearTimeout(timer);
  timer = 0;
  try { localStorage.setItem(KEY, JSON.stringify(edits)); } catch (e) {}
}

export function saveEdit(id, text) {
  edits[id] = text;
  clearTimeout(timer);
  timer = setTimeout(flush, 500);
}

export function forgetEdits() {
  edits = {};
  clearTimeout(timer);
  timer = 0;
  try { localStorage.removeItem(KEY); } catch (e) {}
}

addEventListener('pagehide', flush);
