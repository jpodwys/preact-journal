import { effect } from '../../packages/kyvo/core';
import { listen } from '../../packages/kyvo/helpers';

// New pages start at the top; history entries keep their scroll position, as their state. The browser restores it by itself too, but
// before the page is drawn again, and so only as far down as the page being left is tall.
const { pushState } = history;
history.pushState = (a, b, url) => {
  history.replaceState(scrollY, null);
  pushState.call(history, a, b, url);
  scrollTo(0, 0);
};

// There is no routing state here: a navigation is written to history and handed to the handler, which puts what the
// screen needs (`view`, `entryId`) in the app store, and that write is what re-renders. Nothing else should read the URL
// during a render, since a navigation that writes nothing to a store renders nothing.
let notify = null;

// History is written before the handler hears about it, so a redirect the handler makes is the last write and wins.
const route = (url, replace) => {
  history[replace ? 'replaceState' : 'pushState'](null, null, url);
  notify && notify(url);
};

// A primary-button click with no modifier key asking for a new tab or window.
const plainClick = e => !(e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || e.button !== 0);

// Same-origin links navigate in place, unless a modifier key or target asks for a new tab or window.
const clickListener = e => {
  if(!plainClick(e)) return;
  const a = e.target.closest?.('a'),
    href = a && a.getAttribute('href'),
    target = a && a.getAttribute('target');
  if(href && href[0] === '/' && (!target || /^_?self$/i.test(target))){
    e.preventDefault();
    route(href);
  }
};

// Call it in the body of a component that stays mounted. `onChange(url)` hears of the URL on mount and of every
// navigation after it, with a second argument when that was a step back or forward; it is the first render's function.
const useNavigation = onChange => {
  listen(document, 'click', clickListener);
  listen(window, 'popstate', () => {
    onChange(location.pathname, 1);
    requestAnimationFrame(() => scrollTo(0, history.state));   // after the render that onChange asked for
  });
  effect(() => {
    notify = onChange;
    onChange(location.pathname);
    return () => { notify = null; };
  });
};

export { useNavigation, route, plainClick };
