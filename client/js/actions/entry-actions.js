import xhr from '../api';
import { findObjectIndexById } from '../utils';
import { get, set as idbSet } from '../idb';
// import exportAllEntries from '../export-entries';   // export is switched off, see components/menu
import { app, viewEntries, set, selected } from '../app-state';
import { route } from '../navigation';



// Rows that just appeared (a new entry, or one that arrived from the server) slide in once.
// This is transient UI state: it is not stored on the entries, so it is never persisted.
// The mark is cleared by app-state once a list has had the rows on screen for the animation.

// Run `ok(userId, data)` when `request` resolves, with the user who made the request; a failure is ignored.
const send = (request, ok) => {
  const userId = app.userId;
  request.then(data => ok(userId, data)).catch(() => {});
};

// Every server response lands here: `change(entries)` is applied to the user's entries, and `timestamp` (when given) is
// recorded. For the active user that is the live store; for a user who has since been switched away from it is their cached
// copy in IndexedDB. One transform serves both, so the two cannot drift apart. It never mutates.
function apply (userId, change, timestamp){
  if(userId === app.userId) {
    if(timestamp) app.timestamp = timestamp;
    app.entries = change(app.entries);
  } else {
    if(timestamp) localStorage.setItem('timestamp_' + userId, timestamp);
    get('entries_' + userId).then((entries = []) => idbSet('entries_' + userId, change(entries)));
  }
}

// `change(entry)` returns the new entry, or a falsy value to remove it. An entry that is no longer there leaves the list as it was.
const replace = (entries, id, change) => findObjectIndexById(id, entries) < 0 ? entries : entries.flatMap(e => e.id === id ? change(e) || [] : e);
const patchEntry = (userId, id, change) => apply(userId, entries => replace(entries, id, change));

// The server's changes applied to a list: updates replace, deletions remove, anything new goes first.
const merge = (list, changes) => changes.reduce((entries, c) =>
  findObjectIndexById(c.id, entries) > -1 ? replace(entries, c.id, () => !c.deleted && c) : c.deleted ? entries : [c, ...entries], list);

// Reads an account's cached entries and timestamp into the store, then fetches what the server has. `extra` goes first: it carries the new userId, which the persistence watcher
// must see before `entries` so the old account's cache is not overwritten. Boot (js/load, before the app is drawn) and every login/switch go through here.
export function loadAccount (id, extra){
  return get('entries_' + id).then((cached = []) => {
    // `loaded` goes false first and true after `entries`, so the persistence watcher skips this one write, which would only put back what was just read.
    set({ loaded: false, ...extra, entries: cached, timestamp: localStorage.getItem('timestamp_' + id) || undefined });
    app.loaded = true;
    getEntries();   // re-sends what the cache holds unsent
  });
};

// With a timestamp, fetch what changed since and re-send what the cache holds unsent; without one, fetch everything.
export function getEntries (){
  if(app.timestamp) syncEntries();
  else send(xhr('/api/entries'), getAllEntriesSuccess);
};

function getAllEntriesSuccess (userId, { timestamp, entries }){
  apply(userId, list => list.concat(entries), timestamp);
};

// Send updates to the server
function syncClientEntries (){
  app.entries.forEach(entry => {
    if(entry.needsSync){
      entry.newEntry ? createEntry(entry, { clientSync: true }) : entry.deleted ? resendDelete(entry.id) : put(entry.id, entry);
    }
  });
};

// Get updates from the server
function syncEntries (){
  send(xhr('/api/entries/sync/' + app.timestamp), syncEntriesSuccess);
  syncClientEntries();
};

function syncEntriesSuccess (userId, { entries, timestamp }){
  // Entries that are new to this device slide in once.
  const added = entries.filter(c => !c.deleted && !app.entries.some(e => e.id === c.id)).map(c => c.id);
  if(added.length && userId === app.userId) app.fresh = added;
  apply(userId, list => entries.length ? merge(list, entries) : list, timestamp);
};

export function createEntry (entry, { clientSync } = {}){
  if(!entry || typeof entry.id !== 'number') return;
  /**
   * When a user navigates to the new entry page, a blank entry is unshifted
   * onto the entries array. Creating an entry is really updating that blank
   * entry, then POSTing it to the back end.
   */
  if(findObjectIndexById(entry.id, app.entries) < 0) return;

  const postPending = entry.postPending, userId = app.userId;
  patchEntry(userId, entry.id, () => ({...entry, postPending: true}));

  /**
   * clientSync overrides postPending to cover the edge case where postPending
   * is set and the user closes the app before the POST returns. If that POST
   * succeeded this can duplicate the entry; if it failed, it does what you
   * would expect.
   */
  if(!clientSync && postPending) return;

  xhr('/api/entry', { method: 'POST', body: { date: entry.date, text: entry.text } })
    .then(data => {
      // The slide-in mark and the entry on screen follow the id from the client's to the server's.
      const swap = id => id === entry.id ? data.id : id;
      if(userId === app.userId) set({ fresh: app.fresh.map(swap), entryId: swap(app.entryId) });
      // `clientId` is for whatever still holds the old id: a save waiting to run, and the open editor.
      patchEntry(userId, entry.id, ({ postPending, newEntry, needsSync, ...rest }) => ({ ...rest, id: data.id, clientId: entry.id }));
    })
    .catch(() => patchEntry(userId, entry.id, ({ postPending, ...rest }) => rest));
};

export const toggleFavorite = entry => updateEntry(entry.id, 'favorited', !entry.favorited);

export const shareEntry = entry => navigator.share({ text: entry.date + ' ' + entry.text });

export function updateEntry (id, property, value){
  const current = app.entries.find(e => e.id === id);
  if(!current || current[property] === value) return;
  patchEntry(app.userId, id, e => ({...e, [property]: value, needsSync: true}));
  put(id, { [property]: value });
};

// PATCHes the entry. Once the server has it, the entry is no longer marked unsent, unless it has changed since the PATCH
// went out: a later edit's PATCH may still be on its way, or may fail, and the mark is what gets it resent.
const put = (id, body) => {
  const sent = app.entries.find(e => e.id === id);
  send(xhr('/api/entry/' + id, { method: 'PATCH', body }), userId => patchEntry(userId, id, ({ needsSync, ...rest }) =>
    rest.date === sent.date && rest.text === sent.text && rest.favorited === sent.favorited ? rest : { ...rest, needsSync }));
};

export function showConfirmDeleteEntryModal (entry){
  set({ entryId: entry?.id, dialogMode: 'delete' });
};

export function deleteEntry (id){
  if(typeof id !== 'number') return;

  if(findObjectIndexById(id, app.entries) < 0) return;

  patchEntry(app.userId, id, e => ({...e, needsSync: true, deleted: true, text: ''}));
  set({ entryId: undefined, dialogMode: '' });
  if(app.view !== '/entries') route('/entries', true);

  resendDelete(id);
};

// Replay of an offline delete: the entry is already marked deleted, so only
// the request is resent (no navigation, no change to the open entry/dialog).
function resendDelete (id){
  send(xhr('/api/entry/' + id, { method: 'DELETE' }), userId => patchEntry(userId, id, () => null));
};

export function newEntry (){
  const entry = {
    id: Date.now(),
    date: new Date().toLocaleDateString('en-CA'),
    text: '',
    needsSync: true,
    newEntry: true
  };

  set({ entryId: entry.id, entries: [entry, ...app.entries] });
  app.fresh = [entry.id];
};

// sort order is switched off
// export function toggleSort (){
//   set({ sort: app.sort === 'desc' ? 'asc' : 'desc', dialogMode: '' });
// };

export function shiftEntry (count){
  const [current, i] = selected();
  // Not under a dialog: "Delete this entry?" acts on whichever entry is open when it is confirmed.
  if(app.view !== '/entry' || app.dialogMode || !count || !current) return;
  const entry = viewEntries()[i + count];
  if(entry) route('/entry/' + entry.id, true);
};

// An ordinary search for the month and day, so it also finds today's entry and any text that mentions the date.
export const searchThisDay = () => { app.filterText = new Date().toLocaleDateString('en-CA').slice(5); };

// Any entry, but not one from the last 30 days, which is still fresh in memory, unless there is nothing older.
export const openRandomEntry = () => {
  const recent = new Date(Date.now() - 30 * 864e5).toLocaleDateString('en-CA');
  const all = app.entries.filter(e => !e.deleted), old = all.filter(e => e.date < recent), from = old.length ? old : all;
  const entry = from[Math.floor(Math.random() * from.length)];
  if(entry) route('/entry/' + entry.id);
};

export function clearFilters () {
  set({ filter: '', filterText: '' });
};

// export function exportEntries () {
//   exportAllEntries(viewEntries());
// };
