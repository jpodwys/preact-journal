import { app, set } from '../app-state';
import { getViewFromPathname } from '../utils';
import { route } from '../navigation';
import { newEntry, clearFilters } from './entry-actions';


export function toggleDarkMode () {
  set({ dark: !app.dark, dialogMode: '' });
};

export function handleRouteChange (url, popped) {
  const view = getViewFromPathname(url);
  if(view !== '/' && !app.userId) return route('/', true);
  if(view !== app.view) app.view = view;
  // Back from a canned search to the search menu. If that is already what shows (the search was cleared), one step further.
  else if(popped && view === '/search') app.filter || app.filterText ? clearFilters() : history.back();
  handleRoute(view, url);
};

function handleRoute (view, url) {
  switch(view) {
    case '/':         if(app.userId) route('/entries', true); break;
    case '/switch':   break;
    case '/entries':  // Fallthrough
    case '/months':   // Fallthrough
    case '/search':   handleEntriesView();  break;
    case '/entry':    // Fallthrough
    case '/new':      handleEntryView(url); break;
    default:          route('/', true);     break;
  }
};

// The last path segment is an entry's id, or `new`.
function handleEntryView (url) {
  const id = url.substr(url.lastIndexOf('/') + 1);
  if(id === 'new') newEntry();
  else app.entryId = parseInt(id);
};

// Leaving a blank, never-written new entry discards it.
function handleEntriesView () {
  const kept = app.entries.filter(e => !(e.newEntry && !e.text));
  if(kept.length < app.entries.length) app.entries = kept;
};


