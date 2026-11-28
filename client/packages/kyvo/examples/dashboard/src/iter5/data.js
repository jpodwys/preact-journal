// The app screen's data: an inbox of 10,000 conversations, with a few of them changing once a second.
import { store } from '../../../../core.js';

const FIRST = ['Ada', 'Alan', 'Barbara', 'Donald', 'Grace', 'Margaret', 'Edsger', 'Frances', 'Ken', 'Radia'];
const LAST = ['Lovelace', 'Turing', 'Liskov', 'Knuth', 'Hopper', 'Hamilton', 'Dijkstra', 'Allen', 'Thompson', 'Perlman'];
const TEXT = ['Can you look at this before lunch?', 'Shipped the fix, tests are green.', 'Lunch on Thursday works for me.', 'The draft is attached, comments welcome.', 'Did the numbers come back yet?', 'Thanks, that cleared it up.'];

let seed = 11;
const random = n => (seed = (seed * 48271) % 2147483647) % n;

const make = i => {
  const name = FIRST[random(FIRST.length)] + ' ' + LAST[random(LAST.length)];
  return { id: i, name, text: TEXT[random(TEXT.length)], minutes: i * 3 + random(3), unread: random(4) === 0 ? 1 + random(9) : 0, starred: random(9) === 0, online: random(5) === 0, hue: random(360) };
};

export const app = store({ items: [], tab: 'all', open: -1, swipe: null });

const change = (id, fields) => { app.items = app.items.map(m => (m.id === id ? { ...m, ...fields(m) } : m)); };
export const openItem = id => { app.open = id; change(id, () => ({ unread: 0 })); };
export const toggleStar = id => change(id, m => ({ starred: !m.starred }));
export const archive = id => { app.items = app.items.filter(m => m.id !== id); };
export const showTab = tab => { app.tab = tab; };

// Derived, and cached until the items or the tab are replaced.
let from, tab, ids, counts;
export const view = () => {
  if (app.items !== from || app.tab !== tab) {
    from = app.items; tab = app.tab;
    ids = []; counts = { all: from.length, unread: 0, starred: 0 };
    for (let k = 0; k < from.length; k++) {
      const m = from[k];
      if (m.unread) counts.unread++;
      if (m.starred) counts.starred++;
      if (tab === 'all' || (tab === 'unread' ? m.unread : m.starred)) ids.push(k);
    }
  }
  return { ids, counts, items: from };
};

export function init({ N = 10000, updateMs = 1000 } = {}) {
  app.items = Array.from({ length: N }, (_, i) => make(i));
  if (updateMs) setInterval(() => {
    // three of the newest conversations get a message
    const next = app.items.slice();
    for (let k = 0; k < 3; k++) { const i = random(40); next[i] = { ...next[i], text: TEXT[random(TEXT.length)], unread: next[i].unread + 1, minutes: 0 }; }
    app.items = next;
  }, updateMs);
}
