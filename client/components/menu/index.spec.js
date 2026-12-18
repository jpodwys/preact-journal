import { h } from '../../packages/kyvo/core';
import fetchMock from 'fetch-mock';
import { clear as idbClear } from 'idb-keyval';
import { mount, fireEvent, waitFor, waitForElementToBeRemoved } from '../../../test/mount';
import { mockGetAllEntries } from '../../../test/api-mocks';
import { app } from '../../js/app-state';
import Menu from './index';

describe('menu', () => {
  let env;

  function setAccounts (accounts) {
    localStorage.setItem('accounts', JSON.stringify(accounts));
  }
  const getAccounts = () => JSON.parse(localStorage.getItem('accounts')) || [];

  beforeEach(() => {
    localStorage.clear();
    fetchMock.removeRoutes().clearHistory();
  });
  afterEach(async () => {
    if(env) env.cleanup();
    env = null;
    fetchMock.removeRoutes().clearHistory();
    localStorage.clear();
    await idbClear();
    history.replaceState(null, '', '/');
  });

  function mountMenu ({ state = {} } = {}) {
    return mount(h(Menu, null), {
      // `view` goes first: writing a new view resets dialogMode (app-state watcher).
      state: Object.assign({
        view: '/entries',
        dialogMode: 'menu',
        dark: false,
        // sort: 'desc',   // sort order is switched off
        userId: '1'
      }, state)
    });
  }

  it('renders nothing unless dialogMode is "menu"', () => {
    for(const dialogMode of ['', 'modal:delete', 'modal:logout']){
      env = mountMenu({ state: { dialogMode } });
      expect(env.host.querySelector('.modal-dialog')).to.not.exist;
      env.cleanup();
    }
    env = null;
  });

  it('opens when dialogMode is written to the store', async () => {
    env = mountMenu({ state: { dialogMode: '' } });
    app.dialogMode = 'menu';
    await env.findByRole('list');
  });

  describe('menu username', () => {
    it('renders the username as the first menu item', () => {
      setAccounts([{ id: 1, username: 'testuser', active: true }]);
      env = mountMenu();
      expect(env.getByRole('list').firstElementChild.textContent).to.equal('testuser');
    });

    it('renders the correct username when the active account changes', async () => {
      setAccounts([{ id: 1, username: 'alice', active: true }]);
      env = mountMenu();
      expect(env.getByRole('list').firstElementChild.textContent).to.equal('alice');
      app.accounts = [{ id: 1, username: 'bob', active: true }];
      await waitFor(() => expect(env.getByRole('list').firstElementChild.textContent).to.equal('bob'));
    });
  });

  describe('with a single logged-in account', () => {
    let pushSpy;

    beforeEach(() => {
      setAccounts([{ id: 1, username: 'testuser', active: true }]);
      // history.pushState is the boundary navigation crosses on navigation.
      pushSpy = sinon.spy(history, 'pushState');
    });

    afterEach(() => pushSpy.restore());

    it('shows Add (with the person-add icon) and not Switch', () => {
      env = mountMenu();
      const addRow = env.getByText('Add').parentElement;
      expect(addRow.querySelector('svg[icon="person-add"]')).to.exist;
      expect(env.queryByText('Switch')).to.be.null;
    });

    it('closes the menu and routes to /switch when Add is clicked', async () => {
      env = mountMenu();
      fireEvent.click(env.getByText('Add'));
      expect(app.dialogMode).to.not.be.ok;
      expect(pushSpy.calledOnce).to.be.true;
      expect(pushSpy.args[0][2]).to.equal('/switch');
      expect(location.pathname).to.equal('/switch');
      await waitForElementToBeRemoved(() => env.queryByText('Add'));
    });
  });

  describe('with two logged-in accounts', () => {
    beforeEach(() => {
      setAccounts([
        { id: 1, username: 'testuser', active: true },
        { id: 2, username: 'other', active: false }
      ]);
    });

    it('shows Switch (with the people icon) and not Add', () => {
      env = mountMenu();
      const switchRow = env.getByText('Switch').parentElement;
      expect(switchRow.querySelector('svg[icon="people"]')).to.exist;
      expect(env.queryByText('Add')).to.be.null;
    });

    it('closes the menu and switches to the other account when Switch is clicked', async () => {
      mockGetAllEntries({ entries: [] });
      env = mountMenu();
      fireEvent.click(env.getByText('Switch'));
      // The click itself closes the menu (loading the other account would also close it, but only later)...
      expect(app.dialogMode).to.equal('');
      // The account flip is persisted synchronously...
      expect(getAccounts().find(a => a.active).id).to.equal(2);
      await waitForElementToBeRemoved(() => env.queryByText('Switch'));
      // ...and the store follows once the account's cached entries load.
      await waitFor(() => expect(app.userId).to.equal('2'));
      expect(app.accounts.find(a => a.active).username).to.equal('other');
      expect(location.pathname).to.equal('/entries');
      expect(fetchMock.callHistory.called('/api/entries')).to.be.true;
    });

    it('switches to the account that exists now when another tab has replaced the one this tab knew', async () => {
      mockGetAllEntries({ entries: [] });
      env = mountMenu();
      setAccounts([{ id: 1, username: 'testuser', active: false }, { id: 3, username: 'newer', active: true }]);
      fireEvent.click(env.getByText('Switch'));
      await waitFor(() => expect(app.userId).to.equal('3'));
    });

    it('switches to the correct account regardless of stored order', async () => {
      mockGetAllEntries({ entries: [] });
      setAccounts([
        { id: 5, username: 'other', active: false },
        { id: 1, username: 'testuser', active: true }
      ]);
      env = mountMenu();
      fireEvent.click(env.getByText('Switch'));
      expect(getAccounts().find(a => a.active).id).to.equal(5);
      await waitFor(() => expect(app.userId).to.equal('5'));
    });
  });

  it('closes when the overlay is clicked', async () => {
    env = mountMenu();
    fireEvent.click(env.host.querySelector('.modal-overlay'));
    await waitForElementToBeRemoved(() => env.queryByRole('list'));
    expect(env.queryByText('Logout')).to.be.null;
  });

  describe.skip('menu: sort toggle', () => {   // sort order is switched off
    it('shows "Oldest" when sort is desc; clicking flips sort to asc and closes the menu', async () => {
      env = mountMenu({ state: { sort: 'desc' } });
      expect(env.queryByText('Latest')).to.be.null;
      fireEvent.click(env.getByText('Oldest'));
      expect(app.sort).to.equal('asc');
      await waitForElementToBeRemoved(() => env.queryByRole('list'));
    });

    it('shows "Latest" when sort is asc; clicking flips sort to desc', () => {
      env = mountMenu({ state: { sort: 'asc' } });
      expect(env.queryByText('Oldest')).to.be.null;
      fireEvent.click(env.getByText('Latest'));
      expect(app.sort).to.equal('desc');
    });

    it('hides the sort item on /entry', () => {
      env = mountMenu({ state: { view: '/entry' } });
      expect(env.queryByText('Oldest')).to.be.null;
      expect(env.queryByText('Latest')).to.be.null;
    });

    it('hides the sort item on /new', () => {
      env = mountMenu({ state: { view: '/new' } });
      expect(env.queryByText('Oldest')).to.be.null;
      expect(env.queryByText('Latest')).to.be.null;
    });
  });

  describe('menu: dark mode toggle', () => {
    afterEach(() => document.body.classList.remove('dark'));

    it('shows "Dark" with the contrast icon when dark is false; clicking turns dark mode on', async () => {
      env = mountMenu({ state: { dark: false } });
      const row = env.getByText('Dark').parentElement;
      expect(row.querySelector('svg[icon="contrast"]')).to.exist;
      fireEvent.click(env.getByText('Dark'));
      expect(app.dark).to.be.true;
      expect(localStorage.getItem('dark')).to.equal('true');
      expect(document.body.classList.contains('dark')).to.be.true;
      await waitForElementToBeRemoved(() => env.queryByRole('list'));
    });

    it('shows "Light" with the contrast icon when dark is true', () => {
      env = mountMenu({ state: { dark: true } });
      const row = env.getByText('Light').parentElement;
      expect(row.querySelector('svg[icon="contrast"]')).to.exist;
      expect(env.queryByText('Dark')).to.be.null;
    });
  });

  describe.skip('menu: export', () => {   // export is switched off
    let clock, createObjectURL;
    // Faking setTimeout keeps the deferred anchor.click() (the download) from running.
    beforeEach(() => {
      clock = sinon.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      createObjectURL = sinon.stub(URL, 'createObjectURL').returns('blob:test');
    });
    afterEach(() => { clock.restore(); createObjectURL.restore(); });

    it('clicking Export builds a text file of the visible entries and closes the menu', async () => {
      env = mountMenu({ state: { viewEntries: [{ id: 1, date: '2024-01-01', text: 'hello' }] } });
      fireEvent.click(env.getByText('Export'));
      expect(createObjectURL.calledOnce).to.be.true;
      expect(app.dialogMode).to.not.be.ok;
      await waitForElementToBeRemoved(() => env.queryByRole('list'));
      const text = await createObjectURL.args[0][0].text();
      expect(text).to.equal('2024-01-01\r\n\r\nhello\r\n\r\n\r\n');
    });

    it('hides Export on /entry', () => {
      env = mountMenu({ state: { view: '/entry' } });
      expect(env.queryByText('Export')).to.be.null;
    });

    it('hides Export on /new', () => {
      env = mountMenu({ state: { view: '/new' } });
      expect(env.queryByText('Export')).to.be.null;
    });
  });

  it('clicking Logout closes the menu and asks for the logout confirmation', async () => {
    env = mountMenu();
    fireEvent.click(env.getByText('Logout'));
    expect(app.dialogMode).to.equal('modal:logout');
    await waitForElementToBeRemoved(() => env.queryByRole('list'));
  });
});
