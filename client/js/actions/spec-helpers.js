// Shared setup for the action specs (not itself a spec: no `.spec.js` suffix).
import fetchMock from 'fetch-mock';
import { clear as idbClear } from 'idb-keyval';
import { app, resetState } from '../app-state';

import { networkIdle } from '../../../test/wait';

export { sleep as tick, networkIdle as settleNetwork, waitFor as eventually } from '../../../test/wait';

export const ACCOUNT_1 = { id: 1, username: 'test', active: true };

// Clean slate: no network routes, empty localStorage and IndexedDB, the
// then a store recomputed from that storage.
// `accounts` seeds localStorage first, so `[ACCOUNT_1]` boots logged in as '1'.
export async function resetAll ({ accounts } = {}) {
  // Let the previous test's in-flight responses land first, so a late
  // handler cannot write into this test's fresh state.
  await networkIdle();
  fetchMock.removeRoutes().clearHistory();
  localStorage.clear();
  await idbClear();
  if(accounts) localStorage.setItem('accounts', JSON.stringify(accounts));
  resetState();
  app.loaded = true;   // the specs act on an app whose cache has been read; boot (loaded false until loadAccount) has its own specs
}

// Writes go through the real store (and its watchers). viewEntries is
// computed from the others, so it is assigned last to make a seed stick.
// `entry` is accepted as shorthand for its id, and must be in the entries (or viewEntries) seeded.
export function seed (state) {
  const { viewEntries, entry, entryIndex, ...rest } = state;
  if('entry' in state) rest.entryId = entry && entry.id;   // the entry on screen is stored as its id; the entry and its index are derived
  Object.assign(app, rest);
  if(viewEntries && !rest.entries) app.entries = viewEntries;   // viewEntries() is derived from entries
}

// Actions call route(), which rewrites the real URL; put it back afterwards
// so later specs (and app.view in resetState) see the karma page again.
export function preserveLocation () {
  let href;
  beforeEach(() => { href = location.href; });
  afterEach(() => { history.replaceState(null, null, href); });
}

export const getAccountsFromStorage = () => JSON.parse(localStorage.getItem('accounts'));
