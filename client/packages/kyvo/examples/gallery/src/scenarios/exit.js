import { h } from 'kyvo/core';
import { Exit } from 'kyvo/helpers';

let next = 1;

// Each toast is drawn from its own props, so it can still be drawn while it leaves, after it is gone from the state.
const Toast = ({ toast, onClose }) => (
  <li class="toast">
    {toast.text}
    <button aria-label={'Dismiss ' + toast.text} onclick={() => onClose(toast.id)}>×</button>
  </li>
);

export default function ExitDemo(props, ctx) {
  const s = ctx.state({ toasts: [], panel: true });
  const add = () => { s.toasts = [...s.toasts, { id: next, text: 'Saved draft ' + next++ }]; };
  const close = id => { s.toasts = s.toasts.filter(t => t.id !== id); };

  return (
    <div>
      <button onclick={add}>Add a toast</button>
      <button onclick={() => { s.toasts = []; }}>Dismiss all</button>
      <button onclick={() => { s.panel = !s.panel; }}>{s.panel ? 'Hide panel' : 'Show panel'}</button>

      {/* Exit is the list element. Each child that is removed stays until the stylesheet's exit animation ends.
          Exit has no animation of its own: each rule below picks one, so the two lists leave differently. */}
      <Exit tag="ul" class="toasts">
        {s.toasts.map(t => <Toast key={t.id} toast={t} onClose={close} />)}
      </Exit>

      {/* It works for one conditional child too. The key is what lets Exit recognize it. */}
      <Exit>
        {s.panel && <section key="panel" class="exit-panel">A panel that shrinks and drops away when hidden.</section>}
      </Exit>
    </div>
  );
}

// In the stylesheet, one rule for each:
// .toasts [data-exit] { animation: slide-out .25s forwards }        toasts slide off to the right
// .exit-panel[data-exit] { animation: drop-out .45s ease-in forwards }   the panel shrinks, drops and blurs
// @keyframes slide-out { to { opacity: 0; transform: translateX(120%) } }
// @keyframes drop-out { 30% { transform: scale(1.03) } to { opacity: 0; transform: scale(.7) translateY(24px); filter: blur(3px) } }
// @media (prefers-reduced-motion: reduce) { [data-exit] { animation: none } }
