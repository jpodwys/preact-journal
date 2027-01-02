import { listen } from '../../packages/kyvo/helpers';
import { shiftEntry } from '../actions/entry-actions';

const typing = () => {
  const el = document.activeElement;
  return el && el.matches('input,textarea,[contenteditable]');
};

// Left/right arrow keys step between entries, never while typing.
// Call it unconditionally in a component body; the listener comes off when it unmounts.
export default function useShortcuts () {
  listen(document, 'keydown', e => {
    if((e.keyCode === 37 || e.keyCode === 39) && !typing()) shiftEntry(e.keyCode === 37 ? -1 : 1);
  });
}
