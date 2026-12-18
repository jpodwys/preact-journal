import { state, effect, ref } from 'kyvo/core';
import { createSlider } from './slider.js';

// A kyvo component that wraps the library.
function Slider(props) {
  const me = ref(() => ({}));
  // Once, after the element is on the page: the library builds its nodes inside it. The cleanup takes them down.
  effect(() => {
    me.slider = createSlider(me.el, { value: props.value, onChange: v => props.onChange(v) });
    return () => me.slider.destroy();
  });
  // Whenever the value changes, wherever the change came from. Effects run in order, so the slider exists by now.
  effect(() => me.slider.set(props.value), [props.value]);

  // No children: kyvo never looks inside this element, so the library's nodes survive every render.
  return <div class="slider" ref={el => { me.el = el; }} />;
}

export default function WidgetDemo() {
  const s = state({ volume: 30, shown: true });
  return (
    <div>
      {s.shown && <Slider value={s.volume} onChange={v => { s.volume = v; }} />}
      <p class="reading">Volume: {s.volume}</p>
      <button onclick={() => { s.volume = Math.min(100, s.volume + 10); }}>+10</button>
      <button onclick={() => { s.volume = 0; }}>Mute</button>
      <button onclick={() => { s.shown = !s.shown; }}>{s.shown ? 'Remove slider' : 'Add slider'}</button>
    </div>
  );
}
