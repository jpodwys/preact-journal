import { h } from '../../packages/kyvo/core';
import fetchMock from 'fetch-mock';
import { clear as idbClear, get as idbGet, set as idbSet } from 'idb-keyval';
import { mount, within, fireEvent, waitFor, networkIdle } from '../../../test/mount';
import App from './index';
import { app } from '../../js/app-state';
import { loadEntries } from '../../js/load';
import { saveAccounts } from '../../../test/accounts';
import {
  mockGetAllEntries,
  mockSyncEntries,
  mockCreateEntry,
  mockUpdateEntry,
  mockDeleteEntry,
  mockLogin,
  mockLogout,
  mockEntryApiOffline,
  lastBody
} from '../../../test/api-mocks';

// Was a request with this method sent to any URL?
const sent = method => fetchMock.callHistory.calls().some(({ args: [, options] }) => options && options.method === method);

// Resolves once history.back() has landed.
const goBack = () => new Promise(r => {
  window.addEventListener('popstate', () => r(), { once: true });
  history.back();
});

describe('App — integration journeys', () => {
  let env;

  beforeEach(async () => {
    fetchMock.removeRoutes().clearHistory();
    localStorage.clear();
    await idbClear();
    history.replaceState(null, null, '/entries');
    saveAccounts([{ id: 99, username: 'alice', active: true }]);
  });

  afterEach(async () => {
    if(env) env.cleanup();
    env = null;
    fetchMock.removeRoutes().clearHistory();
    localStorage.clear();
    await idbClear();
    history.replaceState(null, '', '/');
    document.body.onscroll = null;
  });

  async function bootApp () {
    env = mount(h(App, null));
    // The entry point loads the user's cached entries from IndexedDB after the
    // first render; do the same, then wait for the boot requests to finish so no
    // late response lands in the middle of what the test does next.
    await loadEntries();
    await networkIdle();
  }

  // Seed an entry (or list) into the active user's IDB store and set the
  // timestamp so boot routes through syncEntries (which calls
  // syncClientEntries to replay any needsSync rows).
  async function seedEntries (entries) {
    await idbSet('entries_99', entries);
    localStorage.setItem('timestamp_99', '1000');
  }
  const seedEntry = (entry) => seedEntries([entry]);

  // ---- what the user does ----
  const click = async (selector) => fireEvent.click(await env.findBySelector(selector));
  const clickText = async (text) => fireEvent.click(await env.findByText(text));
  const clickButton = async (name) => fireEvent.click(await env.findByRole('button', { name }));
  // The list rows have "Delete entry" and "Toggle favorite" buttons too: this is the one in the page header, which
  // only has them on an entry view.
  async function clickHeaderButton (name) {
    const banner = env.getByRole('banner');
    const button = await within(banner).findByRole('button', { name });
    fireEvent.click(button);
  }
  // Type into the entry editor (the app must be on, or on its way to, an entry view).
  async function typeEntry (text) {
    const et = await env.findBySelector('#et');
    et.innerText = text;
    fireEvent.input(et);
  }

  describe('write new entry', () => {
    describe('online', () => {
      it('writes a new entry and shows it on /entries after navigating back', async () => {
        mockGetAllEntries({ entries: [] });
        mockCreateEntry({ id: 12345 });
        await bootApp();

        await click('a[href="/entry/new"]');
        await typeEntry('first entry');

        await waitFor(() => expect(fetchMock.callHistory.called('/api/entry', { method: 'post' }), 'POST fired').to.be.true);
        expect(lastBody('/api/entry').text).to.equal('first entry');
        await networkIdle(); // the response gives the entry its server id

        await goBack();
        // The editor also holds this text, so look for it in a list row.
        await waitFor(() => expect(env.getByText('first entry').closest('.entry-preview'), 'entry visible on list').to.exist);
        expect(env.queryByText("It's empty in here!")).to.be.null;
      });
    });

    describe('a new entry slides in on the list', () => {
      it('plays the slide-in when you return to the list, however long you were writing, then settles', async () => {
        mockGetAllEntries({ entries: [] });
        mockCreateEntry({ id: 12345 });
        await bootApp();

        await click('a[href="/entry/new"]');
        await typeEntry('first entry');
        // The POST goes out after the 500ms debounce, which is longer than the 450ms animation window.
        await waitFor(() => expect(fetchMock.callHistory.called('/api/entry', { method: 'post' })).to.be.true);
        await networkIdle();

        await goBack();
        const preview = () => env.getByText('first entry').closest('.entry-preview');
        await waitFor(() => expect(preview().classList.contains('fade-right'), 'slides in on return').to.be.true);
        await waitFor(() => expect(preview().classList.contains('fade-right'), 'and the class is removed afterwards').to.be.false);
      });
    });

    describe('offline — write half', () => {
      it('persists the queued entry to IDB with needsSync after the POST fails', async () => {
        mockEntryApiOffline();
        await bootApp();

        await click('a[href="/entry/new"]');
        await typeEntry('offline entry');
        await waitFor(() => expect(sent('POST'), 'POST attempted').to.be.true);
        await networkIdle(); // let it fail

        const stored = await idbGet('entries_99');
        expect(stored).to.be.an('array');
        expect(stored.length).to.equal(1);
        expect(stored[0].text).to.equal('offline entry');
        expect(stored[0].needsSync, 'needsSync set').to.be.true;
        expect(stored[0].newEntry, 'newEntry set').to.be.true;
        expect(stored[0].postPending, 'postPending cleared after failure').to.be.undefined;
      });
    });

    describe('offline — replay half', () => {
      it('replays the queued create on next online boot', async () => {
        const pendingId = Date.now();
        await idbSet('entries_99', [{
          id: pendingId,
          date: '2024-01-01',
          text: 'queued offline',
          newEntry: true,
          needsSync: true
        }]);
        localStorage.setItem('timestamp_99', '1700000000000');

        mockSyncEntries({ entries: [], timestamp: 1700000001000 });
        mockCreateEntry({ id: 99999 });

        await bootApp();

        await waitFor(() => expect(fetchMock.callHistory.called('/api/entry', { method: 'post' }), 'queued POST replayed').to.be.true);
        const body = lastBody('/api/entry');
        expect(body.text).to.equal('queued offline');
        expect(body.date).to.equal('2024-01-01');
      });
    });
  });

  describe('edit entry', () => {
    const seeded = { id: 5, date: '2024-01-01', text: 'original' };

    describe('online', () => {
      it('edits an entry and PATCHes the new text', async () => {
        await seedEntry(seeded);
        mockSyncEntries();
        mockUpdateEntry(5);
        await bootApp();

        await click('a[href="/entry/5"]');
        await typeEntry('edited online');

        await waitFor(() => expect(fetchMock.callHistory.called('/api/entry/5', { method: 'patch' }), 'PATCH fired').to.be.true);
        expect(lastBody('/api/entry/5').text).to.equal('edited online');
      });

      it('leaving the entry within the debounce window still saves the edit', async () => {
        await seedEntry(seeded);
        mockSyncEntries();
        mockUpdateEntry(5);
        await bootApp();

        await click('a[href="/entry/5"]');
        await typeEntry('edited then left');
        await goBack();                          // at once, far inside the 500ms debounce
        await env.findBySelector('a[href="/entry/5"]');

        expect(env.host.querySelector('#et'), 'back on the list').to.not.exist;
        // Deliberately not waited for: leaving the screen must already have sent it.
        expect(fetchMock.callHistory.called('/api/entry/5', { method: 'patch' }), 'PATCH fired on the way out').to.be.true;
        expect(lastBody('/api/entry/5').text).to.equal('edited then left');
      });
    });

    describe('offline — write half', () => {
      it('persists the edit to IDB with needsSync after PATCH fails', async () => {
        await seedEntry(seeded);
        mockEntryApiOffline();
        await bootApp();

        await click('a[href="/entry/5"]');
        await typeEntry('edited offline');
        await waitFor(() => expect(sent('PATCH'), 'PATCH attempted').to.be.true);
        await networkIdle(); // let it fail

        const stored = await idbGet('entries_99');
        expect(stored.length).to.equal(1);
        expect(stored[0].text).to.equal('edited offline');
        expect(stored[0].needsSync).to.be.true;
      });
    });

    describe('offline — replay half', () => {
      it('replays the queued edit on boot', async () => {
        await idbSet('entries_99', [{
          ...seeded,
          text: 'edited offline',
          needsSync: true
        }]);
        localStorage.setItem('timestamp_99', '1000');

        mockSyncEntries();
        mockUpdateEntry(5);

        await bootApp();

        await waitFor(() => expect(fetchMock.callHistory.called('/api/entry/5', { method: 'patch' }), 'queued PATCH replayed').to.be.true);
        expect(lastBody('/api/entry/5').text).to.equal('edited offline');
      });
    });
  });

  describe('entries that arrive while one is open', () => {
    it('keeps the editor, and what is typed in it, when its place in the list changes', async () => {
      await seedEntries([1, 2, 3, 4].map(id => ({ id, date: '2024-01-0' + (9 - id), text: 'entry ' + id })));
      mockSyncEntries();
      await bootApp();
      await click('a[href="/entry/2"]');
      const editor = await env.findBySelector('#et'), beside = () => [...env.host.querySelectorAll('.page[inert] .entry-text')].map(e => e.textContent).sort();
      expect(beside()).to.deep.equal(['entry 1', 'entry 3']);
      editor.innerText = 'typing';

      // One above both, and one on each side of the open entry.
      app.entries = [['2024-02-01', 'top'], ['2024-01-07x', 'before'], ['2024-01-06x', 'after']].map(([date, text], i) => ({ id: 10 + i, date, text })).concat(app.entries);
      await waitFor(() => expect(beside()).to.not.deep.equal(['entry 1', 'entry 3']));
      expect(env.host.querySelector('#et')).to.equal(editor);
      expect(editor.innerText).to.equal('typing');
      expect(beside()).to.deep.equal(['after', 'before']);
    });
  });

  describe('delete entry', () => {
    const seeded = { id: 5, date: '2024-01-01', text: 'will be gone' };

    describe('online', () => {
      it('confirms and deletes an entry, removing it from the list', async () => {
        await seedEntry(seeded);
        mockSyncEntries();
        mockDeleteEntry(5);
        await bootApp();

        await click('a[href="/entry/5"]');
        await clickHeaderButton('Delete entry');
        await env.findByText('Delete this entry?'); // the confirm modal
        await clickText('Delete');

        await waitFor(() => expect(fetchMock.callHistory.called('/api/entry/5', { method: 'delete' }), 'DELETE fired').to.be.true);
        await env.findByText("It's empty in here!"); // back on the list
        expect(env.queryByText('will be gone'), 'row gone from list').to.be.null;
      });
    });

    describe('offline — write half', () => {
      it('marks the entry deleted in IDB after DELETE fails', async () => {
        await seedEntry(seeded);
        mockEntryApiOffline();
        await bootApp();

        await click('a[href="/entry/5"]');
        await clickHeaderButton('Delete entry');
        await env.findByText('Delete this entry?');
        await clickText('Delete');
        await waitFor(() => expect(sent('DELETE'), 'DELETE attempted').to.be.true);
        await networkIdle(); // let it fail

        const stored = await idbGet('entries_99');
        // Splice only happens on DELETE success; offline keeps the row with
        // deleted: true so the next online boot can replay it.
        expect(stored.length).to.equal(1);
        expect(stored[0].deleted, 'deleted flag set').to.be.true;
        expect(stored[0].needsSync, 'needsSync set').to.be.true;
        expect(stored[0].text).to.equal('');
      });
    });

    describe('offline — replay half', () => {
      it('replays the queued delete on boot', async () => {
        await idbSet('entries_99', [{
          id: 5, date: '2024-01-01', text: '', deleted: true, needsSync: true
        }]);
        localStorage.setItem('timestamp_99', '1000');

        mockSyncEntries();
        mockDeleteEntry(5);

        await bootApp();

        await waitFor(() => expect(fetchMock.callHistory.called('/api/entry/5', { method: 'delete' }), 'queued DELETE replayed').to.be.true);
      });
    });
  });

  describe('delete from a list row', () => {
    const rows = [
      { id: 1, date: '2024-01-03', text: 'first row', favorited: false },
      { id: 2, date: '2024-01-02', text: 'second row', favorited: false },
      { id: 3, date: '2024-01-01', text: 'third row', favorited: false }
    ];
    const row = id => env.host.querySelector(`a[href="/entry/${id}"]`);
    const clickRowButton = async (id, name) => {
      const link = await env.findBySelector(`a[href="/entry/${id}"]`);
      fireEvent.click(within(link.closest('.entry-preview')).getByRole('button', { name }));
    };
    const confirmDelete = async () => {
      await env.findByText('Delete this entry?');
      await clickText('Delete');
    };
    const expectOnlyDeleted = async (id) => {
      await waitFor(() => expect(fetchMock.callHistory.called(`/api/entry/${id}`, { method: 'delete' }), 'DELETE fired').to.be.true);
      await networkIdle();
      await waitFor(() => expect(row(id), 'row gone').to.be.null);
      const left = rows.map(r => r.id).filter(i => i !== id);
      expect(app.entries.map(e => e.id)).to.deep.equal(left);
      expect(fetchMock.callHistory.calls().filter(({ args: [, o] }) => o && o.method === 'DELETE').length).to.equal(1);
    };

    beforeEach(async () => {
      await seedEntries(rows);
      mockSyncEntries();
    });

    it('deletes the row that was clicked, not another', async () => {
      mockDeleteEntry(2);
      await bootApp();

      await clickRowButton(2, 'Delete entry');
      await confirmDelete();

      await expectOnlyDeleted(2);
      expect(location.pathname).to.equal('/entries');
    });

    it('deletes the clicked row after another entry was open', async () => {
      mockDeleteEntry(3);
      await bootApp();

      await click('a[href="/entry/1"]');
      await env.findBySelector('#et');
      await goBack();
      await clickRowButton(3, 'Delete entry');
      await confirmDelete();

      await expectOnlyDeleted(3);
    });

    it('keeps the entry on Cancel, then deletes a different one', async () => {
      mockDeleteEntry(2);
      await bootApp();

      await clickRowButton(1, 'Delete entry');
      await env.findByText('Delete this entry?');
      await clickText('Cancel');
      await waitFor(() => expect(env.queryByText('Delete this entry?')).to.be.null);
      await clickRowButton(2, 'Delete entry');
      await confirmDelete();

      await expectOnlyDeleted(2);
    });

    it('deletes from search results', async () => {
      mockDeleteEntry(2);
      await bootApp();

      await click('header a[href="/search"]');
      fireEvent.input(await env.findBySelector('#fi'), 'second');
      await waitFor(() => expect(env.host.querySelectorAll('.entry-preview').length).to.equal(1));
      await clickRowButton(2, 'Delete entry');
      await confirmDelete();

      await expectOnlyDeleted(2);
      expect(location.pathname).to.equal('/entries');
    });

    it('favorites the row that was clicked', async () => {
      mockUpdateEntry(2);
      await bootApp();

      await clickRowButton(2, 'Toggle favorite');

      await waitFor(() => expect(fetchMock.callHistory.called('/api/entry/2', { method: 'patch' })).to.be.true);
      await networkIdle();
      expect(app.entries.map(e => !!e.favorited)).to.deep.equal([false, true, false]);
    });
  });

  describe('toggle favorite', () => {
    const seeded = { id: 5, date: '2024-01-01', text: 'fave me', favorited: false };

    describe('online', () => {
      it('toggles favorite via header star and PATCHes the change', async () => {
        await seedEntry(seeded);
        mockSyncEntries();
        mockUpdateEntry(5);
        await bootApp();

        await click('a[href="/entry/5"]');
        await clickHeaderButton('Toggle favorite');

        await waitFor(() => expect(within(env.getByRole('banner')).getByRole('button', { name: 'Toggle favorite' }).getAttribute('icon'), 'star is now filled').to.equal('star-filled'));
        expect(fetchMock.callHistory.called('/api/entry/5', { method: 'patch' }), 'PATCH fired').to.be.true;
        expect(lastBody('/api/entry/5')).to.deep.equal({ favorited: true });
      });
    });

    describe('offline — write half', () => {
      it('persists the favorite toggle to IDB with needsSync after PATCH fails', async () => {
        await seedEntry(seeded);
        mockEntryApiOffline();
        await bootApp();

        await click('a[href="/entry/5"]');
        await clickHeaderButton('Toggle favorite');
        await waitFor(() => expect(sent('PATCH'), 'PATCH attempted').to.be.true);
        await networkIdle(); // let it fail

        const stored = await idbGet('entries_99');
        expect(stored[0].favorited).to.be.true;
        expect(stored[0].needsSync).to.be.true;
      });
    });

    describe('offline — replay half', () => {
      it('replays the queued favorite toggle on boot via putEntry', async () => {
        await idbSet('entries_99', [{
          ...seeded, favorited: true, needsSync: true
        }]);
        localStorage.setItem('timestamp_99', '1000');

        mockSyncEntries();
        mockUpdateEntry(5);

        await bootApp();
        await waitFor(() => expect(fetchMock.callHistory.called('/api/entry/5', { method: 'patch' }), 'queued PATCH replayed').to.be.true);

        // syncClientEntries routes a non-new, non-deleted needsSync entry
        // through putEntry, which PATCHes the whole entry as the body.
        expect(lastBody('/api/entry/5').favorited).to.be.true;
      });
    });
  });

  describe('search', () => {
    it('typing in the filter narrows the visible list', async () => {
      await seedEntries([
        { id: 1, date: '2024-01-01', text: 'beach day' },
        { id: 2, date: '2024-01-02', text: 'mountain hike' }
      ]);
      mockSyncEntries();
      await bootApp();

      await waitFor(() => expect(env.host.querySelectorAll('.entry-preview').length).to.equal(2));

      await click('header a[href="/search"]');

      // /search with no filter shows the Favorites / On this day menu.
      await env.findByText('Favorites');
      expect(env.host.querySelectorAll('.entry-preview').length).to.equal(0);

      fireEvent.input(await env.findBySelector('#fi'), 'beach');

      await waitFor(() => expect(env.host.querySelectorAll('.entry-preview').length).to.equal(1));
      expect(env.host.querySelector('a[href="/entry/1"]'), 'beach entry visible').to.exist;
    });
  });

  describe('the history of the search menu', () => {
    const openMenu = async () => {
      await seedEntries([{ id: 1, date: '2001-99-99', text: 'liked', favorited: true }, { id: 2, date: '2001-' + new Date().toLocaleDateString('en-CA').slice(5), text: 'this day' }]);
      mockSyncEntries();
      await bootApp();
      await click('header a[href="/search"]');
      await env.findByText('Favorites');
    };
    const rows = () => env.host.querySelectorAll('.entry-preview').length;
    const toList = async () => {
      await goBack();
      await waitFor(() => expect(location.pathname).to.equal('/entries'));
      await waitFor(() => expect(rows()).to.equal(2));
    };

    [['Favorites', 1], [/on this day/i, 2]].forEach(([name, row]) =>
      it(`goes back from ${name} to the menu, and from there to the list`, async () => {
        await openMenu();
        await clickText(name);
        await env.findBySelector(`a[href="/entry/${row}"]`);
        expect(rows()).to.equal(1);

        // By way of an entry, the results are still there.
        await click(`a[href="/entry/${row}"]`);
        await env.findBySelector('#et');
        await goBack();
        await waitFor(() => expect(rows()).to.equal(1));

        await goBack();
        await env.findByText('Favorites');
        expect(location.pathname).to.equal('/search');
        expect(app.filter + app.filterText).to.equal('');
        await toList();
      }));

    it('does not show the menu twice after a search is cleared', async () => {
      await openMenu();
      await clickText('Favorites');
      await env.findBySelector('a[href="/entry/1"]');
      await click('[aria-label="Clear filters"]');
      await env.findByText('Favorites');
      await toList();
    });
  });

  describe('on this day', () => {
    it('the line opens a search for the month and day, and going back shows the whole list', async () => {
      const today = new Date().toLocaleDateString('en-CA'), lastYear = today.slice(0, 4) - 1 + today.slice(4);
      await seedEntries([
        { id: 1, date: today, text: 'written today' },
        { id: 2, date: lastYear, text: 'a year ago' },
        { id: 3, date: '2001-99-99', text: 'mentions ' + lastYear },
        { id: 4, date: '2001-99-98', text: 'some other day' }
      ]);
      mockSyncEntries();
      await bootApp();
      const rows = () => env.host.querySelectorAll('.entry-preview').length;

      await clickText('3 entries on this day');
      await env.findBySelector('#fi');
      expect(env.host.querySelector('#fi').value).to.equal(today.slice(5));
      expect(rows()).to.equal(3);
      expect(location.pathname).to.equal('/search');
      expect(env.getByText('a year ago')).to.exist;
      expect(env.host.querySelector('.on-this-day')).to.be.null;

      await goBack();
      await env.findByText('3 entries on this day');
      expect(rows()).to.equal(4);
      expect(app.filterText).to.equal('');
    });
  });

  describe('login', () => {
    beforeEach(() => {
      // Override outer setup: start logged-out
      localStorage.removeItem('accounts');
      history.replaceState(null, '', '/');
    });

    it('logging in lands on /entries with the user\'s entries fetched', async () => {
      // No pre-seeding: getInitialState's "no-accounts" branch calls
      // clearData() which wipes IDB + localStorage. Post-login entries come
      // from the server response, not local storage.
      mockLogin({ id: 99, username: 'alice' });
      mockGetAllEntries({ entries: [{ id: 11, date: '2024-01-01', text: 'mine' }] });

      await bootApp();

      await env.findByText('Login');

      fireEvent.input(env.host.querySelector('#luser'), 'alice');
      fireEvent.input(env.host.querySelector('#lpass'), 'pass1');
      fireEvent.submit(env.getByRole('form'));

      // login → loginSuccess → activateAccount → IDB get → getEntries → render
      await env.findBySelector('a[href="/entry/11"]');

      expect(fetchMock.callHistory.called('/api/user/login', { method: 'post' })).to.be.true;

      const accounts = JSON.parse(localStorage.getItem('accounts'));
      expect(accounts).to.have.length(1);
      expect(accounts[0].id).to.equal(99);
      expect(accounts[0].active).to.be.true;
    });
  });

  describe('random entry', () => {
    it('opens an entry from the search screen, with its neighbours a step away, and goes back to that screen', async () => {
      const today = new Date().toLocaleDateString('en-CA');
      await seedEntries([
        { id: 1, date: today, text: 'written today' },
        { id: 2, date: '2001-06-02', text: 'long ago' }
      ]);
      mockSyncEntries();
      await bootApp();

      await click('header a[href="/search"]');
      await clickText('Random entry');
      await waitFor(() => expect(env.host.querySelector('#et').innerText).to.equal('long ago'));
      // The pages beside it, if they are drawn, have the button too.
      fireEvent.click([...env.host.querySelectorAll('[aria-label="Previous entry"]')].find(el => !el.closest('[inert]')));
      await waitFor(() => expect(env.host.querySelector('#et').innerText).to.equal('written today'));

      await goBack();
      await env.findByText('Random entry');
      expect(location.pathname).to.equal('/search');
    });
  });

  describe('account switch', () => {
    beforeEach(async () => {
      localStorage.clear();
      saveAccounts([
        { id: 1, username: 'alice', active: true },
        { id: 2, username: 'bob', active: false }
      ]);
      await idbSet('entries_1', [{ id: 11, date: '2024-01-01', text: 'alice entry' }]);
      await idbSet('entries_2', [{ id: 22, date: '2024-01-02', text: 'bob entry' }]);
    });

    it('switching accounts loads the new user\'s entries', async () => {
      mockGetAllEntries({ entries: [] });

      await bootApp();

      await env.findBySelector('a[href="/entry/11"]'); // alice's entry
      fireEvent.click(env.getByRole('button', { name: 'Menu' }));
      await clickText('Switch');

      await env.findBySelector('a[href="/entry/22"]'); // bob's entry
      expect(env.host.querySelector('a[href="/entry/11"]'), 'alice entry gone').to.not.exist;

      const accounts = JSON.parse(localStorage.getItem('accounts'));
      expect(accounts.find(a => a.id === 2).active).to.be.true;
      expect(accounts.find(a => a.id === 1).active).to.be.false;
    });
  });

  describe('by month', () => {
    it('opens a month from the search screen, and goes back to the months and then to an empty search', async () => {
      await seedEntries([
        { id: 1, date: '2021-06-01', text: 'beach day' },
        { id: 2, date: '2021-06-20', text: 'mountain hike' },
        { id: 3, date: '2020-02-02', text: 'snow' }
      ]);
      mockSyncEntries();
      await bootApp();

      await click('header a[href="/search"]');
      await clickText('By month');
      const year = (await env.findByText('2021')).closest('section');
      fireEvent.click(within(year).getByText('Jun').closest('button'));
      await waitFor(() => expect(env.host.querySelectorAll('.entry-preview').length).to.equal(2));
      expect(env.host.querySelector('#fi').value).to.equal('2021-06');

      await goBack();
      await env.findByText('2020');
      await goBack();
      await env.findByText('Favorites');
      expect(app.filterText).to.equal('');
    });
  });

  describe('logout', () => {
    const storedAccounts = () => JSON.parse(localStorage.getItem('accounts') || '[]');
    const logOut = async () => {
      await clickButton('Menu');
      await clickText('Logout');            // closes the menu, then opens the confirm dialog
      // The menu's "Logout" is on screen until the next frame, so wait for the dialog itself.
      await env.findByText('Logout?');
      fireEvent.click(env.getByRole('button', { name: 'Logout' }));
    };

    it('logging out the only account lands on the login page and forgets the account', async () => {
      mockGetAllEntries({ entries: [] });
      mockLogout();
      await bootApp();

      await logOut();

      await env.findByText('Login');
      expect(fetchMock.callHistory.called('/api/user/logout', { method: 'post' }), 'logout POST fired').to.be.true;
      expect(location.pathname).to.equal('/');
      expect(storedAccounts()).to.have.length(0);
    });

    it('logging out one of two accounts switches to the other and keeps only it', async () => {
      localStorage.clear();
      saveAccounts([
        { id: 1, username: 'alice', active: true },
        { id: 2, username: 'bob', active: false }
      ]);
      await idbSet('entries_1', [{ id: 11, date: '2024-01-01', text: 'alice entry' }]);
      await idbSet('entries_2', [{ id: 22, date: '2024-01-02', text: 'bob entry' }]);
      mockGetAllEntries({ entries: [] });
      mockLogout();
      await bootApp();
      await env.findBySelector('a[href="/entry/11"]'); // alice's entry

      await logOut();

      await env.findBySelector('a[href="/entry/22"]'); // bob's entry
      expect(env.host.querySelector('a[href="/entry/11"]'), 'alice entry gone').to.not.exist;
      const accounts = storedAccounts();
      expect(accounts.map(a => a.id)).to.deep.equal([2]);
      expect(accounts[0].active).to.be.true;
    });
  });

  describe('the scroll position', () => {
    it('is kept when going back, each time, to search results as well as to the list', async () => {
      await seedEntries(Array.from({ length: 200 }, (_, i) => ({ id: i + 1, date: '2001-99-99', text: 'row ' + i })));
      mockSyncEntries();
      await bootApp();
      const openAndBack = async y => {
        await env.findBySelector('a[href="/entry/1"]');
        scrollTo(0, y);
        await waitFor(() => expect(env.host.querySelector('a[href="/entry/1"]')).to.be.null);   // the rows further down are drawn
        fireEvent.click(env.host.querySelector('.entry-preview a'));
        await env.findBySelector('#et');
        expect(scrollY).to.equal(0);
        await goBack();
        await waitFor(() => expect(scrollY).to.equal(y));
        scrollTo(0, 0);
      };
      await openAndBack(5000);
      await openAndBack(7000);

      await click('header a[href="/search"]');
      fireEvent.input(await env.findBySelector('#fi'), 'row');
      await openAndBack(6000);
    });
  });

  describe('expired session', () => {
    const storedAccounts = () => JSON.parse(localStorage.getItem('accounts') || '[]');

    it('a 401 on the only account marks it expired and shows the login page', async () => {
      await seedEntry({ id: 5, date: '2024-01-01', text: 'kept locally' });
      mockSyncEntries({ httpStatus: 401 });
      await bootApp();

      await env.findByText('Login');
      expect(location.pathname).to.equal('/');
      const accounts = storedAccounts();
      expect(accounts).to.have.length(1);
      expect(accounts[0]).to.include({ id: 99, expired: true, active: false });
    });

    it('a 401 with another valid account switches to it', async () => {
      localStorage.clear();
      saveAccounts([
        { id: 1, username: 'alice', active: true },
        { id: 2, username: 'bob', active: false }
      ]);
      await idbSet('entries_1', [{ id: 11, date: '2024-01-01', text: 'alice entry' }]);
      await idbSet('entries_2', [{ id: 22, date: '2024-01-02', text: 'bob entry' }]);
      localStorage.setItem('timestamp_1', '1000');
      mockSyncEntries({ httpStatus: 401 });
      await bootApp();

      await env.findBySelector('a[href="/entry/22"]'); // bob's entry
      const accounts = storedAccounts();
      expect(accounts.find(a => a.id === 1)).to.include({ expired: true, active: false });
      expect(accounts.find(a => a.id === 2).active).to.be.true;
    });
  });
});
