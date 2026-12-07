// Stands in for a library written without kyvo (a map, a chart, an editor): it is given an element, builds its own
// nodes inside it, and is driven by calling its methods. Nothing in this file knows about kyvo.
let running = 0;
export const slidersRunning = () => running;

export function createSlider(el, { value = 0, onChange }) {
  const track = document.createElement('div'), thumb = document.createElement('div');
  track.className = 'slider-track';
  thumb.className = 'slider-thumb';
  thumb.tabIndex = 0;
  thumb.setAttribute('role', 'slider');
  thumb.setAttribute('aria-label', 'Volume');
  track.appendChild(thumb);
  el.appendChild(track);
  running++;

  const show = () => { thumb.style.left = value + '%'; thumb.setAttribute('aria-valuenow', value); };
  // Moves by the user report back; set() from outside does not.
  const move = v => {
    v = Math.max(0, Math.min(100, Math.round(v)));
    if (v !== value) { value = v; show(); onChange(v); }
  };
  const fromPointer = e => { const r = track.getBoundingClientRect(); move((e.clientX - r.left) / r.width * 100); };
  const onKey = e => {
    const step = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 10, PageDown: -10 }[e.key];
    if (step) { e.preventDefault(); move(value + step); }
  };
  const onDown = e => { track.setPointerCapture?.(e.pointerId); fromPointer(e); track.addEventListener('pointermove', fromPointer); };
  const onUp = () => track.removeEventListener('pointermove', fromPointer);
  thumb.addEventListener('keydown', onKey);
  track.addEventListener('pointerdown', onDown);
  track.addEventListener('pointerup', onUp);
  show();

  return {
    set(v) { value = v; show(); },
    destroy() { track.remove(); running--; }
  };
}
