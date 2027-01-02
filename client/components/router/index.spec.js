import { h } from '../../packages/kyvo/core';
import { mount, waitFor } from '../../../test/mount';
import Router from './index';

// Which screen each URL shows. How navigation happens (clicks, back and forward) is covered in js/navigation.
describe('Router', () => {
  let env;
  const originalPathname = location.pathname;

  afterEach(() => {
    if(env) env.cleanup();
    env = null;
    history.replaceState(null, null, originalPathname);
  });

  // Mounts <Router /> alone at `path`, logged in unless `state` says otherwise.
  const at = (path, state) => {
    history.replaceState(null, null, path);
    env = mount(h(Router, null), { state: { userId: '99', ...state } });
  };

  it('shows the login form at /', async () => {
    at('/', { userId: '' });
    await env.findByText('Login');
    expect(env.queryByText('Cancel')).to.be.null;
  });

  it('shows the login form with a Cancel button at /switch', async () => {
    at('/switch');
    await env.findByText('Cancel');
  });

  it('shows the list at /entries', async () => {
    at('/entries');
    await env.findByText("It's empty in here!");
  });

  it('shows the search menu at /search', async () => {
    at('/search');
    await env.findByText('No entries on this day');
  });

  it('shows that entry in the editor at /entry/:id', async () => {
    at('/entry/5', { entries: [{ id: 5, date: '2024-01-01', text: 'the fifth' }] });
    await waitFor(() => expect(env.host.querySelector('#et').textContent).to.equal('the fifth'));
  });

  it('shows the editor at /entry/new', async () => {
    at('/entry/new');
    await env.findBySelector('#et');
  });

  it('redirects an unknown URL to the list without showing the editor\'s not-found message', async () => {
    at('/no-such-path');
    expect(env.queryByText("Looks like that doesn't exist!")).to.be.null;
    await env.findByText("It's empty in here!");
    expect(location.pathname).to.equal('/entries');
  });
});
