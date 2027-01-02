import { h } from '../../packages/kyvo/core';
import fetchMock from 'fetch-mock';
import { mount, within, fireEvent, waitFor, nextRender } from '../../../test/mount';
import { mockUpdateEntry, mockCreateEntry, lastBody } from '../../../test/api-mocks';
import { app, selected } from '../../js/app-state';
import { handleRouteChange } from '../../js/actions/global-actions';
import { createEntry } from '../../js/actions/entry-actions';
import { useNavigation } from '../../js/navigation';
import Entry from './index';

// The entry screen with navigation hooked up, as under <App>.
const Navigating = () => {
  useNavigation(handleRouteChange);
  return h(Entry, null);
};

describe('entry', () => {
  let env, clock;
  afterEach(() => {
    if(env) env.cleanup();
    env = null;
    if(clock) clock.restore();
    clock = null;
    fetchMock.removeRoutes().clearHistory();
    history.replaceState(null, '', '/');
  });

  // Fake only timers: rendering runs on requestAnimationFrame, which must stay real.
  const fakeTimers = () => { clock = sinon.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }); };

  function mountEntry (state = {}) {
    return mount(h(Entry, null), {
      // `view` goes first: the app-state watcher reacts to view writes.
      state: Object.assign(
        { view: '/entry', userId: '1', entry: null, viewEntries: [], entryIndex: -1 },
        state
      )
    });
  }

  const onScreen = () => within(env.host.querySelector('.page:not([inert])'));   // not the pages beside it
  const $ed = () => env.host.querySelector('#ed');
  const $et = () => env.host.querySelector('#et');
  // Browsers edit the existing text node while the user types; do the same so
  // a re-render that rewrote the node would visibly clobber the typing.
  const type = (el, text) => {
    if(el.firstChild && el.firstChild.nodeType === 3) el.firstChild.data = text;
    else el.textContent = text;
  };

  it('renders a not-found heading when there is no entry', () => {
    env = mountEntry({ entry: null });
    expect(env.getByRole('heading').textContent).to.equal("Looks like that doesn't exist!");
  });

  it('renders the entry date and text in contenteditable elements', () => {
    env = mountEntry({
      entry: { id: 5, date: '2024-04-04', text: 'hello world' },
      viewEntries: [{ id: 5 }],
      entryIndex: 0
    });
    expect($ed().textContent.trim()).to.equal('2024-04-04');
    expect($et().textContent.trim()).to.equal('hello world');
    expect($ed().hasAttribute('contenteditable')).to.be.true;
    expect($et().getAttribute('contenteditable')).to.equal('plaintext-only');
  });

  // Regression: the browser puts what follows a line break in a text node of its own, and the render after the save moved the
  // original one to the front. What was then typed saved the entry with its text rearranged.
  it('keeps the text in order when it renders after a line break was typed in it', async () => {
    const entry = { id: 5, date: '2024-04-04', text: 'hello world' };
    env = mountEntry({ entry, viewEntries: [entry], entryIndex: 0 });
    mockUpdateEntry(204);
    $et().style.whiteSpace = 'pre-wrap';   // as styles.css has it
    $et().focus();
    getSelection().collapse($et().firstChild, 5);
    document.execCommand('insertLineBreak');
    app.dark = !app.dark;
    await nextRender();
    expect($et().innerText).to.equal('hello\n world');
    document.execCommand('insertText', false, 'X');
    app.dark = !app.dark;
    await nextRender();
    expect($et().innerText).to.equal('hello\nX world');
  });

  it('puts the date and both arrows side by side in one header row', () => {
    env = mountEntry({
      entry: { id: 2, date: '2024-01-02', text: 'two' },
      viewEntries: [{ id: 1 }, { id: 2 }, { id: 3 }],
      entryIndex: 1
    });
    const row = $ed().parentElement;
    expect(onScreen().getByRole('button', { name: 'Previous entry' }).parentElement).to.equal(row);
    expect(onScreen().getByRole('button', { name: 'Next entry' }).parentElement).to.equal(row);
  });

  it('opens a search result, whose list row is a copy of the entry', () => {
    const entries = [{ id: 1, date: '2024-01-02', text: 'beach one' }, { id: 2, date: '2024-01-01', text: 'beach two' }];
    env = mountEntry({ filterText: 'beach', entry: entries[1], entries });
    expect($et().textContent).to.equal('beach two');
    expect(env.host.querySelectorAll('.page').length).to.equal(2);
  });

  describe('swiping', () => {
    const items = [{ id: 1, date: '2024-01-03', text: 'one' }, { id: 2, date: '2024-01-02', text: 'two' }, { id: 3, date: '2024-01-01', text: 'three' }];
    const open = (index = 1) => {
      history.replaceState(null, '', '/entry/' + items[index].id);
      env = mountEntry({ entry: items[index], viewEntries: items, entryIndex: index });
    };
    const fire = (type, x, time, props) => {
      const e = new PointerEvent(type, { clientX: x, clientY: 300, bubbles: true, isPrimary: true, pointerType: 'touch', ...props });
      Object.defineProperty(e, 'timeStamp', { value: time });
      $et().dispatchEvent(e);
    };
    // Moves `dx` in ten steps over `ms`, rests for `rest`, and lets go.
    const drag = (dx, { ms = 100, rest = 0, end = 'pointerup', ...props } = {}) => {
      fire('pointerdown', 500, 0, props);
      for(let i = 1; i <= 10; i++) fire('pointermove', 500 + dx * i / 10, ms * i / 10, props);
      fire(end, 500 + dx, ms + rest, props);
    };
    const at = id => expect(location.pathname).to.equal('/entry/' + id);

    it('a flick to the left opens the next entry, and to the right the previous one', () => {
      open();
      drag(-100);
      at(3);
      env.cleanup();
      open();
      drag(100);
      at(1);
    });

    it('the row follows the finger', () => {
      open();
      const { left } = env.host.querySelector('.row').getBoundingClientRect();   // the test page has a margin
      fire('pointerdown', 500, 0);
      fire('pointermove', 420, 50);
      expect(env.host.querySelector('.row').style.translate).to.equal(left - 80 + 'px');
      fire('pointercancel', 420, 60);
      expect(env.host.querySelector('.row').style.translate).to.equal('');
    });

    it('a slow drag moves on only past halfway', () => {
      open();
      drag(-innerWidth * .4, { ms: 2000, rest: 200 });
      at(2);
      drag(-innerWidth * .6, { ms: 2000, rest: 200 });
      at(3);
    });

    it('stays when the browser takes the touch for a vertical scroll', () => {
      open();
      drag(-20, { end: 'pointercancel' });
      at(2);
    });

    it('stays at the last entry, which has nothing after it', () => {
      open(2);
      drag(-300);
      at(3);
    });

    it('leaves the mouse, a second finger, and an entry being typed in alone', () => {
      open();
      drag(-100, { pointerType: 'mouse' });
      drag(-100, { isPrimary: false });
      $et().focus();
      drag(-100);
      at(2);
    });
  });

  describe('navigation arrows on /entry', () => {
    const items = [{ id: 1, date: '2024-01-03', text: 'one' }, { id: 2, date: '2024-01-02', text: 'two' }, { id: 3, date: '2024-01-01', text: 'three' }];

    it('hides the left arrow at the first entry and shows the right rotated', () => {
      env = mountEntry({ entry: items[0], viewEntries: items, entryIndex: 0 });
      expect(onScreen().getByRole('button', { name: 'Previous entry' }).classList.contains('hidden')).to.be.true;
      const next = onScreen().getByRole('button', { name: 'Next entry' });
      expect(next.classList.contains('hidden')).to.be.false;
      expect(next.classList.contains('rotate180')).to.be.true;
    });

    it('hides the right arrow at the last entry', () => {
      env = mountEntry({ entry: items[2], viewEntries: items, entryIndex: 2 });
      expect(onScreen().getByRole('button', { name: 'Previous entry' }).classList.contains('hidden')).to.be.false;
      expect(onScreen().getByRole('button', { name: 'Next entry' }).classList.contains('hidden')).to.be.true;
    });

    it('shows both arrows for a middle entry', () => {
      env = mountEntry({ entry: items[1], viewEntries: items, entryIndex: 1 });
      expect(onScreen().getByRole('button', { name: 'Previous entry' }).classList.contains('hidden')).to.be.false;
      expect(onScreen().getByRole('button', { name: 'Next entry' }).classList.contains('hidden')).to.be.false;
    });

    it('clicking the left arrow navigates (replace) to the previous entry', () => {
      history.replaceState(null, '', '/entry/2');
      const replaceSpy = sinon.spy(history, 'replaceState');
      try {
        env = mountEntry({ entry: items[1], viewEntries: items, entryIndex: 1 });
        fireEvent.click(onScreen().getByRole('button', { name: 'Previous entry' }));
        expect(replaceSpy.calledOnce).to.be.true;
        expect(location.pathname).to.equal('/entry/1');
      } finally {
        replaceSpy.restore();
      }
    });

    it('clicking the right arrow navigates (replace) to the next entry', () => {
      history.replaceState(null, '', '/entry/2');
      env = mountEntry({ entry: items[1], viewEntries: items, entryIndex: 1 });
      fireEvent.click(onScreen().getByRole('button', { name: 'Next entry' }));
      expect(location.pathname).to.equal('/entry/3');
    });

    it('clicking through with real navigation reseeds date and text from the new entry', async () => {
      history.replaceState(null, '', '/entry/2');
      env = mount(
        h(Navigating, null),
        { state: { view: '/entry', userId: '1', entries: items } }
      );
      const shows = (text, date) => waitFor(() => {
        expect($et().textContent).to.equal(text);
        expect($ed().textContent).to.equal(date);
      });
      await shows('two', '2024-01-02');

      fireEvent.click(onScreen().getByRole('button', { name: 'Next entry' }));
      expect(location.pathname).to.equal('/entry/3');
      expect(selected()[0].id).to.equal(3);
      await shows('three', '2024-01-01');

      fireEvent.click(onScreen().getByRole('button', { name: 'Previous entry' }));
      await shows('two', '2024-01-02');
      fireEvent.click(onScreen().getByRole('button', { name: 'Previous entry' }));
      await shows('one', '2024-01-03');
      expect(onScreen().getByRole('button', { name: 'Previous entry' }).classList.contains('hidden')).to.be.true;
    });
  });

  describe('the date heading across a switch of entry', () => {
    const open = entries => {
      history.replaceState(null, '', '/entry/1');
      mockUpdateEntry(1);
      env = mount(
        h(Navigating, null),
        { state: { view: '/entry', userId: '1', entries } }
      );
      return waitFor(() => expect($ed().textContent).to.equal(entries[0].date));
    };
    const next = () => fireEvent.click(onScreen().getByRole('button', { name: 'Next entry' }));

    it('saves a pending date edit to the entry it was typed in, not the date of the entry moved to', async () => {
      await open([{ id: 1, date: '2021-05-05', text: 'one' }, { id: 2, date: '2020-01-01', text: 'two' }]);
      type($ed(), '2021-05-06');
      fireEvent.input($ed());
      next();                       // before the debounce fires
      await waitFor(() => expect($et().textContent).to.equal('two'));
      await waitFor(() => expect(app.entries.map(e => e.date)).to.deep.equal(['2021-05-06', '2020-01-01']), { timeout: 1500 });
    });

    it('shows the new entry\'s date when both entries had the same one and it was edited', async () => {
      await open([{ id: 1, date: '2020-01-01', text: 'one' }, { id: 2, date: '2020-01-01', text: 'two' }]);
      type($ed(), 'edited');
      next();
      await waitFor(() => expect($et().textContent).to.equal('two'));
      expect($ed().textContent).to.equal('2020-01-01');
    });

    it('shows the new entry\'s date after the heading\'s text node was replaced', async () => {
      await open([{ id: 1, date: '2021-05-05', text: 'one' }, { id: 2, date: '2020-01-01', text: 'two' }]);
      $ed().textContent = 'retyped';   // selecting all and typing replaces the node
      next();
      await waitFor(() => expect($et().textContent).to.equal('two'));
      expect($ed().textContent).to.equal('2020-01-01');
    });
  });

  describe('local copies of date/text', () => {
    const entry = { id: 5, date: '2024-01-01', text: 'original' };

    it('an unrelated store write never touches text the user is typing', async () => {
      env = mountEntry({ entry, entries: [entry], viewEntries: [entry], entryIndex: 0 });
      type($et(), 'typed but not saved');
      type($ed(), '2030-01-01');
      app.dark = !app.dark;
      app.filterText = 'x';
      await nextRender();
      expect($et().textContent).to.equal('typed but not saved');
      expect($ed().textContent).to.equal('2030-01-01');
      document.body.classList.remove('dark');
    });

    it('the debounced save writing the entry back does not clobber typing that continued', async () => {
      fakeTimers();
      mockUpdateEntry(5);
      env = mountEntry({ entry, entries: [entry], viewEntries: [entry], entryIndex: 0 });
      const et = $et();
      type(et, 'hello');
      fireEvent.input(et);
      clock.tick(500);
      // The save wrote { text: 'hello' } into selected()[0]; the user kept typing
      // before the next frame rendered it.
      expect(selected()[0].text).to.equal('hello');
      type(et, 'hello wor');
      await nextRender();
      expect($et()).to.equal(et);
      expect(et.textContent).to.equal('hello wor');
    });

    it('a store write of a different entry id reseeds date and text', async () => {
      env = mountEntry({ entry, entries: [entry], viewEntries: [entry], entryIndex: 0 });
      type($et(), 'stale typing');
      Object.assign(app, { entries: [{ id: 6, date: '2024-02-02', text: 'other entry' }], entryId: 6 });
      await waitFor(() => expect($et().textContent).to.equal('other entry'));
      expect($ed().textContent).to.equal('2024-02-02');
    });

    it('a store write of the same entry id with new text does not reseed', async () => {
      env = mountEntry({ entry, entries: [entry], viewEntries: [entry], entryIndex: 0 });
      app.entries = [Object.assign({}, entry, { text: 'changed elsewhere' })];
      await nextRender();
      expect($et().textContent).to.equal('original');
    });
  });

  describe('on /new', () => {
    afterEach(() => { if(document.activeElement) document.activeElement.blur(); });

    it('does not render the navigation arrows', () => {
      env = mountEntry({
        view: '/new',
        entry: { id: 1000, date: '', text: '', newEntry: true }
      });
      expect(onScreen().queryByRole('button', { name: 'Previous entry' })).to.not.exist;
      expect(onScreen().queryByRole('button', { name: 'Next entry' })).to.not.exist;
      expect($ed()).to.exist;
      expect($et()).to.exist;
    });

    it('focuses #et when mounted directly on /new', () => {
      env = mountEntry({ view: '/new', entry: { id: 1000, date: '2024-12-25', text: '', newEntry: true } });
      expect(document.activeElement).to.equal($et());
    });

    it('focuses #et when transitioning from an existing entry to /new', async () => {
      env = mountEntry({
        view: '/entry',
        entry: { id: 5, date: '2024-04-04', text: 'old' },
        viewEntries: [{ id: 5 }],
        entryIndex: 0
      });
      expect(document.activeElement).to.not.equal($et());

      const blank = { id: 1000, date: '2024-12-25', text: '', newEntry: true };
      Object.assign(app, { view: '/new', entries: [blank, ...app.entries], entryId: 1000 });
      await waitFor(() => expect(document.activeElement.id).to.equal('et'));

      expect($ed().textContent).to.equal('2024-12-25');
    });

    it('does not steal focus back from the date field on later renders', async () => {
      env = mountEntry({ view: '/new', entry: { id: 1000, date: '2024-12-25', text: '', newEntry: true } });
      expect(document.activeElement).to.equal($et());

      $ed().focus();
      type($ed(), '2024-12-26');
      fireEvent.input($ed());
      app.dark = !app.dark;
      await nextRender();
      app.filterText = 'y';
      await nextRender();

      expect(document.activeElement).to.equal($ed());
      expect($ed().textContent).to.equal('2024-12-26');
      document.body.classList.remove('dark');
    });
  });

  // A new entry's id changes from the client's to the server's when its POST returns, possibly mid-sentence.
  describe('saves that straddle the server giving a new entry its id', () => {
    const fresh = extra => Object.assign({ id: 1000, date: '2024-12-25', text: '', newEntry: true, needsSync: true }, extra);
    // A POST that answers only when told to.
    const heldPost = () => {
      let answer;
      fetchMock.post('/api/entry', new Promise(r => { answer = r; }));
      return id => answer({ id });
    };
    const enter = (el, text) => { type(el, text); fireEvent.input(el); };
    const sent = id => waitFor(() => expect(lastBody('/api/entry/' + id)).to.deep.equal({ text: 'Hello world' }), { timeout: 1500 });

    it('keeps what was typed on /new just before the response arrived', async () => {
      const answer = heldPost();
      mockUpdateEntry(77);
      env = mountEntry({ view: '/new', entry: fresh() });
      enter($et(), 'Hello');
      await waitFor(() => expect(fetchMock.callHistory.calls('/api/entry').length).to.equal(1), { timeout: 1500 });
      enter($et(), 'Hello world');
      answer(77);
      await waitFor(() => expect(selected()[0].id).to.equal(77));
      await sent(77);
      expect(selected()[0].text).to.equal('Hello world');
    });

    it('keeps the editor, and what is being typed, when an unsynced entry that is open gets its id', async () => {
      const answer = heldPost();
      mockUpdateEntry(77);
      const entry = fresh({ text: 'Hello' });
      env = mountEntry({ entry });
      const et = $et();
      createEntry(entry, { clientSync: true });   // the replay of an offline create
      enter(et, 'Hello world');
      answer(77);
      await waitFor(() => expect(selected()[0].id).to.equal(77));
      await nextRender();
      expect($et()).to.equal(et);
      expect(et.textContent).to.equal('Hello world');
      await sent(77);
      expect(selected()[0].text).to.equal('Hello world');
    });

    it('saves an unsynced entry\'s own text when the user moves on before the debounce fires', async () => {
      mockCreateEntry({ id: 77 });
      const other = { id: 2, date: '2020-01-01', text: 'neighbour' };
      env = mountEntry({ entry: fresh({ text: 'Hello' }), entries: [fresh({ text: 'Hello' }), other] });
      enter($et(), 'Hello world');
      app.entryId = other.id;
      await waitFor(() => expect($et().textContent).to.equal('neighbour'));
      await waitFor(() => expect(fetchMock.callHistory.calls('/api/entry').length).to.equal(1), { timeout: 1500 });
      expect(lastBody('/api/entry')).to.deep.equal({ date: '2024-12-25', text: 'Hello world' });
      await waitFor(() => expect(app.entries.find(e => e.id === 77).text).to.equal('Hello world'));
    });
  });

  describe('editing flow (debounced)', () => {
    beforeEach(fakeTimers);

    it('PATCHes the new text after the debounce window and updates the store', async () => {
      mockUpdateEntry(5);
      const entry = { id: 5, date: '2024-01-01', text: 'original' };
      env = mountEntry({ entry, entries: [entry], viewEntries: [entry], entryIndex: 0 });

      type($et(), 'edited text');
      fireEvent.input($et());

      clock.tick(499);
      expect(fetchMock.callHistory.called('/api/entry/5')).to.be.false;
      clock.tick(1);

      expect(fetchMock.callHistory.calls('/api/entry/5').length).to.equal(1);
      expect(fetchMock.callHistory.lastCall('/api/entry/5').args[1].method).to.equal('PATCH');
      expect(lastBody('/api/entry/5')).to.deep.equal({ text: 'edited text' });
      expect(selected()[0]).to.include({ id: 5, text: 'edited text', needsSync: true });
      expect(app.entries[0].text).to.equal('edited text');

      await waitFor(() => expect(app.entries[0].needsSync).to.be.undefined);
    });

    it('PATCHes the trimmed date when the date field is edited', () => {
      mockUpdateEntry(7);
      const entry = { id: 7, date: '2024-01-01', text: 'unchanged' };
      env = mountEntry({ entry, entries: [entry], viewEntries: [entry], entryIndex: 0 });

      type($ed(), '  2025-12-31  ');
      fireEvent.input($ed());
      clock.tick(500);

      expect(fetchMock.callHistory.calls('/api/entry/7').length).to.equal(1);
      expect(lastBody('/api/entry/7')).to.deep.equal({ date: '2025-12-31' });
      expect(app.entries[0].date).to.equal('2025-12-31');
    });

    it('coalesces a burst of edits into a single PATCH of the last text', () => {
      mockUpdateEntry(5);
      const entry = { id: 5, date: 'd', text: 'a' };
      env = mountEntry({ entry, entries: [entry], viewEntries: [entry], entryIndex: 0 });

      const et = $et();
      type(et, 'ab'); fireEvent.input(et);
      clock.tick(200);
      type(et, 'abc'); fireEvent.input(et);
      clock.tick(200);
      type(et, 'abcd'); fireEvent.input(et);
      clock.tick(500);

      expect(fetchMock.callHistory.calls('/api/entry/5').length).to.equal(1);
      expect(lastBody('/api/entry/5')).to.deep.equal({ text: 'abcd' });
    });

    it('POSTs a new entry with date and text read from the DOM, then adopts the server id', async () => {
      mockCreateEntry({ id: 42 });
      const entry = { id: 1000, date: '', text: '', newEntry: true, needsSync: true };
      env = mountEntry({ view: '/new', entry, entries: [entry] });

      type($ed(), '2024-12-25');
      type($et(), 'first entry');
      fireEvent.input($et());
      clock.tick(500);

      expect(fetchMock.callHistory.calls('/api/entry').length).to.equal(1);
      expect(fetchMock.callHistory.lastCall('/api/entry').args[1].method).to.equal('POST');
      expect(lastBody('/api/entry')).to.deep.equal({ date: '2024-12-25', text: 'first entry' });
      expect(selected()[0]).to.include({ id: 1000, text: 'first entry', postPending: true });

      await waitFor(() => expect(app.entries[0]).to.deep.equal({ id: 42, clientId: 1000, date: '2024-12-25', text: 'first entry' }));
      await nextRender();                                // the editor must survive rendering the new id
      expect(selected()[0].id).to.equal(42);
      expect($et().textContent).to.equal('first entry');
    });

    it('keeps the same editor element, caret and typing when the first save swaps the client id for the server id', async () => {
      mockCreateEntry({ id: 42 });
      const entry = { id: 1000, date: '', text: '', newEntry: true, needsSync: true };
      env = mountEntry({ view: '/new', entry, entries: [entry] });
      const et = $et();

      type($ed(), '2024-12-25');
      type(et, 'first entry');
      fireEvent.input(et);
      clock.tick(500);                                   // the POST goes out

      // The user keeps typing while it is in flight, with the caret after "first entry and".
      type(et, 'first entry and more');
      const range = document.createRange();
      range.setStart(et.firstChild, 'first entry and'.length);
      range.collapse(true);
      const selection = getSelection();
      selection.removeAllRanges();
      selection.addRange(range);

      // The response arrives: id 1000 becomes 42. Then render it, which must leave the editor alone.
      await waitFor(() => expect(selected()[0].id).to.equal(42));
      await nextRender();
      expect($et(), 'the editor was not rebuilt').to.equal(et);
      expect($et().textContent, 'what was typed meanwhile survives').to.equal('first entry and more');
      expect(selection.anchorNode, 'the caret is still in the same text node').to.equal(et.firstChild);
      expect(selection.anchorOffset, 'and at the same place').to.equal('first entry and'.length);
    });

    it('rebuilds the editor when the user moves to a different entry', async () => {
      const a = { id: 1, date: '2024-01-01', text: 'a' }, b = { id: 2, date: '2024-01-02', text: 'b' };
      env = mountEntry({ view: '/entry', entry: a, entries: [a, b], viewEntries: [a, b], entryIndex: 0 });
      const first = $et();
      app.entryId = b.id;
      await waitFor(() => expect($et().textContent).to.equal('b'));
      expect($et()).to.not.equal(first);
    });

    it('a pending save runs, and is not lost, when the entry unmounts', () => {
      mockUpdateEntry(5);
      const entry = { id: 5, date: '2024-01-01', text: 'original' };
      env = mountEntry({ entry, entries: [entry], viewEntries: [entry], entryIndex: 0 });
      type($et(), 'edited');
      fireEvent.input($et());
      expect(fetchMock.callHistory.called('/api/entry/5')).to.be.false;   // still debouncing
      env.cleanup();
      env = null;
      expect(fetchMock.callHistory.calls('/api/entry/5').length).to.equal(1);   // saved on the way out
      expect(lastBody('/api/entry/5')).to.deep.equal({ text: 'edited' });
      clock.tick(500);
      expect(fetchMock.callHistory.calls('/api/entry/5').length).to.equal(1);   // and only once
    });

    it('leaving a brand-new entry within the debounce window still creates it (DOM read while attached)', () => {
      mockCreateEntry({ id: 42 });
      const entry = { id: 1000, date: '', text: '', newEntry: true, needsSync: true };
      env = mountEntry({ view: '/new', entry, entries: [entry] });
      type($ed(), '2024-12-25');
      type($et(), 'typed then left');
      fireEvent.input($et());
      env.cleanup();
      env = null;
      expect(fetchMock.callHistory.calls('/api/entry').length).to.equal(1);
      expect(lastBody('/api/entry')).to.deep.equal({ date: '2024-12-25', text: 'typed then left' });
      clock.tick(500);
      expect(fetchMock.callHistory.calls('/api/entry').length).to.equal(1);
    });

    it('typing in a second entry within the window saves both entries, each on its own timer', async () => {
      mockUpdateEntry(1);
      mockUpdateEntry(2);
      const items = [{ id: 1, date: '2024-01-02', text: 'one' }, { id: 2, date: '2024-01-01', text: 'two' }];
      env = mountEntry({ entry: items[0], entries: items, viewEntries: items, entryIndex: 0 });

      type($et(), 'one edited');
      fireEvent.input($et());
      app.entryId = items[1].id;
      await waitFor(() => expect($et().textContent).to.equal('two'));
      type($et(), 'two edited');
      fireEvent.input($et());                       // entry 2 gets its own debounce; entry 1's is not replaced
      expect(fetchMock.callHistory.called('/api/entry/1')).to.be.false;
      expect(fetchMock.callHistory.called('/api/entry/2')).to.be.false;
      clock.tick(500);
      expect(fetchMock.callHistory.calls('/api/entry/1').length).to.equal(1);
      expect(lastBody('/api/entry/1')).to.deep.equal({ text: 'one edited' });
      expect(fetchMock.callHistory.calls('/api/entry/2').length).to.equal(1);
      expect(lastBody('/api/entry/2')).to.deep.equal({ text: 'two edited' });
    });

    describe('coming back to an entry before its save has run', () => {
      const items = [{ id: 1, date: '2024-01-02', text: 'one' }, { id: 2, date: '2024-01-01', text: 'two' }];
      const goTo = async (id, text) => {
        app.entryId = id;
        await waitFor(() => expect($et().textContent).to.equal(text));
        await nextRender();
      };
      const open = () => {
        mockUpdateEntry(1);
        env = mountEntry({ entry: items[0], entries: items, viewEntries: items, entryIndex: 0 });
      };
      const enter = (el, text) => { type(el, text); fireEvent.input(el); };
      // Typing at the end of whatever the editor shows, as a user does.
      const append = (el, more) => enter(el, el.textContent + more);

      for(const [property, $el, before] of [['text', $et, 'one'], ['date', $ed, '2024-01-02']]) {
        it(`shows the typed ${property}, and typing on keeps it`, async () => {
          open();
          enter($el(), before + ' edited');
          app.entryId = 2;
          await waitFor(() => expect($et().textContent).to.equal('two'));
          app.entryId = 1;
          await waitFor(() => expect($ed().textContent).to.not.equal(items[1].date));
          expect($el().textContent).to.equal(before + ' edited');

          append($el(), ' more');
          clock.tick(500);
          expect(fetchMock.callHistory.calls('/api/entry/1').length).to.equal(1);
          expect(lastBody('/api/entry/1')).to.deep.equal({ [property]: before + ' edited more' });
          expect(app.entries[0][property]).to.equal(before + ' edited more');
        });
      }

      it('shows the stored text once the pending save has run', async () => {
        open();
        enter($et(), 'one edited');
        clock.tick(500);
        await goTo(2, 'two');
        app.entries = app.entries.map(e => e.id === 1 ? { ...e, text: 'synced from elsewhere' } : e);
        await goTo(1, 'synced from elsewhere');
      });

      it('keeps what was typed when a new entry got its server id while away', async () => {
        let answer;
        fetchMock.post('/api/entry', new Promise(r => { answer = r; }));
        mockUpdateEntry(77);
        const fresh = { id: 1000, date: '2024-12-25', text: '', newEntry: true, needsSync: true };
        env = mountEntry({ entry: fresh, entries: [fresh, items[1]] });
        enter($et(), 'Hello');
        clock.tick(500);                       // the POST goes out and is held
        append($et(), ' world');               // not yet saved
        await goTo(2, 'two');
        answer({ id: 77 });
        await waitFor(() => expect(app.entries[0].id).to.equal(77));
        app.entryId = 77;
        await waitFor(() => expect($ed().textContent).to.equal('2024-12-25'));
        expect($et().textContent).to.equal('Hello world');

        append($et(), ' again');
        clock.tick(500);
        expect(lastBody('/api/entry/77')).to.deep.equal({ text: 'Hello world again' });
        expect(app.entries[0].text).to.equal('Hello world again');
      });
    });

    it('a save still pending when navigating to another entry goes to the entry that was edited', async () => {
      mockUpdateEntry(1);
      mockUpdateEntry(2);
      const items = [{ id: 1, date: '2024-01-02', text: 'one' }, { id: 2, date: '2024-01-01', text: 'two' }];
      env = mountEntry({ entry: items[0], entries: items, viewEntries: items, entryIndex: 0 });

      type($et(), 'one edited');
      fireEvent.input($et());
      app.entryId = items[1].id;
      await waitFor(() => expect($et().textContent).to.equal('two'));
      clock.tick(500);

      expect(fetchMock.callHistory.called('/api/entry/2')).to.be.false;
      expect(lastBody('/api/entry/1')).to.deep.equal({ text: 'one edited' });
      expect(app.entries.find(e => e.id === 1).text).to.equal('one edited');
      expect(app.entries.find(e => e.id === 2).text).to.equal('two');
      // The late save must not pull the screen back to entry 1.
      expect(selected()[0].id).to.equal(2);
      await nextRender();
      expect($et().textContent).to.equal('two');
    });
  });
});
