import fetchMock from 'fetch-mock';
import { get as idbGet, set as idbSet } from 'idb-keyval';
import { app, viewEntries, selected } from '../app-state';
import { handleRouteChange } from './global-actions';
import {
  loadAccount,
  getEntries,
  createEntry,
  updateEntry,
  showConfirmDeleteEntryModal,
  deleteEntry,
  newEntry,
  shiftEntry,
  toggleFavorite,
  // toggleSort,   // sort order is switched off
  openRandomEntry,
  clearFilters,
  // exportEntries   // export is switched off
} from './entry-actions';
import {
  mockGetAllEntries,
  mockSyncEntries,
  mockCreateEntry,
  mockUpdateEntry,
  mockDeleteEntry,
  lastBody
} from '../../../test/api-mocks';
import {
  resetAll, seed, preserveLocation, settleNetwork, eventually, tick, ACCOUNT_1
} from './spec-helpers';

const ids = list => list.map(e => e.id);

describe('entryActions', () => {
  preserveLocation();

  // Logged in as user '1' with no timestamp and no entries.
  beforeEach(() => resetAll({ accounts: [ACCOUNT_1] }));
  afterEach(() => fetchMock.removeRoutes().clearHistory());

  // Switch accounts mid-request: the response's userId ('1', read from the
  // active account when the request went out) no longer matches the store.
  const switchToOtherUser = () => { app.userId = '2'; };

  describe('loadAccount', () => {

    it('should set entries as stored; the view (not the store) puts them newest first', async () => {
      mockGetAllEntries();
      await idbSet('entries_1', [
        { id: 1, date: '2017-01-01', text: 'a' },
        { id: 2, date: '2018-01-01', text: 'b' }
      ]);
      await loadAccount('1');
      expect(ids(app.entries)).to.deep.equal([1, 2]);
      expect(ids(viewEntries())).to.deep.equal([2, 1]);
    });

    it('should fetch entries from the server after setting the cached ones', async () => {
      mockGetAllEntries({ entries: [{ id: 3, date: '2019-01-01', text: 'c' }], timestamp: 9 });
      await idbSet('entries_1', [{ id: 1, date: '2017-01-01', text: 'a' }]);
      await loadAccount('1');
      await settleNetwork();
      expect(ids(app.entries)).to.have.members([1, 3]);
      expect(ids(viewEntries())).to.deep.equal([3, 1]);
      expect(app.timestamp).to.equal(9);
    });

    it('on a switch (with extra) should replace the list, not add to it', async () => {
      mockGetAllEntries();
      await idbSet('entries_1', [{ id: 1, date: '2017-01-01', text: 'cached' }]);
      app.userId = '2';
      app.entries = [{ id: 9, date: '2018-01-01', text: 'the previous account' }];
      await loadAccount('1', { userId: '1' });
      expect(ids(app.entries)).to.deep.equal([1]);
    });

    it('should not write the cached entries back to IndexedDB, but persist the next change', async () => {
      mockSyncEntries({ entries: [] });   // with a timestamp the boot sync changes nothing, so any put to the cache is the write-back
      localStorage.setItem('timestamp_1', '5');
      await idbSet('entries_1', [{ id: 1, date: '2017-01-01', text: 'a' }]);
      const puts = [], put = IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put = function (value, key) { puts.push(key); return put.apply(this, arguments); };
      try {
        app.loaded = false;   // as at boot
        await loadAccount('1');
        expect(app.loaded).to.be.true;
        await settleNetwork();
        await tick(30);   // a write-back would start a tick after loadAccount resolves
        expect(puts).to.not.include('entries_1');
        app.entries = [...app.entries, { id: 2, date: '2018-01-01', text: 'b' }];
        await eventually(() => expect(puts).to.include('entries_1'));
      } finally {
        IDBObjectStore.prototype.put = put;
      }
    });

    it('should write the extra state in the same update as the entries', async () => {
      mockGetAllEntries();
      await idbSet('entries_1', [{ id: 1, date: '2017-01-01', text: 'a' }]);
      await loadAccount('1', { filter: 'favorites' });
      expect(app.filter).to.equal('favorites');
      expect(ids(app.entries)).to.deep.equal([1]);
    });

  });

  describe('getEntries', () => {

    it('should fetch entries and timestamp when timestamp is undefined', async () => {
      mockGetAllEntries({
        entries: [ { id: 0, date: '2018-01-01', text: 'bogus' } ],
        timestamp: 1234
      });
      getEntries();
      await settleNetwork();
      expect(ids(app.entries)).to.deep.equal([0]);
      expect(app.timestamp).to.equal(1234);
      // watchers persist both
      expect(localStorage.getItem('timestamp_1')).to.equal('1234');
      await eventually(async () => expect(ids(await idbGet('entries_1'))).to.deep.equal([0]));
    });

    it('should leave state alone when fetching entries fails and timestamp is undefined', async () => {
      mockGetAllEntries({ httpStatus: 500 });
      const before = app.entries;
      getEntries();
      await settleNetwork();
      expect(app.entries).to.equal(before);
      expect(app.timestamp).to.be.undefined;
    });

    it('should write a stale user\'s full fetch to that user\'s IDB cache and timestamp, not the store', async () => {
      await idbSet('entries_1', [{ id: 5, date: '2016-01-01', text: 'cached' }]);
      mockGetAllEntries({ entries: [{ id: 6, date: '2019-01-01', text: 'new' }], timestamp: 77 });
      getEntries();
      switchToOtherUser();
      await settleNetwork();
      expect(app.entries).to.deep.equal([]);
      expect(app.timestamp).to.be.undefined;
      expect(localStorage.getItem('timestamp_1')).to.equal('77');
      await eventually(async () => expect(ids(await idbGet('entries_1'))).to.have.members([5, 6]));
    });

    it('should sync entries from the server to the client when there is a timestamp', async () => {
      mockSyncEntries({
        entries: [ { id: 0, deleted: 1 }, { id: 1, date: '2018-01-01', text: 'b' }, { id: 2, date: '2017-01-01', text: 'c' } ],
        timestamp: 4321
      });
      seed({ timestamp: 1234, entries: [ { id: 0, date: '2019-01-01', text: 'x' }, { id: 1, date: '2015-01-01', text: 'y' } ] });
      getEntries();
      await settleNetwork();
      expect(fetchMock.callHistory.lastCall().args[0]).to.equal('/api/entries/sync/1234');
      // The store keeps arrival order (a new entry is unshifted); the view sorts for display.
      expect(ids(app.entries)).to.deep.equal([2, 1]);
      expect(ids(viewEntries())).to.deep.equal([1, 2]);
      expect(app.entries.find(e => e.id === 1).date).to.equal('2018-01-01');   // replaced in place
      expect(app.entries.find(e => e.id === 2).date).to.equal('2017-01-01');
      expect(app.entries.find(e => e.id === 2)).to.not.have.property('slideIn');   // the flag no longer lives on entries
      expect(app.fresh).to.deep.equal([2]);                     // only the one that is new from the server slides in
      expect(app.timestamp).to.equal(4321);
    });

    it('should set only the new timestamp when the sync response contains no entries', async () => {
      mockSyncEntries({ entries: [], timestamp: 4321 });
      seed({ timestamp: 1234, entries: [{ id: 0, date: '2019-01-01', text: 'x' }] });
      const before = app.entries;
      getEntries();
      await settleNetwork();
      expect(app.timestamp).to.equal(4321);
      expect(app.entries).to.equal(before);
    });

    it('should leave state alone when syncing entries fails', async () => {
      mockSyncEntries({ httpStatus: 500 });
      seed({ timestamp: 1234, entries: [{ id: 0, date: '2019-01-01', text: 'x' }] });
      const before = app.entries;
      getEntries();
      await settleNetwork();
      expect(app.timestamp).to.equal(1234);
      expect(app.entries).to.equal(before);
    });

    it('should apply a stale user\'s sync to that user\'s IDB cache and timestamp, not the store', async () => {
      seed({ timestamp: 1234, entries: [
        { id: 0, date: '2019-01-01', text: 'gone' },
        { id: 1, date: '2015-01-01', text: 'old' }
      ] });
      await eventually(async () => expect((await idbGet('entries_1')).length).to.equal(2));
      mockSyncEntries({
        entries: [ { id: 0, deleted: 1 }, { id: 1, date: '2015-01-01', text: 'edited' }, { id: 2, date: '2017-01-01', text: 'new' }, { id: 3, deleted: 1 } ],
        timestamp: 4321
      });
      getEntries();
      switchToOtherUser();
      await settleNetwork();
      expect(app.timestamp).to.equal(1234);
      expect(ids(app.entries)).to.deep.equal([0, 1]);
      expect(localStorage.getItem('timestamp_1')).to.equal('4321');
      await eventually(async () => {
        const cached = await idbGet('entries_1');
        expect(ids(cached)).to.have.members([1, 2]);
        expect(cached.find(e => e.id === 1).text).to.equal('edited');
      });
    });

    it('should sync entries from the client to the server when one or more entries has the needsSync flag', async () => {
      mockSyncEntries({ entries: [], timestamp: 4321 });
      mockCreateEntry({ id: 3 });
      mockUpdateEntry(1);
      mockDeleteEntry(2);
      seed({ view: '/entries', timestamp: 1234, entries: [
        { id: 0, date: '2018-01-01', text: 'bogus', newEntry: true, needsSync: true },
        { id: 1, date: '2017-01-01', text: 'what', needsSync: true },
        { id: 2, date: '2016-01-01', text: '', deleted: true, needsSync: true }
      ] });
      getEntries();
      await settleNetwork();

      expect(lastBody('/api/entry')).to.deep.equal({ date: '2018-01-01', text: 'bogus' });
      expect(lastBody('/api/entry/1')).to.include({ id: 1, text: 'what' });
      expect(fetchMock.callHistory.called('/api/entry/2')).to.be.true;

      expect(app.entries.length).to.equal(2);
      expect(app.entries[0].id).to.equal(3);
      expect(app.entries[0].newEntry).to.be.undefined;
      expect(app.entries[0].needsSync).to.be.undefined;
      expect(app.entries[0].postPending).to.be.undefined;
      expect(app.entries[1].id).to.equal(1);
      expect(app.entries[1].needsSync).to.be.undefined;
    });

    // Replaying the offline queue at boot must not act like the user just
    // deleted/created something: no navigation, no change to the open entry.
    it('should replay a pending delete without navigating away from or clearing the open entry', async () => {
      mockSyncEntries({ entries: [], timestamp: 4321 });
      mockDeleteEntry(2);
      history.replaceState(null, null, '/entry/1');
      const open = { id: 1, date: '2018-01-01', text: 'reading this' };
      seed({ view: '/entry', timestamp: 1234, entry: open, dialogMode: 'menu', entries: [
        open,
        { id: 2, date: '2017-01-01', text: '', deleted: true, needsSync: true }
      ] });
      getEntries();
      expect(location.pathname).to.equal('/entry/1');
      expect(selected()[0]).to.equal(open);
      expect(app.dialogMode).to.equal('menu');

      await settleNetwork();
      expect(fetchMock.callHistory.called('/api/entry/2')).to.be.true;
      expect(ids(app.entries)).to.deep.equal([1]);
      expect(selected()[0]).to.equal(open);
    });

    it('should replay a pending create without selecting it', async () => {
      mockSyncEntries({ entries: [], timestamp: 4321 });
      mockCreateEntry({ id: 3 });
      const open = { id: 1, date: '2018-01-01', text: 'reading this' };
      seed({ view: '/entries', timestamp: 1234, entry: open, entries: [
        open,
        { id: 0, date: '2017-01-01', text: 'offline', newEntry: true, needsSync: true }
      ] });
      getEntries();
      expect(selected()[0]).to.equal(open);
      expect(app.entries[1].postPending).to.be.true;

      await settleNetwork();
      expect(selected()[0]).to.equal(open);
      expect(ids(app.entries)).to.deep.equal([1, 3]);
    });

    it('should keep needsSync when updating an entry from client to server fails', async () => {
      mockSyncEntries({ entries: [], timestamp: 4321 });
      mockUpdateEntry(0, { httpStatus: 500 });
      seed({ timestamp: 1234, entries: [ { id: 0, date: '2017-01-01', text: 'what', needsSync: true } ] });
      getEntries();
      await settleNetwork();
      expect(app.entries[0].needsSync).to.be.true;
      expect(app.timestamp).to.equal(4321);
    });

  });

  describe('createEntry', () => {
    const blank = () => ({ id: 0, date: '2018-01-01', text: '', needsSync: true, newEntry: true });

    beforeEach(() => {
      const entry = blank();
      seed({ entry, entries: [entry] });
    });

    it('should do nothing when entry is missing, or entry.id is missing or is not a number, or the provided id is not found', async () => {
      mockCreateEntry();
      const before = { entry: selected()[0], entries: app.entries };
      createEntry();
      createEntry({});
      createEntry({ id: '0' });
      createEntry({ id: 1 });
      expect(selected()[0]).to.equal(before.entry);
      expect(app.entries).to.equal(before.entries);
      await settleNetwork();
      expect(fetchMock.callHistory.called()).to.be.false;
    });

    it('should mark postPending and make no network call if !clientSync && postPending', async () => {
      mockCreateEntry({ id: 1 });
      const pending = { ...blank(), text: 'more', postPending: true };
      createEntry(pending);

      expect(selected()[0]).to.deep.equal(pending);
      expect(app.entries[0].postPending).to.be.true;
      expect(app.entries[0].text).to.equal('more');
      await settleNetwork();
      expect(fetchMock.callHistory.called()).to.be.false;
      expect(app.entries[0].id).to.equal(0);
    });

    it('should set postPending, POST, then swap in the server id and clear the flags if !postPending', async () => {
      mockCreateEntry({ id: 1 });
      const entry = { ...blank(), text: 'hello' };
      createEntry(entry);

      expect(selected()[0].postPending).to.be.true;
      expect(app.entries[0].postPending).to.be.true;
      expect(app.entries[0].text).to.equal('hello');
      // new: the caller's object is never mutated (the original set postPending on it)
      expect(entry.postPending).to.be.undefined;

      await settleNetwork();
      expect(lastBody('/api/entry')).to.deep.equal({ date: '2018-01-01', text: 'hello' });
      expect(selected()[0].id).to.equal(1);
      expect(selected()[0].postPending).to.be.undefined;
      expect(selected()[0].newEntry).to.be.undefined;
      expect(selected()[0].needsSync).to.be.undefined;
      expect(app.entries[0].id).to.equal(1);
      expect(app.entries[0].postPending).to.be.undefined;
      expect(app.entries[0].newEntry).to.be.undefined;
      expect(app.entries[0].needsSync).to.be.undefined;
    });

    it('should POST even when postPending is set if clientSync is true', async () => {
      mockCreateEntry({ id: 1 });
      const pending = { ...blank(), postPending: true };
      seed({ entry: pending });
      createEntry(pending, { clientSync: true });

      expect(selected()[0].postPending).to.be.true;
      expect(app.entries[0].postPending).to.be.true;

      await settleNetwork();
      expect(fetchMock.callHistory.called('/api/entry')).to.be.true;
      expect(selected()[0].id).to.equal(1);
      expect(selected()[0].postPending).to.be.undefined;
      expect(selected()[0].newEntry).to.be.undefined;
      expect(selected()[0].needsSync).to.be.undefined;
      expect(app.entries[0].id).to.equal(1);
      expect(app.entries[0].postPending).to.be.undefined;
      expect(app.entries[0].newEntry).to.be.undefined;
      expect(app.entries[0].needsSync).to.be.undefined;
    });

    it('should clear only postPending when the network call fails', async () => {
      mockCreateEntry({ httpStatus: 500 });
      createEntry(blank());
      expect(app.entries[0].postPending).to.be.true;

      await settleNetwork();
      expect(selected()[0].id).to.equal(0);
      expect(selected()[0].postPending).to.be.undefined;
      expect(selected()[0].newEntry).to.be.true;
      expect(selected()[0].needsSync).to.be.true;
      expect(app.entries[0].id).to.equal(0);
      expect(app.entries[0].postPending).to.be.undefined;
      expect(app.entries[0].newEntry).to.be.true;
      expect(app.entries[0].needsSync).to.be.true;
    });

    it('should leave a non-active entry\'s selected()[0] alone when the POST succeeds', async () => {
      mockCreateEntry({ id: 1 });
      const other = { id: 50, date: '2010-01-01', text: 'other' };
      seed({ entry: other, entries: [blank(), other] });
      createEntry(blank(), { clientSync: true });
      seed({ entry: other }); // user navigated elsewhere meanwhile
      await settleNetwork();
      expect(selected()[0]).to.equal(other);
      expect(ids(app.entries)).to.deep.equal([1, 50]);
    });

    it('should patch the original user\'s IDB cache (not the store) when the user switches before the POST returns', async () => {
      mockCreateEntry({ id: 1 });
      createEntry({ ...blank(), text: 'hi' });
      switchToOtherUser();
      await settleNetwork();

      expect(app.entries[0].id).to.equal(0);
      expect(app.entries[0].postPending).to.be.true;
      await eventually(async () => {
        const [cached] = await idbGet('entries_1');
        expect(cached.id).to.equal(1);
        expect(cached.text).to.equal('hi');
        expect(cached.postPending).to.be.undefined;
        expect(cached.newEntry).to.be.undefined;
        expect(cached.needsSync).to.be.undefined;
      });
    });

  });

  describe('updateEntry', () => {

    beforeEach(() => {
      const entry = { id: 0, date: '2018-01-01', text: 'a' };
      seed({ entry, entries: [entry] });
    });

    it('should do nothing when no entry with the given id exists', () => {
      const before = app.entries;
      updateEntry(1, 'date', '2017-01-01');
      expect(app.entries).to.equal(before);
    });

    // Favorite (PATCH A), then edit the text (PATCH B) before A answers. A succeeding must not clear the mark B still
    // needs: B fails, and only the mark gets the text resent on the next sync.
    it('keeps the entry marked unsent when it changed after the PATCH that succeeded', async () => {
      let n = 0;
      fetchMock.patch('/api/entry/0', () => ++n === 1 ? 204 : 500);
      toggleFavorite(app.entries[0]);
      updateEntry(0, 'text', 'b');
      await settleNetwork();
      expect(n).to.equal(2);
      expect(app.entries[0]).to.include({ favorited: true, text: 'b', needsSync: true });
    });

    it('should do nothing when there was no change', async () => {
      mockUpdateEntry(0);
      const before = app.entries;
      updateEntry(0, 'date', selected()[0].date);
      expect(app.entries).to.equal(before);
      await settleNetwork();
      expect(fetchMock.callHistory.called()).to.be.false;
    });

    it('should set entry.date, mark the entry for sync, and remove needsSync when the network call succeeds', async () => {
      mockUpdateEntry(0);
      updateEntry(0, 'date', '2017-01-01');

      expect(selected()[0].date).to.equal('2017-01-01');
      expect(selected()[0].needsSync).to.be.true;
      expect(app.entries[0].date).to.equal('2017-01-01');
      expect(app.entries[0].needsSync).to.be.true;

      await settleNetwork();
      expect(lastBody('/api/entry/0')).to.deep.equal({ date: '2017-01-01' });
      expect(selected()[0].date).to.equal('2017-01-01');
      expect(selected()[0].needsSync).to.be.undefined;
      expect(app.entries[0].date).to.equal('2017-01-01');
      expect(app.entries[0].needsSync).to.be.undefined;
    });

    it('should set entry.text, mark the entry for sync, and remove needsSync when the network call succeeds', async () => {
      mockUpdateEntry(0);
      updateEntry(0, 'text', 'b');

      expect(selected()[0].text).to.equal('b');
      expect(selected()[0].needsSync).to.be.true;
      expect(app.entries[0].text).to.equal('b');
      expect(app.entries[0].needsSync).to.be.true;

      await settleNetwork();
      expect(lastBody('/api/entry/0')).to.deep.equal({ text: 'b' });
      expect(selected()[0].text).to.equal('b');
      expect(selected()[0].needsSync).to.be.undefined;
      expect(app.entries[0].text).to.equal('b');
      expect(app.entries[0].needsSync).to.be.undefined;
    });

    it('should keep needsSync when the network call fails', async () => {
      mockUpdateEntry(0, { httpStatus: 500 });
      updateEntry(0, 'text', 'b');

      expect(selected()[0].text).to.equal('b');
      expect(app.entries[0].needsSync).to.be.true;

      await settleNetwork();
      expect(selected()[0].needsSync).to.be.true;
      expect(app.entries[0].needsSync).to.be.true;
    });

    it('should reorder the VIEW (not the stored list) after a date change', () => {
      mockUpdateEntry(0);
      const older = { id: 1, date: '2010-01-01', text: 'z' };
      seed({ entries: [app.entries[0], older] });
      const before = app.entries;
      expect(ids(viewEntries())).to.deep.equal([0, 1]);
      updateEntry(0, 'date', '2000-01-01');
      expect(ids(viewEntries())).to.deep.equal([1, 0]);
      expect(ids(app.entries)).to.deep.equal([0, 1]);   // the store does not re-sort
      expect(ids(before)).to.deep.equal([0, 1]);        // and never mutates the old array
    });

    // Covers the stale-user branch in applyEntryPatch (shared by all four callers).
    // A real race: the user fires a request and switches accounts before the
    // response lands; the success handler must patch the original user's IDB
    // cache instead of the now-current user's in-memory state.
    it('should patch IDB for the original user (not in-memory state) when the user switches accounts before the response arrives', async () => {
      mockUpdateEntry(0);
      updateEntry(0, 'date', '2017-01-01');
      switchToOtherUser();
      await settleNetwork();

      expect(app.entries[0].needsSync).to.be.true;
      await eventually(async () => {
        const [cached] = await idbGet('entries_1');
        expect(cached.date).to.equal('2017-01-01');
        expect(cached.needsSync).to.be.undefined;
      });
    });

  });

  describe('showConfirmDeleteEntryModal', () => {

    it('should select the entry and set dialogMode', () => {
      const entry = { id: 4 };
      seed({ entries: [entry] });
      showConfirmDeleteEntryModal(entry);
      expect(selected()[0]).to.equal(entry);
      expect(app.dialogMode).to.equal('delete');
    });

  });

  describe('deleteEntry', () => {

    beforeEach(() => {
      const entry = { id: 0, date: '2018-01-01', text: 'doomed' };
      seed({ view: '/entry', entry, entries: [entry], dialogMode: 'delete' });
    });

    it('should do nothing when id is not passed', () => {
      const before = app.entries;
      deleteEntry();
      deleteEntry('0');
      expect(app.entries).to.equal(before);
      expect(app.dialogMode).to.equal('delete');
    });

    it('should do nothing when no entry with the given id exists', () => {
      const before = app.entries;
      deleteEntry(1);
      expect(app.entries).to.equal(before);
      expect(selected()[0].id).to.equal(0);
    });

    it('should clear entry, mark the entry deleted, route to /entries, and remove the entry when the network call succeeds', async () => {
      mockDeleteEntry(0);
      deleteEntry(0);

      expect(selected()[0]).to.be.undefined;
      expect(app.dialogMode).to.equal('');
      expect(app.entries[0].needsSync).to.be.true;
      expect(app.entries[0].deleted).to.be.true;
      expect(app.entries[0].text).to.equal('');
      expect(viewEntries()).to.deep.equal([]);
      // what the old `.set` callback did
      expect(location.pathname).to.equal('/entries');

      await settleNetwork();
      expect(fetchMock.callHistory.called('/api/entry/0')).to.be.true;
      expect(app.entries.length).to.equal(0);
    });

    it('should not route when already on /entries', () => {
      mockDeleteEntry(0);
      seed({ view: '/entries' });
      const replaceSpy = sinon.spy(history, 'replaceState');
      try {
        deleteEntry(0);
        expect(replaceSpy.called).to.be.false;
      } finally {
        replaceSpy.restore();
      }
    });

    it('should keep the entry marked for deletion when the network call fails', async () => {
      mockDeleteEntry(0, { httpStatus: 500 });
      deleteEntry(0);

      expect(selected()[0]).to.be.undefined;
      expect(app.entries[0].deleted).to.be.true;

      await settleNetwork();
      expect(app.entries.length).to.equal(1);
      expect(app.entries[0].needsSync).to.be.true;
      expect(app.entries[0].deleted).to.be.true;
      expect(app.entries[0].text).to.equal('');
    });

    // Regression test for the applyEntryPatch idx === -1 guard. Also protects
    // updateEntrySuccess, createEntrySuccess, and createEntryFailure.
    it('should not corrupt entries when the target is removed from state before the delete response resolves', async () => {
      mockDeleteEntry(0);
      seed({ entries: [app.entries[0], { id: 99, date: '2010-01-01', text: 'keep' }] });
      deleteEntry(0);

      // Without the guard, splice(-1, 1) would remove { id: 99 }.
      const remaining = [{ id: 99, date: '2010-01-01', text: 'keep' }];
      app.entries = remaining;

      await settleNetwork();
      expect(app.entries).to.equal(remaining);
    });

    it('should remove the entry from the original user\'s IDB cache when the user switches before the response', async () => {
      mockDeleteEntry(0);
      seed({ entries: [app.entries[0], { id: 99, date: '2010-01-01', text: 'keep' }] });
      deleteEntry(0);
      switchToOtherUser();
      await settleNetwork();

      expect(app.entries.length).to.equal(2);
      await eventually(async () => expect(ids(await idbGet('entries_1'))).to.deep.equal([99]));
    });

  });

  describe('selected (the entry on screen is stored as an id)', () => {

    it('should find nothing for an id that is not in the list, and the entry once it arrives', () => {
      app.entryId = 1;   // a deep link before the entries are loaded
      expect(selected()).to.deep.equal([undefined, -1]);

      seed({ entries: [{ id: 1, date: '2020-01-01', text: 'a' }] });
      expect(selected()[0]).to.equal(app.entries[0]);
      expect(selected()[1]).to.equal(0);
    });

    // The two lists order differently (the view is sorted by date), which tells them apart.
    it('should index an entry in app.entries when view is /new', () => {
      seed({
        view: '/new',
        entries: [ { id: 1, date: '2020-01-02', text: '' }, { id: 0, date: '2020-01-03', text: '' } ]
      });
      expect(viewEntries().map(e => e.id)).to.deep.equal([0, 1]);
      app.entryId = 0;
      expect(selected()[0]).to.equal(app.entries[1]);
      expect(selected()[1]).to.equal(1);
    });

    it('should not select a deleted entry', () => {
      seed({ view: '/entry', entries: [{ id: 0, date: '2020-01-03', text: '', deleted: true }] });
      app.entryId = 0;
      expect(selected()[0]).to.be.undefined;
    });

    it('should index an entry in viewEntries() when view is not /new (indexes are the view\'s)', () => {
      seed({
        view: '/entries',
        entries: [
          { id: 0, date: '2020-01-03', text: '', deleted: true },
          { id: 1, date: '2020-01-02', text: '' },
          { id: 2, date: '2020-01-01', text: '' }
        ]
      });
      app.entryId = 2;
      expect(selected()[0]).to.equal(viewEntries()[1]);
      expect(selected()[1]).to.equal(1);    // index 1 in the view, index 2 in app.entries
    });

  });

  describe('newEntry', () => {

    it('should create a blank entry, put it first in entries, and select it', () => {
      seed({ view: '/new', entries: [{ id: 0, date: '2000-01-01', text: 'old' }] });
      const start = Date.now();

      newEntry();
      const entry = selected()[0];
      expect(entry.text).to.equal('');
      expect(entry.needsSync).to.be.true;
      expect(entry.newEntry).to.be.true;
      expect(entry).to.not.have.property('slideIn');
      expect(app.fresh).to.deep.equal([entry.id]);
      expect(entry.id).to.be.at.least(start);
      expect(entry.date).to.equal(new Date().toLocaleDateString('en-CA'));
      expect(app.entries[0]).to.equal(entry);
      expect(app.entries[1].id).to.equal(0);
      // what the old `.set` callback did
      expect(selected()[1]).to.equal(0);
    });

  });

  describe('search text', () => {

    it('recomputes viewEntries from the new query', () => {
      seed({ view: '/search', entries: [
        { id: 1, date: '2020-01-01', text: 'beach day' },
        { id: 2, date: '2020-01-02', text: 'office' }
      ] });
      app.filterText = 'beach';
      expect(ids(viewEntries())).to.deep.equal([1]);
    });

  });

  describe('shiftEntry', () => {
    let replaceSpy;
    beforeEach(() => { replaceSpy = sinon.spy(history, 'replaceState'); });
    afterEach(() => replaceSpy.restore());

    const three = [{ id: 1 }, { id: 2 }, { id: 3 }];

    it('does nothing on views other than /entry', () => {
      seed({ view: '/entries', entry: { id: 1 }, viewEntries: [{ id: 1 }, { id: 2 }] });
      shiftEntry(1);
      expect(replaceSpy.called).to.be.false;
    });

    it('does nothing while a dialog is open', () => {
      seed({ view: '/entry', entry: { id: 2 }, viewEntries: three });
      for(const dialogMode of ['delete', 'menu', 'logout']) {
        app.dialogMode = dialogMode;
        shiftEntry(1);
        shiftEntry(-1);
      }
      expect(replaceSpy.called).to.be.false;
    });

    it('does nothing when count is 0', () => {
      seed({ view: '/entry', entry: { id: 1 }, viewEntries: [{ id: 1 }, { id: 2 }] });
      shiftEntry(0);
      expect(replaceSpy.called).to.be.false;
    });

    it('does nothing when there is no current entry', () => {
      seed({ view: '/entry', entry: undefined, viewEntries: [{ id: 1 }] });
      shiftEntry(1);
      expect(replaceSpy.called).to.be.false;
    });

    it('replaces history with the next entry id when count is 1', () => {
      seed({ view: '/entry', entry: { id: 1 }, viewEntries: three });
      shiftEntry(1);
      expect(replaceSpy.calledOnce).to.be.true;
      expect(replaceSpy.args[0][2]).to.equal('/entry/2');
      expect(location.pathname).to.equal('/entry/2');
    });

    it('replaces history with the prior entry id when count is -1', () => {
      seed({ view: '/entry', entry: { id: 2 }, viewEntries: three });
      shiftEntry(-1);
      expect(replaceSpy.args[0][2]).to.equal('/entry/1');
    });

    it('does not navigate past the end of viewEntries', () => {
      seed({ view: '/entry', entry: { id: 3 }, viewEntries: three });
      shiftEntry(1);
      expect(replaceSpy.called).to.be.false;
    });

    it('does not navigate before the start of viewEntries', () => {
      seed({ view: '/entry', entry: { id: 1 }, viewEntries: three });
      shiftEntry(-1);
      expect(replaceSpy.called).to.be.false;
    });
  });

  describe('toggleFavorite', () => {
    // The success path (clearing needsSync) is covered by the updateEntry tests.
    beforeEach(() => mockUpdateEntry(0));

    it('delegates to updateEntry: marks favorited, sets needsSync, and PATCHes only that field', async () => {
      const entry = { id: 0, date: '2020-01-01', text: 'a', favorited: false };
      seed({ entry, entries: [entry] });

      toggleFavorite(entry);

      expect(selected()[0].favorited).to.be.true;
      expect(selected()[0].needsSync).to.be.true;
      expect(selected()[0].id).to.equal(0);
      expect(app.entries[0].favorited).to.be.true;
      await settleNetwork();
      expect(lastBody('/api/entry/0')).to.deep.equal({ favorited: true });
    });

    // The entry on screen is looked up by id in entries, not in the filtered list, so leaving the list cannot unmount it.
    it('keeps the entry on screen when unfavoriting it drops it out of the favorites filter', () => {
      const entry = { id: 0, date: '2020-01-01', text: 'a', favorited: true };
      seed({ view: '/entry', filter: 'favorites', entry, entries: [entry] });
      expect(viewEntries().length).to.equal(1);

      toggleFavorite(entry);

      expect(viewEntries().length).to.equal(0);
      expect(selected()[0]).to.include({ id: 0, favorited: false });
    });

    it('keeps the entry on screen when an edit stops it matching the search text', () => {
      const entry = { id: 0, date: '2020-01-01', text: 'beach day' };
      seed({ view: '/entry', filterText: 'beach', entry, entries: [entry] });
      expect(viewEntries().length).to.equal(1);

      updateEntry(0, 'text', 'mountain day');

      expect(viewEntries().length).to.equal(0);
      expect(selected()[0].text).to.equal('mountain day');
    });

    // Changed: the original always copied the updated entry into state.entry;
    // now only the entry on screen is mirrored (favoriting from the list, or a
    // late save for an entry the user left, must not select it).
    it('leaves selected()[0] alone when favoriting an entry that is not the active one', () => {
      const other = { id: 5, date: '2019-01-01', text: 'b' };
      seed({ entry: other, entries: [{ id: 0, date: '2020-01-01', text: 'a', favorited: false }, other] });
      toggleFavorite(app.entries[0]);
      expect(selected()[0]).to.equal(other);
      expect(app.entries[0].favorited).to.be.true;
      expect(app.entries[0].needsSync).to.be.true;
    });

    it('does nothing when no entry with that id exists', () => {
      seed({ entries: [{ id: 0, date: '2020-01-01', text: 'a', favorited: false }] });
      const before = app.entries;
      toggleFavorite({ id: 99, favorited: false });
      expect(app.entries).to.equal(before);
      expect(selected()[0]).to.be.undefined;
    });
  });

  describe.skip('toggleSort', () => {   // sort order is switched off
    it('flips desc to asc and clears dialogMode', () => {
      seed({ sort: 'desc', dialogMode: 'menu' });
      toggleSort();
      expect(app.sort).to.equal('asc');
      expect(app.dialogMode).to.equal('');
    });

    it('flips asc to desc and clears dialogMode', () => {
      seed({ sort: 'asc', dialogMode: 'menu' });
      toggleSort();
      expect(app.sort).to.equal('desc');
      expect(app.dialogMode).to.equal('');
    });

    it('re-orders viewEntries (store watcher)', () => {
      seed({ view: '/entries', entries: [
        { id: 2, date: '2020-01-02', text: 'b' },
        { id: 1, date: '2020-01-01', text: 'a' }
      ] });
      toggleSort();
      expect(ids(viewEntries())).to.deep.equal([1, 2]);
    });
  });

  describe('openRandomEntry', () => {
    const daysAgo = n => new Date(Date.now() - n * 864e5).toLocaleDateString('en-CA');
    let random;
    beforeEach(() => { random = sinon.stub(Math, 'random'); });
    afterEach(() => random.restore());
    // Where it goes for the lowest and the highest number Math.random can give.
    const reach = () => [0, 1 - Number.EPSILON / 2].map(n => {
      random.returns(n);
      openRandomEntry();
      return location.pathname;
    });

    it('should pick from every entry older than 30 days, leaving out recent and deleted ones', () => {
      seed({ entries: [
        { id: 1, date: daysAgo(0), text: 'a' },
        { id: 2, date: daysAgo(400), text: '', deleted: true },
        { id: 3, date: daysAgo(40), text: 'c' },
        { id: 4, date: daysAgo(500), text: 'd' },
        { id: 5, date: daysAgo(20), text: 'e' }
      ] });
      expect(reach()).to.deep.equal(['/entry/3', '/entry/4']);
    });

    it('should pick from the recent entries when there are no others', () => {
      seed({ entries: [{ id: 1, date: daysAgo(0), text: 'a' }, { id: 2, date: daysAgo(2), text: 'b' }] });
      expect(reach()).to.deep.equal(['/entry/1', '/entry/2']);
    });

    it('should do nothing when there are no entries', () => {
      const before = location.pathname;
      expect(reach()).to.deep.equal([before, before]);
    });
  });

  describe('clearFilters', () => {
    it('clears filter and filterText', () => {
      seed({ filter: 'favorites', filterText: 'beach' });
      clearFilters();
      expect(app.filter).to.equal('');
      expect(app.filterText).to.equal('');
    });
  });

  describe.skip('exportEntries', () => {   // export is switched off
    let createObjectURL, revokeObjectURL;
    beforeEach(() => {
      createObjectURL = sinon.stub(window.URL, 'createObjectURL').returns('blob:t');
      revokeObjectURL = sinon.stub(window.URL, 'revokeObjectURL');
    });
    afterEach(() => {
      createObjectURL.restore();
      revokeObjectURL.restore();
    });

    it('hands viewEntries() to the export util and closes the dialog', async () => {
      seed({ dialogMode: 'menu', viewEntries: [{ date: '2024-01-01', text: 'Hello' }] });
      exportEntries();
      expect(createObjectURL.calledOnce).to.be.true;
      const blob = createObjectURL.args[0][0];
      expect(await blob.text()).to.equal('2024-01-01\r\n\r\nHello\r\n\r\n\r\n');
      expect(app.dialogMode).to.equal('');
    });

    it('does nothing when there are no viewEntries to export', () => {
      seed({ viewEntries: [] });
      exportEntries();
      expect(createObjectURL.called).to.be.false;
    });
  });

  describe('fresh rows (slide-in)', () => {
    let clock;
    // Fake only timeouts: a faked requestAnimationFrame left pending would leave the scheduler stuck.
    const fake = () => { clock = sinon.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }); };
    afterEach(() => { if(clock) clock.restore(); clock = null; });

    it('newEntry marks only the new entry fresh; the mark waits for the list, then clears 450ms after the list shows it', () => {
      fake();
      seed({ view: '/new', entries: [{ id: 0, date: '2000-01-01', text: 'old' }] });
      newEntry();
      expect(app.fresh).to.deep.equal([selected()[0].id]);
      clock.tick(60000);                     // however long the user spends writing, the row has not been on screen yet
      expect(app.fresh).to.deep.equal([selected()[0].id]);
      handleRouteChange('/entries');         // back on the list
      clock.tick(449);
      expect(app.fresh.length).to.equal(1);
      clock.tick(1);
      expect(app.fresh).to.deep.equal([]);
    });

    it('the first save swaps the client id for the server id and the mark follows it', async () => {
      mockCreateEntry({ id: 777 });
      seed({ view: '/new', entries: [] });
      newEntry();
      const clientId = selected()[0].id;
      expect(app.fresh).to.deep.equal([clientId]);
      createEntry({ ...selected()[0], text: 'hello' });
      await settleNetwork();
      expect(app.entries[0].id).to.equal(777);
      expect(app.fresh).to.deep.equal([777]);
    });

    it('a second mark restarts the window: the first timer must not clear the second batch early', () => {
      fake();
      seed({ view: '/entries', entries: [] });
      newEntry();
      clock.tick(300);
      app.entryId = undefined;
      newEntry();
      clock.tick(300);                       // 600ms after the first mark, 300 after the second
      expect(app.fresh.length, 'second batch still animating').to.equal(1);
      clock.tick(150);
      expect(app.fresh).to.deep.equal([]);
    });

    it('a sync marks every entry that is new from the server (not ones it updated or deleted), then clears them', async () => {
      mockSyncEntries({
        entries: [ { id: 0, deleted: 1 }, { id: 1, date: '2018-01-01', text: 'updated' }, { id: 2, date: '2017-01-01', text: 'new a' }, { id: 3, date: '2016-01-01', text: 'new b' } ],
        timestamp: 4321
      });
      seed({ view: '/entries', timestamp: 1234, entries: [ { id: 0, date: '2019-01-01', text: 'x' }, { id: 1, date: '2015-01-01', text: 'y' } ] });
      getEntries();
      await settleNetwork();
      expect(app.fresh).to.deep.equal([2, 3]);
      await tick(480);
      expect(app.fresh).to.deep.equal([]);
    });

    it('a sync that adds nothing leaves fresh alone', async () => {
      mockSyncEntries({ entries: [{ id: 1, date: '2018-01-01', text: 'updated' }], timestamp: 4321 });
      seed({ timestamp: 1234, entries: [{ id: 1, date: '2015-01-01', text: 'y' }] });
      getEntries();
      await settleNetwork();
      expect(app.fresh).to.deep.equal([]);
    });
  });

});
