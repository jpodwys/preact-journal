import { h } from 'kyvo/core';
import { Exit } from 'kyvo/helpers';

// A dialog is drawn from its props, so it can still be drawn while it leaves, after the state says it is closed.
const Dialog = ({ name, title, onClose }) => (
  <div class={'exit-dialog ' + name} role="dialog" aria-label={title}>
    <h3>{title}</h3>
    <p>Close me to see how I leave.</p>
    <button onclick={onClose}>Close</button>
  </div>
);

export default function ExitDemo(props, ctx) {
  const s = ctx.state({ zoom: false, drop: false });

  return (
    <div>
      <button onclick={() => { s.zoom = true; }}>Open the zoom dialog</button>
      <button onclick={() => { s.drop = true; }}>Open the drop dialog</button>

      {/* Each dialog is the one keyed child of an Exit. Closing removes it from the state at once, but Exit keeps it on
          the page until the stylesheet's exit animation for it has finished. Exit has no animation of its own. */}
      <Exit>
        {s.zoom && <Dialog key="zoom" name="zoom" title="Zoom dialog" onClose={() => { s.zoom = false; }} />}
      </Exit>
      <Exit>
        {s.drop && <Dialog key="drop" name="drop" title="Drop dialog" onClose={() => { s.drop = false; }} />}
      </Exit>
    </div>
  );
}

// In the stylesheet, one rule for each dialog:
// .zoom[data-exit] { animation: zoom-out .25s ease-in forwards }   shrinks and fades
// .drop[data-exit] { animation: drop-out .5s ease-in forwards }    tips over and falls off the screen
// @keyframes zoom-out { to { opacity: 0; transform: translate(-50%, -50%) scale(.6) } }
// @keyframes drop-out { to { opacity: 0; transform: translate(-50%, 60vh) rotate(12deg) } }
// @media (prefers-reduced-motion: reduce) { [data-exit] { animation: none } }
