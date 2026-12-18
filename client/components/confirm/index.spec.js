import { h } from '../../packages/kyvo/core';
import fetchMock from 'fetch-mock';
import { clear as idbClear } from 'idb-keyval';
import { mount, fireEvent, waitFor, waitForElementToBeRemoved } from '../../../test/mount';
import { mockDeleteEntry, mockLogout } from '../../../test/api-mocks';
import { app, selected } from '../../js/app-state';
import Confirm from './index';

describe('confirm', () => {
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

  function mountConfirm ({ state = {} } = {}) {
    return mount(h(Confirm, null), {
      // `view` goes first: writing a new view resets dialogMode (app-state watcher).
      state: Object.assign({
        view: '/entries',
        dialogMode: '',
        dark: false,
        // sort: 'desc',   // sort order is switched off
        userId: '1'
      }, state)
    });
  }

  it('renders nothing when dialogMode is empty or "menu"', () => {
    for(const dialogMode of ['', 'menu']){
      env = mountConfirm({ state: { dialogMode } });
      expect(env.host.querySelector('.modal-dialog')).to.not.exist;
      env.cleanup();
    }
    env = null;
  });

  describe('modal mode: delete', () => {
    const entry = { id: 5, date: '2024-01-01', text: 'gone' };

    it('renders the delete-entry confirmation when dialogMode is "modal:delete"', () => {
      env = mountConfirm({ state: { dialogMode: 'modal:delete', entry } });
      expect(env.getByText('Delete this entry?')).to.exist;
      expect(env.getByText('Delete')).to.exist;
      expect(env.getByText('Cancel')).to.exist;
      expect(env.queryByRole('list')).to.not.exist;
    });

    it('renders nothing for modal:delete when there is no entry', () => {
      env = mountConfirm({ state: { dialogMode: 'modal:delete', entry: undefined } });
      expect(env.queryByText('Delete this entry?')).to.be.null;
      expect(env.host.querySelector('.modal-dialog')).to.not.exist;
    });

    it('Cancel clears dialogMode and the modal disappears', async () => {
      env = mountConfirm({ state: { dialogMode: 'modal:delete', entry } });
      fireEvent.click(env.getByText('Cancel'));
      expect(app.dialogMode).to.not.be.ok;
      await waitForElementToBeRemoved(() => env.queryByText('Delete this entry?'));
    });

    it('Delete removes the entry, routes to /entries and sends DELETE for that id', async () => {
      setAccounts([{ id: 1, username: 'testuser', active: true }]);
      mockDeleteEntry(5);
      history.replaceState(null, '', '/entry/5');
      env = mountConfirm({
        state: { view: '/entry', dialogMode: 'modal:delete', entry, entries: [entry] }
      });
      fireEvent.click(env.getByText('Delete'));

      expect(fetchMock.callHistory.called('/api/entry/5')).to.be.true;
      expect(fetchMock.callHistory.lastCall('/api/entry/5').args[1].method).to.equal('DELETE');
      expect(selected()[0]).to.be.undefined;
      expect(app.entries[0]).to.include({ id: 5, deleted: true, needsSync: true });
      expect(location.pathname).to.equal('/entries');

      await waitForElementToBeRemoved(() => env.queryByText('Delete this entry?'));
      await waitFor(() => expect(app.entries).to.deep.equal([]));
    });
  });

  describe('modal mode: logout', () => {
    it('renders the logout confirmation when dialogMode is "modal:logout"', () => {
      env = mountConfirm({ state: { dialogMode: 'modal:logout' } });
      expect(env.getByText('Logout?')).to.exist;
      expect(env.getByText('Logout')).to.exist;
      expect(env.getByText('Cancel')).to.exist;
    });

    it('Cancel hides the logout modal', async () => {
      env = mountConfirm({ state: { dialogMode: 'modal:logout' } });
      fireEvent.click(env.getByText('Cancel'));
      await waitForElementToBeRemoved(() => env.queryByText('Logout?'));
    });

    it('confirming Logout posts to the server, then logs the user out and routes to /', async () => {
      setAccounts([{ id: 1, username: 'testuser', active: true }]);
      mockLogout();
      env = mountConfirm({ state: { dialogMode: 'modal:logout' } });
      fireEvent.click(env.getByText('Logout'));
      expect(fetchMock.callHistory.called('/api/user/logout')).to.be.true;

      await waitForElementToBeRemoved(() => env.queryByText('Logout?'));
      await waitFor(() => {
        expect(getAccounts()).to.deep.equal([]);
        expect(app.userId).to.equal('');
        expect(location.pathname).to.equal('/');
      });
    });
  });

  describe('overlay', () => {
    it('closes the delete-confirm modal when the overlay is clicked', async () => {
      env = mountConfirm({
        state: { dialogMode: 'modal:delete', entry: { id: 1, date: 'd', text: 't' } }
      });
      fireEvent.click(env.host.querySelector('.modal-overlay'));
      await waitForElementToBeRemoved(() => env.queryByText('Delete this entry?'));
      expect(env.host.querySelector('.modal-dialog')).to.not.exist;
    });

    it('closes the logout-confirm modal when the overlay is clicked', async () => {
      env = mountConfirm({ state: { dialogMode: 'modal:logout' } });
      fireEvent.click(env.host.querySelector('.modal-overlay'));
      await waitForElementToBeRemoved(() => env.queryByText('Logout?'));
      expect(env.host.querySelector('.modal-dialog')).to.not.exist;
    });
  });
});
