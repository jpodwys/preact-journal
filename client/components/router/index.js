import { store } from '../../packages/kyvo/core';
import { listen } from '../../packages/kyvo/helpers';

// New pages start at the top; history entries keep their scroll position.
const { pushState } = history;
history.pushState = (a, b, url) => {
  pushState.call(history, a, b, url);
  scrollTo(0, 0);
};

// The Router renders from location.pathname, so the URL is the only routing state.
// This store exists only so that a navigation re-renders the app.
const nav = store({ n: 0 });

// The mounted Router's props. They are its live object, so onChange is read at call time.
let router;
const notify = url => router && router.onChange && router.onChange(url);

// History is written before onChange hears about it, so a redirect onChange makes is the last write and wins.
const route = (url, replace) => {
  history[replace ? 'replaceState' : 'pushState'](null, null, url);
  notify(url);
  nav.n++;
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

const matches = (path, url) => {
  if(path === url) return true;
  const p = path.split('/'), u = url.split('/');
  return p.length <= u.length && u.every((s, i) => p[i] === s || (p[i] && p[i][0] === ':'));
};

function Router(props, ctx) {
  listen(ctx, document, 'click', clickListener);
  listen(ctx, window, 'popstate', () => { notify(location.pathname); nav.n++; });
  ctx.effect(() => {
    router = props;
    notify(location.pathname);
    return () => { router = null; };
  });
  return props.children.find(c => c && matches(c.props.path, location.pathname));
}

export { Router, route, plainClick };
export default Router;
