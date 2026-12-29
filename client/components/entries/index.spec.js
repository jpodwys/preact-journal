import { h } from '../../packages/kyvo/core';
import { mount, waitFor } from '../../../test/mount';
import { app } from '../../js/app-state';
import Entries from './index';

describe('entries', () => {
  let env;
  beforeEach(() => localStorage.clear());
  afterEach(() => { if(env) env.cleanup(); env = null; });

  function mountEntries (state = {}) {
    return mount(h(Entries, null), {
      state: Object.assign({ viewEntries: [], filterText: '' }, state)
    });
  }

  it('renders the zero-state when there are no entries', () => {
    env = mountEntries();
    expect(env.getByText("It's empty in here!")).to.exist;
    expect(env.host.querySelector('.entry-preview')).to.not.exist;
  });

  it('renders the entry list (no zero-state) when entries are present', () => {
    env = mountEntries({
      viewEntries: [
        { id: 1, date: '2024-01-01', text: 'first' },
        { id: 2, date: '2024-01-02', text: 'second' }
      ]
    });
    expect(env.queryByText("It's empty in here!")).to.be.null;
    expect(env.host.querySelectorAll('.entry-preview').length).to.equal(2);
    expect(env.getByText('Monday the 1st')).to.exist;
    expect(env.getByText('second')).to.exist;
    // Rows are 83px tall in the virtual list.
    expect(env.host.firstElementChild.style.height).to.equal(2 * 83 + 'px');
  });

  it('labels each year and month once, in list order, with what cannot be read as a date under no label', () => {
    env = mountEntries({ viewEntries: [
      { id: 1, date: '2025-01-09', text: 'a' }, { id: 2, date: '2025-01-02', text: 'b' },
      { id: 3, date: '2024-12-31', text: 'c' }, { id: 4, date: '2024-11-30', text: 'd' }, { id: 5, date: '2024', text: 'e' }
    ].reverse() });
    const text = css => [...env.host.querySelectorAll(css)].map(el => el.textContent);
    expect(text('.list-year')).to.deep.equal(['2025', '2024', '']);
    expect(text('.list-month')).to.deep.equal(['Jan', 'Dec', 'Nov', '']);
    expect(text('.first-row')).to.deep.equal(['Thursday the 9th', 'Thursday the 2nd', 'Tuesday the 31st', 'Saturday the 30th', '2024']);
  });

  it('passes filterText through so previews highlight the match', () => {
    env = mountEntries({
      filterText: 'mid',
      entries: [{ id: 1, date: '2024-01-01', text: 'a mid b' }]
    });
    expect(env.host.querySelector('.highlight').textContent).to.equal('mid');
  });

  it('animates only the rows whose id is in app.fresh, and drops the class when it is cleared', async () => {
    env = mountEntries({
      viewEntries: [{ id: 1, date: '2024-01-01', text: 'first' }, { id: 2, date: '2024-01-02', text: 'second' }],
      fresh: [2]
    });
    const row = text => env.getByText(text).closest('.entry-preview');
    expect(row('second').classList.contains('fade-right')).to.be.true;
    expect(row('first').classList.contains('fade-right')).to.be.false;
    app.fresh = [];
    await waitFor(() => expect(row('second').classList.contains('fade-right')).to.be.false);
  });

  it('re-renders from the store: entries appearing replace the zero-state', async () => {
    env = mountEntries();
    app.entries = [{ id: 3, date: '2024-03-03', text: 'arrived' }];
    await env.findByText('arrived');
    expect(env.queryByText("It's empty in here!")).to.be.null;
  });
});
