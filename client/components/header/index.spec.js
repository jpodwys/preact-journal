import { h } from '../../packages/kyvo/core';
import fetchMock from 'fetch-mock';
import { mount, fireEvent, waitFor } from '../../../test/mount';
import { mockUpdateEntry, lastBody } from '../../../test/api-mocks';
import { app, selected } from '../../js/app-state';
import Header from './index';

describe('header', () => {
  let env;
  afterEach(() => {
    if(env) env.cleanup();
    env = null;
    fetchMock.removeRoutes().clearHistory();
  });

  function mountHeader (state) {
    return mount(h(Header, null), { state });
  }

  const SEARCH_VIEW_DEFAULTS = {
    userId: '1',
    view: '/search',
    viewEntries: [],
    filter: '',
    filterText: ''
  };

  describe('hidden', () => {
    it('renders nothing when not logged in', () => {
      env = mountHeader({ userId: '', view: '/entries' });
      expect(env.queryByRole('banner')).to.not.exist;
    });

    it('renders nothing on /switch even when logged in', () => {
      env = mountHeader({ userId: '1', view: '/switch' });
      expect(env.queryByRole('banner')).to.not.exist;
    });

    it('appears once the store says the user is logged in', async () => {
      env = mountHeader({ userId: '', view: '/entries' });
      app.userId = '1';
      await env.findByRole('banner');
    });
  });

  describe('on /entries', () => {
    it('shows the entry count, the search link, and the FAB add button', () => {
      env = mountHeader({
        userId: '1',
        view: '/entries',
        viewEntries: [{}, {}, {}]
      });
      expect(env.getByText('3 Entries')).to.exist;
      expect(env.getByRole('link', { name: 'Search' })).to.exist;
      expect(env.getByRole('link', { name: 'New entry' })).to.exist;
      expect(env.host.querySelector('.add-entry')).to.exist;
      expect(env.queryByRole('form', { name: 'Search' })).to.not.exist;
    });

    it('is the add button itself that links to /entry/new, with the icon inside it', () => {
      env = mountHeader({ userId: '1', view: '/entries', viewEntries: [] });
      const add = env.getByRole('link', { name: 'New entry' });
      expect(add.classList.contains('add-entry')).to.be.true;
      expect(add.getAttribute('href')).to.equal('/entry/new');
      expect(add.querySelector('svg')).to.exist;
    });

    it('lays the count, search link and menu out as direct children of the banner', () => {
      env = mountHeader({ userId: '1', view: '/entries', viewEntries: [{}] });
      const banner = env.getByRole('banner');
      expect(env.getByText('1 Entries').parentElement).to.equal(banner);
      expect(env.getByRole('link', { name: 'Search' }).parentElement).to.equal(banner);
      expect(env.getByRole('button', { name: 'Menu' }).parentElement).to.equal(banner);
    });

    it('does not show a back link', () => {
      env = mountHeader({ userId: '1', view: '/entries', viewEntries: [] });
      expect(env.queryByRole('link', { name: 'Back' })).to.not.exist;
    });

    it('updates the count when entries are written to the store', async () => {
      env = mountHeader({ userId: '1', view: '/entries' });
      expect(env.getByText('0 Entries')).to.exist;
      // viewEntries is computed by the app-state watcher from entries.
      app.entries = [{ id: 1, date: '2024-01-02', text: 'a' }, { id: 2, date: '2024-01-01', text: 'b' }];
      await env.findByText('2 Entries');
    });

    it('clicking the menu icon opens the menu dialog', () => {
      env = mountHeader({ userId: '1', view: '/entries' });
      fireEvent.click(env.getByRole('button', { name: 'Menu' }));
      expect(app.dialogMode).to.equal('menu');
    });
  });

  describe('on /search', () => {
    it('renders the search form with input, count and clear control', () => {
      env = mountHeader({
        userId: '1',
        view: '/search',
        entries: [{ id: 1, date: '2024-01-01', text: 'foo one' }, { id: 2, date: '2024-01-02', text: 'foo two' }],
        filter: '',
        filterText: 'foo'
      });
      expect(env.getByRole('form', { name: 'Search' })).to.exist;
      const input = env.getByRole('textbox');
      expect(input.value).to.equal('foo');
      expect(env.getByText('2')).to.exist;
      expect(env.getByRole('button', { name: 'Clear filters' })).to.exist;
      expect(env.host.querySelector('.add-entry')).to.not.exist;
    });

    it('puts the filter toggle, input, count and clear control directly in the search form', () => {
      env = mountHeader(SEARCH_VIEW_DEFAULTS);
      const form = env.getByRole('form', { name: 'Search' });
      expect(env.getByRole('button', { name: 'Toggle favorites filter' }).parentElement).to.equal(form);
      expect(env.getByRole('textbox').parentElement).to.equal(form);
      expect(env.getByRole('button', { name: 'Clear filters' }).parentElement).to.equal(form);
      expect(form.querySelector('.search-entry-count').parentElement).to.equal(form);
    });

    it('uses star-empty when no filter is set', () => {
      env = mountHeader(SEARCH_VIEW_DEFAULTS);
      expect(env.getByRole('button', { name: 'Toggle favorites filter' }).getAttribute('icon')).to.equal('star-empty');
    });

    it('says so, and leaves the star empty, when the list is filtered by this day', () => {
      env = mountHeader(Object.assign({}, SEARCH_VIEW_DEFAULTS, { filter: 'day', filterText: '' }));
      expect(env.host.querySelector('#fi').placeholder).to.equal('On this day');
      expect(env.getByRole('button', { name: 'Toggle favorites filter' }).getAttribute('icon')).to.equal('star-empty');
      fireEvent.click(env.getByRole('button', { name: 'Toggle favorites filter' }));
      expect(app.filter).to.equal('favorites');
    });

    it('uses star-filled when the favorites filter is on', () => {
      env = mountHeader(Object.assign({}, SEARCH_VIEW_DEFAULTS, { filter: 'favorites' }));
      expect(env.getByRole('button', { name: 'Toggle favorites filter' }).getAttribute('icon')).to.equal('star-filled');
    });
  });

  describe('on /entry with an existing entry', () => {
    const entry = { id: 1, text: 'hello', date: '2024-01-01', favorited: true };

    it('shows back, delete and a filled favorite icon, and no FAB', () => {
      env = mountHeader({ userId: '1', view: '/entry', entry });
      expect(env.getByRole('link', { name: 'Back' })).to.exist;
      expect(env.getByRole('button', { name: 'Delete entry' })).to.exist;
      expect(env.getByRole('button', { name: 'Toggle favorite' }).getAttribute('icon')).to.equal('star-filled');
      expect(env.host.querySelector('.add-entry')).to.not.exist;
    });

    it('shows star-empty when the entry is not favorited', () => {
      env = mountHeader({
        userId: '1',
        view: '/entry',
        entry: Object.assign({}, entry, { favorited: false })
      });
      expect(env.getByRole('button', { name: 'Toggle favorite' }).getAttribute('icon')).to.equal('star-empty');
    });

    it('clicking delete opens the delete-confirm modal for this entry', () => {
      env = mountHeader({ userId: '1', view: '/entry', entry, entries: [entry] });
      fireEvent.click(env.getByRole('button', { name: 'Delete entry' }));
      expect(app.dialogMode).to.equal('delete');
      expect(selected()[0].id).to.equal(1);
    });

    it('clicking the favorite icon unfavorites the entry and PATCHes the server', async () => {
      mockUpdateEntry(1);
      env = mountHeader({ userId: '1', view: '/entry', entry, entries: [entry] });
      fireEvent.click(env.getByRole('button', { name: 'Toggle favorite' }));

      expect(selected()[0].favorited).to.equal(false);
      expect(app.entries[0].favorited).to.equal(false);
      expect(fetchMock.callHistory.called('/api/entry/1')).to.be.true;
      expect(lastBody('/api/entry/1')).to.deep.equal({ favorited: false });

      await waitFor(() => expect(env.getByRole('button', { name: 'Toggle favorite' }).getAttribute('icon')).to.equal('star-empty'));
    });
  });

  describe('on /new with a brand-new entry', () => {
    it('does not show delete or favorite icons', () => {
      env = mountHeader({
        userId: '1',
        view: '/new',
        entry: { newEntry: true }
      });
      expect(env.getByRole('link', { name: 'Back' })).to.exist;
      expect(env.queryByRole('button', { name: 'Delete entry' })).to.not.exist;
      expect(env.queryByRole('button', { name: 'Toggle favorite' })).to.not.exist;
    });
  });

  describe('back link on /entry and /search', () => {
    const baseEntry = { id: 1, text: 'hello', date: '2024-01-01' };

    it('back link href is /entries on /entry with no filter or search text', () => {
      env = mountHeader({ userId: '1', view: '/entry', entry: baseEntry });
      expect(env.getByRole('link', { name: 'Back' }).getAttribute('href')).to.equal('/entries');
    });

    it('back link href is /search when filter is active on /entry', () => {
      env = mountHeader({ userId: '1', view: '/entry', entry: baseEntry, filter: 'favorites' });
      expect(env.getByRole('link', { name: 'Back' }).getAttribute('href')).to.equal('/search');
    });

    it('back link href is /search when filterText is set on /entry', () => {
      env = mountHeader({ userId: '1', view: '/entry', entry: baseEntry, filterText: 'beach' });
      expect(env.getByRole('link', { name: 'Back' }).getAttribute('href')).to.equal('/search');
    });

    it('back link href is always /entries on /search regardless of filter', () => {
      env = mountHeader({ userId: '1', view: '/search', filter: 'favorites', filterText: 'x' });
      expect(env.getByRole('link', { name: 'Back' }).getAttribute('href')).to.equal('/entries');
    });

    it('plain click calls history.back() and preventsDefault on the navigation', () => {
      const backStub = sinon.stub(history, 'back');
      try {
        env = mountHeader({ userId: '1', view: '/entry', entry: baseEntry });
        const event = fireEvent.click(env.getByRole('link', { name: 'Back' }));
        expect(backStub.calledOnce).to.be.true;
        expect(event.defaultPrevented).to.be.true;
      } finally {
        backStub.restore();
      }
    });

    it('cmd/ctrl-click does not preventDefault, letting the browser open a new tab', () => {
      const backStub = sinon.stub(history, 'back');
      try {
        env = mountHeader({ userId: '1', view: '/entry', entry: baseEntry });
        const link = env.getByRole('link', { name: 'Back' });
        const event = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0, metaKey: true });
        // Stop the real navigation at the host so the test page stays put,
        // after the link's own handler has had its chance to preventDefault.
        const wasPrevented = [];
        env.host.addEventListener('click', e => { wasPrevented.push(e.defaultPrevented); e.preventDefault(); });
        link.dispatchEvent(event);
        expect(backStub.called).to.be.false;
        expect(wasPrevented).to.deep.equal([false]);
      } finally {
        backStub.restore();
      }
    });
  });

  describe('share icon on /entry', () => {
    const entry = { id: 7, text: 'shareable', date: '2024-05-01' };

    it('renders and calls navigator.share with the entry text when share is supported', () => {
      const original = Object.getOwnPropertyDescriptor(navigator, 'share');
      const shareSpy = sinon.spy();
      // navigator.share is read-only in some browsers; define instead of assign.
      Object.defineProperty(navigator, 'share', { configurable: true, value: shareSpy });
      try {
        env = mountHeader({ userId: '1', view: '/entry', entry });
        const shareIcon = env.getByRole('button', { name: 'Share entry' });
        fireEvent.click(shareIcon);
        expect(shareSpy.calledOnce).to.be.true;
        expect(shareSpy.args[0][0]).to.deep.equal({ text: '2024-05-01 shareable' });
      } finally {
        if(original) Object.defineProperty(navigator, 'share', original);
        else delete navigator.share;
      }
    });

    // /entry/999, or an entry a sync from another device just removed: the page says it doesn't exist.
    it('is not rendered when the entry does not exist', () => {
      const original = Object.getOwnPropertyDescriptor(navigator, 'share');
      Object.defineProperty(navigator, 'share', { configurable: true, value: sinon.spy() });
      try {
        env = mountHeader({ userId: '1', view: '/entry', entries: [entry], entryId: 999 });
        expect(selected()[0]).to.be.undefined;
        expect(env.queryByRole('button', { name: 'Share entry' })).to.not.exist;
      } finally {
        if(original) Object.defineProperty(navigator, 'share', original);
        else delete navigator.share;
      }
    });

    it('is not rendered when navigator.share is unsupported', () => {
      const original = Object.getOwnPropertyDescriptor(navigator, 'share');
      Object.defineProperty(navigator, 'share', { configurable: true, value: undefined });
      try {
        env = mountHeader({ userId: '1', view: '/entry', entry });
        expect(env.queryByRole('button', { name: 'Share entry' })).to.not.exist;
      } finally {
        if(original) Object.defineProperty(navigator, 'share', original);
        else delete navigator.share;
      }
    });
  });

  describe('search interactions on /search', () => {
    let clock;
    // Fake only timers: rendering runs on requestAnimationFrame, which must stay real.
    beforeEach(() => { clock = sinon.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }); });
    afterEach(() => clock.restore());

    const searchState = (overrides) => Object.assign({}, SEARCH_VIEW_DEFAULTS, overrides);

    it('typing in the filter input writes filterText after the debounce window', () => {
      env = mountHeader(searchState());

      fireEvent.input(env.host.querySelector('#fi'), 'beach');
      expect(app.filterText).to.equal('');
      clock.tick(99);
      expect(app.filterText).to.equal('');
      clock.tick(1);

      expect(app.filterText).to.equal('beach');
    });

    // Leaving search clears the text (app-state's view watcher); a write still pending must not bring it back on /entries.
    it('drops a pending write when search is left before the debounce window ends', () => {
      env = mountHeader(searchState());
      fireEvent.input(env.host.querySelector('#fi'), 'beach');
      clock.tick(50);
      app.view = '/entries';
      clock.tick(50);
      expect(app.filterText).to.equal('');
    });

    it('coalesces a burst of keystrokes into a single write of the last value', () => {
      env = mountHeader(searchState());
      const writes = [];
      let current = app.filterText;
      const input = env.host.querySelector('#fi');
      const record = () => { if(app.filterText !== current) writes.push(current = app.filterText); };

      fireEvent.input(input, 'b');
      clock.tick(50); record();
      fireEvent.input(input, 'be');
      clock.tick(50); record();
      fireEvent.input(input, 'bea');
      clock.tick(99); record();
      clock.tick(1); record();

      expect(writes).to.deep.equal(['bea']);
    });

    it('filtering by text narrows the visible count', async () => {
      env = mountHeader(searchState({
        entries: [
          { id: 1, date: '2024-01-02', text: 'day at the beach' },
          { id: 2, date: '2024-01-01', text: 'rainy' }
        ]
      }));
      expect(env.host.querySelector('.search-entry-count').textContent).to.equal('0');
      fireEvent.input(env.host.querySelector('#fi'), 'beach');
      clock.tick(100);
      await waitFor(() => expect(env.host.querySelector('.search-entry-count').textContent).to.equal('1'));
      // The input keeps what the user typed (its vnode value now matches it).
      expect(env.host.querySelector('#fi').value).to.equal('beach');
    });

    it('clicking the clear icon clears filter and filterText', async () => {
      env = mountHeader(searchState({ filter: 'favorites', filterText: 'beach' }));
      fireEvent.click(env.getByRole('button', { name: 'Clear filters' }));
      expect(app.filter).to.equal('');
      expect(app.filterText).to.equal('');
      await waitFor(() => {
        expect(env.host.querySelector('#fi').value).to.equal('');
        expect(env.getByRole('button', { name: 'Toggle favorites filter' }).getAttribute('icon')).to.equal('star-empty');
      });
    });

    it('clicking the empty-star icon turns the favorites filter on', async () => {
      env = mountHeader(searchState({ filter: '' }));
      fireEvent.click(env.getByRole('button', { name: 'Toggle favorites filter' }));
      expect(app.filter).to.equal('favorites');
      await waitFor(() => expect(env.getByRole('button', { name: 'Toggle favorites filter' }).getAttribute('icon')).to.equal('star-filled'));
    });

    it('clicking the filled-star icon turns the favorites filter off', () => {
      env = mountHeader(searchState({ filter: 'favorites' }));
      fireEvent.click(env.getByRole('button', { name: 'Toggle favorites filter' }));
      expect(app.filter).to.equal('');
    });

    it('submitting the search form blurs the input (closes the soft keyboard)', () => {
      env = mountHeader(searchState());
      const input = env.host.querySelector('#fi');
      const blurSpy = sinon.spy(input, 'blur');
      const event = fireEvent.submit(env.getByRole('form', { name: 'Search' }));
      expect(blurSpy.calledOnce).to.be.true;
      expect(event.defaultPrevented).to.be.true;
    });

    it('a pending search still runs when the header unmounts (a debounced call is never lost)', () => {
      env = mountHeader(searchState());
      fireEvent.input(env.host.querySelector('#fi'), 'beach');
      expect(app.filterText).to.equal('');       // still debouncing
      env.cleanup();
      env = null;
      expect(app.filterText).to.equal('beach');
      clock.tick(200);
      expect(app.filterText).to.equal('beach');
    });
  });
});
