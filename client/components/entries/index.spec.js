import { h } from '../../packages/kyvo/core';
import { mount, fireEvent, waitFor } from '../../../test/mount';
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
    expect(env.host.firstElementChild.lastElementChild.style.height).to.equal(2 * 83 + 'px');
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

  describe('the "on this day" line', () => {
    const today = new Date().toLocaleDateString('en-CA'), year = +today.slice(0, 4);
    const past = n => ({ id: n, date: year - n + today.slice(4), text: 'past ' + n });

    it('counts what the search finds: this day in any year, and text that mentions it', () => {
      env = mountEntries({ view: '/entries', entries: [past(1), { id: 50, date: today, text: 'now' },
        { id: 51, date: '2001-99-99', text: 'since ' + past(3).date }, { id: 52, date: '2001-99-98', text: 'other' }] });
      expect(env.getByText('3 entries on this day')).to.exist;
    });

    it('says "entry" for one', () => {
      env = mountEntries({ view: '/entries', entries: [past(1)] });
      expect(env.getByText('1 entry on this day')).to.exist;
    });

    it('is absent with nothing to show, and appears when such an entry arrives', async () => {
      env = mountEntries({ view: '/entries', entries: [{ id: 50, date: '2001-99-99', text: 'other' }] });
      expect(env.host.querySelector('.on-this-day')).to.be.null;
      app.entries = [...app.entries, past(1)];
      await env.findByText('1 entry on this day');
      expect(env.host.querySelectorAll('.entry-preview').length).to.equal(2);
    });

    it('is absent on search results', () => {
      env = mountEntries({ view: '/search', filterText: 'past', entries: [past(1)] });
      expect(env.host.querySelector('.entry-preview')).to.exist;
      expect(env.host.querySelector('.on-this-day')).to.be.null;
    });

    it('searches for the month and day when clicked, but not when opening a new tab', () => {
      env = mountEntries({ view: '/entries', entries: [past(1)] });
      const line = env.host.querySelector('.on-this-day');
      env.host.addEventListener('click', e => e.preventDefault());   // nothing routes here, so the browser would follow the link
      line.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ctrlKey: true }));
      expect(app.filterText).to.equal('');
      fireEvent.click(line);
      expect(app.filterText).to.equal(today.slice(5));
    });
  });

  it('re-renders from the store: entries appearing replace the zero-state', async () => {
    env = mountEntries();
    app.entries = [{ id: 3, date: '2024-03-03', text: 'arrived' }];
    await env.findByText('arrived');
    expect(env.queryByText("It's empty in here!")).to.be.null;
  });
});
