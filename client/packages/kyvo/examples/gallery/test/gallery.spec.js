// One spec per scenario, so an example cannot quietly stop doing what its page says. Specs drive the real App.
const { expect } = window.chai;
import { render } from 'kyvo/core';
import { App, nav, sync } from '../src/app.js';
import { scenarios } from '../src/scenarios.js';
import { slidersRunning } from '../src/scenarios/widget/slider.js';
import { selected, compact, reveal } from '../src/scenarios/uploads/uploads.module.css';
import { parse } from '../src/scenarios/markdown/parse.js';

const frame = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const until = async (check, ms = 2000) => {
  for (const end = Date.now() + ms; ; await sleep(20)) {
    try { return check(); } catch (e) { if (Date.now() > end) throw e; }
  }
};

describe('gallery', () => {
  let host, clock;
  const demo = () => host.querySelector('.demo');
  const $ = selector => demo().querySelector(selector);
  const $$ = selector => Array.from(demo().querySelectorAll(selector));
  const button = (label, scope = demo()) => Array.from(scope.querySelectorAll('button')).find(b => b.textContent === label);
  const click = async (label, scope) => { button(label, scope).click(); await frame(); };
  const type = async (el, value, event = 'input') => { el.value = value; el.dispatchEvent(new Event(event, { bubbles: true })); await frame(); };
  const go = async id => { history.replaceState(null, '', '#/' + id); sync(); nav.tab = 'demo'; await frame(); };

  beforeEach(async () => {
    host = document.body.appendChild(document.createElement('div'));
    history.replaceState(null, '', '#/counter');
    sync();
    Object.assign(nav, { tab: 'demo', file: 0 });
    render(<App />, host);
    await frame();
  });
  afterEach(async () => {
    if (clock) clock.restore();
    clock = null;
    render(null, host);
    host.remove();
    await frame();
  });

  it('links every scenario, and each page shows its demo, its notes and exactly its source', async function () {
    this.timeout(30000);
    expect(host.querySelectorAll('nav a').length).to.equal(scenarios.length);
    for (const s of scenarios) {
      await go(s.id);
      expect(host.querySelector('h1').textContent, s.id).to.equal(s.title);
      expect(host.querySelector('.footgun')?.textContent, s.id).to.equal(s.footgun && 'Watch out: ' + s.footgun);
      expect(host.querySelector('.tip')?.textContent, s.id).to.equal(s.tip && 'Tip: ' + s.tip);
      expect(demo().children.length, s.id).to.be.above(0);
      expect(host.querySelector('.code pre').textContent).to.equal(s.files[0].source);
      // The build injects h (examples/jsx.js), so JSX needs no import; only hello, which explains h, shows one.
      if (s.id !== 'hello') expect(s.files[0].source, s.id).to.not.match(/import \{[^}]*\bh\b/);
      expect(s.files[0].source).to.include('export default');
      expect(host.querySelectorAll('.files button').length, s.id).to.equal(s.files.length > 1 ? s.files.length : 0);
      expect(host.querySelector('nav a[aria-current]').getAttribute('href')).to.equal('#/' + s.id);
    }
  });

  it('colours comments, strings, keywords and tags without changing the text', async () => {
    await go('stopwatch');
    const code = host.querySelector('.code code');
    const kinds = kind => Array.from(code.querySelectorAll('.tok-' + kind), el => el.textContent);
    expect(kinds('comment')).to.include('// Read props.step here. A destructured `step` would keep its first value forever.');
    expect(kinds('comment')).to.include('{/* The timer exists exactly as long as the component does. */}');
    expect(kinds('keyword')).to.include.members(['const', 'return', 'export', 'default']);
    expect(kinds('tag')).to.include.members(['<div', '</div', '<Ticker', '/>']);
    expect(kinds('attr')).to.include.members(['class', 'onclick', 'step']);
    // An import line, from the one scenario that has one.
    await go('hello');
    const imports = Array.from(host.querySelectorAll('.code code .tok-string'), el => el.textContent);
    expect(imports).to.include("'kyvo/core'");
    expect(Array.from(host.querySelectorAll('.code code .tok-keyword'), el => el.textContent)).to.include.members(['import', 'from']);
    await go('stopwatch');
    expect(host.querySelector('.code code').textContent).to.equal(scenarios.find(s => s.id === 'stopwatch').files[0].source);
  });

  it('opens the menu drawer with its button, and closes it with the scrim, Escape or a link', async () => {
    const layout = () => host.querySelector('.layout');
    expect(layout().classList.contains('nav-open')).to.equal(false);
    host.querySelector('.menu').click();
    await frame();
    expect(layout().classList.contains('nav-open')).to.equal(true);
    expect(host.querySelector('.menu').getAttribute('aria-expanded')).to.equal('true');
    host.querySelector('.scrim').click();
    await frame();
    expect(layout().classList.contains('nav-open')).to.equal(false);
    host.querySelector('.menu').click();
    await frame();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await frame();
    expect(layout().classList.contains('nav-open')).to.equal(false);
    host.querySelector('.menu').click();
    await frame();
    await go('props');
    expect(layout().classList.contains('nav-open')).to.equal(false);
  });

  it('pages through the scenarios with previous and next, and the arrow keys', async () => {
    const pager = () => Array.from(host.querySelectorAll('.side-pager a'), a => a.getAttribute('href'));
    await go(scenarios[0].id);
    expect(pager()).to.deep.equal(['#/' + scenarios[1].id]);
    expect(host.querySelector('.side-pager .count').textContent).to.equal('1 / ' + scenarios.length);
    // The pager above the tab bar (for phones) links the same pages.
    expect(Array.from(host.querySelectorAll('.bar-pager a'), a => a.getAttribute('href'))).to.deep.equal(pager());
    await go(scenarios[1].id);
    expect(pager()).to.deep.equal(['#/' + scenarios[0].id, '#/' + scenarios[2].id]);
    await go(scenarios[scenarios.length - 1].id);
    expect(pager()).to.deep.equal(['#/' + scenarios[scenarios.length - 2].id]);
    await go(scenarios[1].id);
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    await until(() => expect(location.hash).to.equal('#/' + scenarios[2].id));
    await frame();
    // In a demo, the arrow keys belong to the demo.
    host.querySelector('.demo').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    await frame();
    expect(location.hash).to.equal('#/' + scenarios[2].id);
  });

  it('opens the stage of the page it goes to, and keeps stages the reader opened', async () => {
    const open = stage => Array.from(host.querySelectorAll('nav details')).find(d => d.querySelector('h3').textContent === stage).open;
    // The previous test's arrow key left a hashchange to arrive; let it land, then start from a known state.
    await sleep(50);
    await go('counter');
    Object.assign(nav, { opened: { State: true } });
    await frame();
    expect(open('Basics')).to.equal(false);
    await go('uploads');
    expect(open('Building blocks')).to.equal(true);
    await go('counter');
    expect(open('Building blocks')).to.equal(true);
    expect(open('State')).to.equal(true);
  });

  it('opens each page on Read, and the bar shows one pane at a time', async () => {
    const hidden = sel => host.querySelector(sel).classList.contains('away');
    const selected = () => Array.from(host.querySelectorAll('[role=tab][aria-selected=true]'), b => b.textContent);
    history.replaceState(null, '', '#/props');
    sync();
    await frame();
    expect(selected()).to.deep.equal(['Read']);
    expect([hidden('.read'), hidden('.demo'), hidden('.source')]).to.deep.equal([false, true, true]);
    await click('Demo', host);
    expect([hidden('.read'), hidden('.demo'), hidden('.source')]).to.deep.equal([true, false, true]);
    await click('Code', host);
    expect(selected()).to.deep.equal(['Code']);
    expect([hidden('.read'), hidden('.demo'), hidden('.source')]).to.deep.equal([true, true, false]);
    await go('children');
    expect(host.querySelector('.layout').dataset.tab).to.equal('demo');
    history.replaceState(null, '', '#/hello');
    sync();
    await frame();
    expect(selected()).to.deep.equal(['Read']);
  });

  it('keeps the demo state while the Code tab is open', async () => {
    await click('Clicked 0 times');
    const element = $('button');
    await click('Code', host);
    const code = host.querySelector('section[aria-label="Code"]');
    expect(demo().classList.contains('away')).to.equal(true);
    expect(code.classList.contains('away')).to.equal(false);
    await click('Demo', host);
    expect(demo().classList.contains('away')).to.equal(false);
    expect(code.classList.contains('away')).to.equal(true);
    expect($('button')).to.equal(element);
    expect(element.textContent).to.equal('Clicked 1 times');
  });

  it('counter: counts and resets', async () => {
    await click('Clicked 0 times');
    await click('Clicked 1 times');
    expect($('button').textContent).to.equal('Clicked 2 times');
    await click('Reset');
    expect($('button').textContent).to.equal('Clicked 0 times');
  });

  it('cart: adds, totals and removes', async () => {
    await go('cart');
    await click('Add Tea');
    await click('Add Mug');
    expect($('h3').textContent).to.equal('Cart (2)');
    expect($('.total').textContent).to.equal('Total: $13');
    await click('Remove');
    expect($('.total').textContent).to.equal('Total: $9');
  });

  it('todos: row state follows its todo when rows move', async () => {
    await go('todos');
    const row = text => $$('li').find(li => li.textContent.includes(text) || li.querySelector('input')?.value === text);
    await click('Edit', row('Water plants'));
    await click('To top', row('Call Sam'));
    expect($$('li')[1].querySelector('input').value).to.equal('Water plants');
    await type($('li input'), 'Water the plants');
    await type($('form input'), 'Buy stamps');
    $('form').dispatchEvent(new Event('submit', { cancelable: true }));
    await frame();
    expect($$('li').length).to.equal(3);
    expect(row('Water the plants')).to.exist;
    await click('Delete', row('Buy stamps'));
    expect($$('li').length).to.equal(2);
  });

  it('settings: every control changes the preview', async () => {
    await go('settings');
    await type($('select'), 'salmon', 'change');
    await type($('input[type=range]'), '24');
    $('input[value=compact]').click();
    $('input[type=checkbox]').click();
    await frame();
    const style = $('.preview').style;
    expect(style.getPropertyValue('--accent')).to.equal('salmon');
    expect([style.fontSize, style.lineHeight, style.fontWeight]).to.deep.equal(['24px', '1.2', '700']);
  });

  it('search: filters after a pause', async () => {
    await go('search');
    await type($('input'), 'al');
    await until(() => expect($('.count').textContent).to.equal('2 of 6'));
    expect($$('li').map(li => li.textContent)).to.deep.equal(['Alan Turing', 'Donald Knuth']);
  });

  it('uploads: files progress two at a time, one fails and can be retried', async () => {
    clock = sinon.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    await go('uploads');
    const statuses = () => $$('li').map(li => li.dataset.status);
    const run = async ms => { clock.tick(ms); await frame(); };
    await run(200);
    expect(statuses()).to.deep.equal(['uploading', 'uploading', 'queued']);
    expect($('[role=progressbar]').style.getPropertyValue('--progress')).to.equal('5%');
    await run(20000);
    expect(statuses()).to.deep.equal(['done', 'done', 'failed']);
    await click('Retry');
    await run(10000);
    expect(statuses()).to.deep.equal(['done', 'done', 'done']);
  });

  it('uploads: conditional classes follow selection and density, and the stylesheet applies', async () => {
    await go('uploads');
    const row = () => $('li');
    expect(button('Remove selected').disabled).to.equal(true);
    expect(getComputedStyle(row()).paddingTop).to.equal('10px');
    expect(getComputedStyle($('li button.' + reveal)).opacity).to.be.oneOf(['0', '1']);
    $('li input').click();
    await frame();
    expect(row().classList.contains(selected)).to.equal(true);
    await click('Compact');
    expect($('.' + compact)).not.to.equal(null);
    expect(getComputedStyle(row()).paddingTop).to.equal('3px');
    expect(getComputedStyle(button('Compact')).fontWeight).to.equal('600');
    await click('Remove selected');
    await until(() => expect($$('li').length).to.equal(2));
  });

  it('preferences: saved on every change', async () => {
    await go('preferences');
    await type($('input'), 'Robin');
    $('input[type=checkbox]').click();
    expect(JSON.parse(localStorage.getItem('gallery:preferences'))).to.deep.equal({ name: 'Robin', newsletter: true });
    localStorage.removeItem('gallery:preferences');
  });

  it('stopwatch: the running timer picks up a new step, and stopping removes it', async () => {
    await go('stopwatch');
    clock = sinon.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    await click('Start');
    clock.tick(2000);
    await click('Step: 1');
    clock.tick(1000);
    await frame();
    expect($('.total').textContent).to.equal('Total: 4');
    await click('Stop');
    expect($('.total')).to.equal(null);
    expect(clock.countTimers ? clock.countTimers() : Object.keys(clock.timers || {}).length).to.equal(0);
  });

  it('modal: focuses its button and closes on Escape or Close', async () => {
    await go('modal');
    await click('Open modal');
    expect(document.activeElement).to.equal(button('Close'));
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await frame();
    expect($('[role=dialog]')).to.equal(null);
    await click('Open modal');
    await click('Close');
    expect($('[role=dialog]')).to.equal(null);
  });

  const card = label => demo().querySelector(`section[aria-label="${label}"] .card`);
  const name = label => card(label).querySelector('h3').textContent;

  it('profile: without a key the old user and message stay, with one the card starts over', async () => {
    await go('profile');
    await until(() => expect([name('Without a key'), name('With a key')]).to.deep.equal(['Ada', 'Ada']));
    for (const label of ['Without a key', 'With a key']) await type(card(label).querySelector('input'), 'hi Ada');
    await click('User 2');
    expect(name('With a key')).to.equal('Loading…');
    expect(card('With a key').querySelector('input').value).to.equal('');
    await until(() => expect(name('With a key')).to.equal('Grace'));
    expect(name('Without a key')).to.equal('Ada');
    expect(card('Without a key').querySelector('input').value).to.equal('hi Ada');
  });

  it('profile: shows an error, and ignores the answer for a card that is gone', async () => {
    await go('profile');
    await click('User 3');
    await until(() => expect(card('With a key').querySelector('[role=alert]').textContent).to.equal('No such user'));
    await click('User 1');
    await click('User 2');
    await sleep(500);
    expect(name('With a key')).to.equal('Grace');
  });

  it('metronome: a new speed replaces the timer and keeps the count', async () => {
    await go('profile');                       // start from elsewhere, so the timer below is created under the fake clock
    clock = sinon.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    await go('metronome');
    clock.tick(2000);
    await frame();
    expect($('.total').textContent).to.equal('2 beats');
    await click('Faster');
    clock.tick(1000);
    await frame();
    expect($('.total').textContent).to.equal('4 beats');
    await go('counter');
    expect(clock.countTimers ? clock.countTimers() : Object.keys(clock.timers || {}).length).to.equal(0);
  });

  it('notes: switching at once keeps the typing and saves it to the right note', async () => {
    await go('notes');
    await type($('textarea'), 'Buy oat milk');
    expect($('.status').textContent).to.equal('Saving…');
    await click('Note 2');
    expect($('textarea').value).to.equal('Call Sam');
    await click('Note 1');
    expect($('textarea').value).to.equal('Buy oat milk');
    await until(() => expect($('.server').textContent).to.equal('Server has: Buy oat milk'));
    await click('Note 2');
    expect($('.server').textContent).to.equal('Server has: Call Sam');
  });

  const text = selector => $(selector).textContent;
  const texts = selector => $$(selector).map(el => el.textContent);
  const labelled = label => $(`[aria-label="${label}"]`);
  const press = async label => { labelled(label).click(); await frame(); };
  const submit = async form => { form.dispatchEvent(new Event('submit', { cancelable: true })); await frame(); };
  const key = async (target, init) => { target.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init })); await frame(); };

  it('groups the sidebar by stage, and every file of every scenario highlights without losing text', async function () {
    this.timeout(30000);
    expect(Array.from(host.querySelectorAll('nav h3'), el => el.textContent)).to.deep.equal(
      ['Basics', 'State', 'Forms and data', 'Lifecycle', 'Building blocks', 'Interaction and time', 'Async and sync', 'Whole apps']);
    for (const s of scenarios) {
      await go(s.id);
      await click('Code', host);
      for (const [i, f] of s.files.entries()) {
        if (i) await click(f.name, host.querySelector('.files'));
        const code = host.querySelector('.code code');
        expect(code.textContent, s.id + '/' + f.name).to.equal(f.source);
        // A stray apostrophe or slash would make a string or comment swallow markup or code.
        for (const el of code.querySelectorAll('.tok-string')) expect(el.textContent, s.id + '/' + f.name).to.not.match(/<\/|=>|\n.*\n/);
      }
    }
  });

  it('hello, props, children and lists show what they describe', async () => {
    await go('hello');
    expect(texts('p')).to.deep.equal(['Hello from kyvo.', 'Two plus two is 4.']);
    await go('props');
    expect(texts('p')).to.deep.equal(['Hello, Ada.', 'Hello, Hello, Grace.', 'Hello, Alan!']);
    await go('children');
    expect(texts('h3')).to.deep.equal(['Text', 'A list']);
    expect(texts('li')).to.deep.equal(['One', 'Two']);
    await go('lists');
    expect(texts('li')[2]).to.equal('Earth: 1 moons');
  });

  it('events: click, key and a link that stays put', async () => {
    await go('events');
    await click('Click me');
    expect(text('.last')).to.equal('Button clicked');
    await key($('input'), { key: 'q' });
    expect(text('.last')).to.equal('Key: q');
    $('a').click();
    await frame();
    expect(location.hash).to.equal('#/events');
    expect(text('.last')).to.equal('Link clicked, but we stayed here');
  });

  it('show and hide: both forms of conditional', async () => {
    await go('conditional');
    expect(text('.who')).to.equal('Please sign in.');
    expect($('.unread')).to.equal(null);
    await click('Sign in');
    await click('New message');
    expect([text('.who'), text('.unread')]).to.deep.equal(['Welcome back.', '1 unread']);
  });

  it('text input: follows typing and clears', async () => {
    await go('text-input');
    await type($('input'), 'Robin');
    expect(text('.greeting')).to.equal('Hello, Robin');
    await click('Clear');
    expect([$('input').value, text('.greeting')]).to.deep.equal(['', 'Who are you?']);
  });

  it('tabs: a conditional panel in the middle does not disturb its neighbours', async () => {
    await go('tabs');
    labelled('Nickname').value = 'Rob';
    await click('Help');
    await click('Shipping');
    $('input[type=checkbox]').click();                 // adds the Admin panel between the two
    await frame();
    expect(labelled('Nickname').value).to.equal('Rob');
    expect(texts('.section .body')).to.deep.equal(['Ships in two days.']);
  });

  it('tabs: panels keep what was typed, sections open, and the conditional tab comes and goes', async () => {
    await go('tabs');
    labelled('Nickname').value = 'Rob';
    await click('Help');
    await click('Shipping');
    expect(texts('.section .body')).to.deep.equal(['Ships in two days.']);
    await click('Profile');
    expect(labelled('Nickname').value).to.equal('Rob');
    expect(button('Admin')).to.equal(undefined);
    $('input[type=checkbox]').click();
    await frame();
    await click('Admin');
    expect($$('.panel').filter(p => !p.hidden).map(p => p.textContent)).to.deep.equal(['Secret settings.']);
  });

  it('sign-up: validates, blocks a double submit, shows a server error, then succeeds', async () => {
    await go('signup');
    await submit($('form'));
    expect(texts('.error')).to.deep.equal(['At least 3 characters', 'Needs an @', 'At least 8 characters']);
    await type($('input[name=name]'), 'taken');
    await type($('input[name=email]'), 'a@b.c');
    await type($('input[name=password]'), 'longenough');
    expect($$('.error').length).to.equal(0);
    // Submitting before the next frame must still be validated against what is in the fields now.
    $('input[name=name]').value = 'x';
    $('input[name=name]').dispatchEvent(new Event('input'));
    await submit($('form'));
    expect(button('Create account').disabled).to.equal(false);
    await type($('input[name=name]'), 'taken');
    await submit($('form'));
    expect(button('Creating…').disabled).to.equal(true);
    await until(() => expect(text('[role=alert]')).to.equal('That name is taken'));
    await type($('input[name=name]'), 'robin');
    await submit($('form'));
    await until(() => expect(text('.done')).to.equal('Welcome, robin.'));
  });

  it('table: pages, sorts, filters and selects', async () => {
    await go('table');
    const names = () => $$('tbody tr').map(tr => tr.children[1].textContent);
    expect(names().length).to.equal(8);
    labelled('Select ' + names()[0]).click();
    await frame();
    expect(labelled('Select page').indeterminate).to.equal(true);
    await press('Select page');
    expect(text('.summary')).to.equal('Page 1 of 3. 24 people, 8 selected.');
    await click('Next');
    await click('Next');
    expect(labelled('Select page').checked).to.equal(false);
    await type(labelled('Filter'), 'grace');
    expect(text('.summary')).to.equal('Page 1 of 1. 4 people, 8 selected.');
    expect(names().every(n => n.startsWith('Grace'))).to.equal(true);
    const scores = () => $$('tbody tr').map(tr => Number(tr.children[3].textContent));
    await click('Score');
    expect(scores()).to.deep.equal(scores().slice().sort((a, b) => a - b));
    await click('Score ↑');
    expect(scores()).to.deep.equal(scores().slice().sort((a, b) => b - a));
  });

  const markdown = async source => { await type(labelled('Markdown'), source); return $('.rendered'); };
  const shape = el => Array.from(el.children, child => child.tagName.toLowerCase());

  it('markdown: the preview follows the text, for every kind of block and mark', async () => {
    await go('markdown');
    expect($('.rendered h1').textContent).to.equal('Markdown');
    let out = await markdown('## Two\n###### Six\nOne line\nand the next\n\n- a\n* b\n3. c\n4) d\n```js\n<i> **x**\n\n- y\n```\nafter');
    expect(shape(out)).to.deep.equal(['h2', 'h6', 'p', 'ul', 'ol', 'pre', 'p']);
    expect(out.querySelector('p').textContent).to.equal('One line\nand the next');
    expect(texts('.rendered li')).to.deep.equal(['a', 'b', 'c', 'd']);
    expect(out.querySelector('ol').start).to.equal(3);
    expect(out.querySelector('pre code').textContent).to.equal('<i> **x**\n\n- y');
    out = await markdown('*em* **strong** `a*b [c]` [**bold** link](https://example.com/a_(b)) 2 * 3 * 4 #no');
    expect(shape(out.firstElementChild)).to.deep.equal(['em', 'strong', 'code', 'a']);
    expect(out.querySelector('code').textContent).to.equal('a*b [c]');
    expect(out.querySelector('a strong').textContent).to.equal('bold');
    expect(out.querySelector('a').getAttribute('href')).to.equal('https://example.com/a_(b)');
    expect(out.textContent).to.equal('em strong a*b [c] bold link 2 * 3 * 4 #no');
    out = await markdown('');
    expect(out.children.length).to.equal(0);
  });

  it('markdown: typed HTML stays text', async () => {
    await go('markdown');
    const html = '<img src=x onerror="window.pwned = 1"><script>window.pwned = 1</script>';
    for (const source of [html, '# ' + html, '- ' + html, '**' + html + '**', '`' + html + '`', '```\n' + html, '[' + html + '](https://a.b)']) {
      const out = await markdown(source);
      expect(out.querySelector('img, script'), source).to.equal(null);
      expect(out.textContent, source).to.include('<img src=x');
    }
    expect(window.pwned).to.equal(undefined);
  });

  it('markdown: only web and mail addresses become links', async () => {
    await go('markdown');
    for (const url of ['https://a.b', 'HTTP://a.b', 'mailto:a@b.c']) {
      const out = await markdown(`[x](${url})`);
      expect(out.querySelector('a').getAttribute('href'), url).to.equal(url);
    }
    const unsafe = ['javascript:alert(1)', 'JavaScript:alert`1`', 'JAVASCRIPT:x', ' javascript:x', 'java\tscript:x', 'java\nscript:x',
      'java\rscript:x', '\u0001javascript:x', '\u0000javascript:x', 'java\u0000script:x', '\u00a0javascript:x', '\ufeffjavascript:x',
      'javascript&#58;x', 'javascript%3Ax', 'data:text/html,<b>', 'vbscript:x', 'file:///etc/passwd', 'blob:x', '//a.b', '/path', '', 'httpſ://a.b'];
    for (const url of unsafe) {
      for (const source of [`[x](${url})`, `**[x](${url})**`]) {
        const out = await markdown(source);
        expect(out.querySelector('a'), JSON.stringify(source)).to.equal(null);
      }
    }
    expect((await markdown('[x](javascript:alert(1))')).textContent).to.equal('[x](javascript:alert(1))');
  });

  it('markdown: partial and malformed input is parsed, and quickly', async function () {
    this.timeout(20000);
    await go('markdown');
    const sample = labelled('Markdown').value;
    for (let i = 0; i <= sample.length; i++) parse(sample.slice(0, i));
    const awkward = ['`', '*', '**a ', '**a*b', '*a ', '[', '](', '[a](', '[a](b', '((', '#', '# ', '- ', '1', '1. ', '```\n', '\n', ' '];
    for (const piece of awkward) {
      const source = piece.repeat(Math.ceil(20000 / piece.length));
      for (const text of [source, '[a](' + source, ' '.repeat(5000) + source]) {
        const start = performance.now();
        parse(text);
        expect(performance.now() - start, JSON.stringify(piece)).to.be.below(1000);
      }
    }
  });

  it('undo: buttons and keys walk the history', async () => {
    await go('undo');
    const on = () => $$('.pixels [aria-pressed=true]').map(b => b.getAttribute('aria-label'));
    await press('Cell 1');
    await press('Cell 2');
    await click('Undo');
    expect(on()).to.deep.equal(['Cell 1']);
    await click('Redo');
    expect(on()).to.deep.equal(['Cell 1', 'Cell 2']);
    await key(document.body, { key: 'z', ctrlKey: true });
    await key(document.body, { key: 'z', metaKey: true });
    expect(on()).to.deep.equal([]);
    await key(document.body, { key: 'Z', ctrlKey: true, shiftKey: true });
    expect(on()).to.deep.equal(['Cell 1']);
    expect(text('.steps')).to.equal('1 steps back, 1 forward');
  });

  it('reorder: arrows and drops move the row with its note and focus', async () => {
    await go('reorder');
    const order = () => texts('.reorder .title');
    const note = labelled('Note for Build');
    note.value = 'soon';
    note.focus();
    await press('Move Build up');
    expect(order()).to.deep.equal(['Build', 'Design', 'Test', 'Ship']);
    expect(labelled('Note for Build')).to.equal(note);
    expect(note.value).to.equal('soon');
    if (Element.prototype.moveBefore) expect(document.activeElement).to.equal(note);
    const row = name => $$('.reorder li').find(li => li.querySelector('.title').textContent === name);
    row('Ship').dispatchEvent(new Event('dragstart', { bubbles: true }));
    row('Build').dispatchEvent(new Event('drop', { bubbles: true, cancelable: true }));
    await frame();
    expect(order()).to.deep.equal(['Ship', 'Build', 'Design', 'Test']);
  });

  it('chart: draws, pauses, and keeps its points when the feed changes', async () => {
    await go('profile');
    clock = sinon.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    await go('chart');
    const count = () => $('polyline').getAttribute('points').split(' ').filter(Boolean).length;
    clock.tick(600);
    await frame();
    expect(count()).to.equal(3);
    await click('Pause');
    clock.tick(1000);
    await frame();
    expect(count()).to.equal(3);
    await click('Resume');
    await type(labelled('Feed'), 'steps', 'change');
    clock.tick(200);
    await frame();
    expect(count()).to.equal(4);
    expect(text('.reading')).to.equal('Latest: 20');
    await go('counter');
    expect(clock.countTimers ? clock.countTimers() : Object.keys(clock.timers || {}).length).to.equal(0);
  });

  it('another library: built once, driven both ways, its nodes kept through renders and taken down on removal', async () => {
    await go('widget');
    const thumb = $('.slider-thumb');
    expect(thumb.getAttribute('aria-valuenow')).to.equal('30');
    expect(slidersRunning()).to.equal(1);
    const key = async k => { $('.slider-thumb').dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true })); await frame(); };
    await key('ArrowRight');
    await key('ArrowRight');
    expect(text('.reading')).to.equal('Volume: 32');
    await click('+10');
    expect(thumb.getAttribute('aria-valuenow')).to.equal('42');
    const track = $('.slider-track'), r = track.getBoundingClientRect();
    track.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 1, clientX: r.left + r.width * 0.75, clientY: r.top }));
    track.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 1 }));
    await frame();
    expect(text('.reading')).to.equal('Volume: 75');
    await click('Mute');
    expect(thumb.getAttribute('aria-valuenow')).to.equal('0');
    // Every one of those was a re-render; the library's nodes are the ones it built at the start.
    expect($('.slider-thumb')).to.equal(thumb);
    expect(slidersRunning()).to.equal(1);
    await click('Remove slider');
    expect($('.slider-track')).to.equal(null);
    expect(slidersRunning()).to.equal(0);
    await click('Add slider');
    expect($('.slider-thumb').getAttribute('aria-valuenow')).to.equal('0');
    expect(slidersRunning()).to.equal(1);
    await go('counter');
    expect(slidersRunning()).to.equal(0);
  });

  it('exit animations: each dialog leaves with its own animation, inert meanwhile, then goes', async () => {
    // The gallery's stylesheet is not loaded here: the same kind of rules, shorter.
    const sheet = document.head.appendChild(document.createElement('style'));
    sheet.textContent = '@keyframes g-out { to { opacity: 0 } } .zoom[data-exit] { animation: g-out 100ms forwards } .drop[data-exit] { animation: g-out 200ms forwards }';
    try {
      await go('exit');
      const dialog = name => $(`[role=dialog][aria-label="${name}"]`);
      await click('Open the zoom dialog');
      await click('Open the drop dialog');
      expect(dialog('Zoom dialog')).to.exist;
      expect(dialog('Drop dialog')).to.exist;
      await click('Close', dialog('Zoom dialog'));
      expect(dialog('Zoom dialog').dataset.exit).to.equal('zoom');
      expect(dialog('Zoom dialog').inert).to.equal(true);
      expect(dialog('Drop dialog').dataset.exit).to.equal(undefined);
      await until(() => expect(dialog('Zoom dialog')).to.equal(null));
      await click('Close', dialog('Drop dialog'));
      expect(dialog('Drop dialog').dataset.exit).to.equal('drop');
      await until(() => expect(dialog('Drop dialog')).to.equal(null));
      // Reopened while leaving: it stays, on the same element.
      await click('Open the zoom dialog');
      const el = dialog('Zoom dialog');
      await click('Close', el);
      await click('Open the zoom dialog');
      expect(dialog('Zoom dialog')).to.equal(el);
      expect(el.dataset.exit).to.equal(undefined);
      await sleep(200);
      expect(dialog('Zoom dialog')).to.equal(el);
    } finally { sheet.remove(); }
  });

  it('favorites: saves, rolls back a failure, and a newer click wins over an older failure', async () => {
    await go('favorites');
    await click('☆ Dune');
    expect(text('.server')).to.equal('Server has: nothing');
    await until(() => expect(text('.server')).to.equal('Server has: Dune'));
    $('input[type=checkbox]').click();
    await frame();
    await click('☆ Emma');
    expect(button('★ Emma')).to.exist;
    await until(() => expect(text('[role=alert]')).to.include('Emma'));
    expect(button('☆ Emma')).to.exist;
    // Two quick clicks that both fail end where the server is.
    await click('★ Dune');
    await click('☆ Dune');
    await sleep(600);
    expect(button('★ Dune')).to.exist;
    expect(JSON.parse(localStorage.getItem('gallery:favorites'))).to.deep.equal(['Dune']);
    localStorage.removeItem('gallery:favorites');
  });

  it('chat: one connection per room, drafts kept, newest message scrolled into view', async () => {
    await go('chat');
    await until(() => expect(texts('.messages li')).to.deep.equal(['Welcome to #general']));
    // The specs do not load styles.css, which is what gives the list its fixed height.
    $('.messages').style.cssText = 'height: 100px; overflow: auto';
    await type(labelled('Message'), 'half typed');
    await click('#random');
    expect(labelled('Message').value).to.equal('');
    await click('#general');
    expect(labelled('Message').value).to.equal('half typed');
    // #random was left before its greeting arrived, so its connection was closed in time.
    await sleep(250);
    await click('#random');
    expect(texts('.messages li')).to.deep.equal([]);
    await until(() => expect(texts('.messages li')).to.deep.equal(['Welcome to #random']));
    for (let i = 0; i < 8; i++) {
      await type(labelled('Message'), 'line ' + i);
      await submit($('form'));
    }
    await until(() => expect(texts('.messages li')).to.include('echo: line 7'));
    await frame();
    const list = $('.messages');
    expect(list.scrollHeight).to.be.above(list.clientHeight);
    expect(Math.abs(list.scrollHeight - list.clientHeight - list.scrollTop)).to.be.below(2);
  });

  it('mail: routes by address, marks read, steps with j and k, and empties the reply box', async () => {
    await go('mail');
    expect($('.empty')).to.exist;
    $('.inbox a').click();
    await until(() => expect(text('.message h3')).to.equal('Engine notes'));
    expect(location.hash).to.equal('#/mail/1');
    expect(host.querySelector('h1').textContent).to.equal('Mail reader');
    await type(labelled('Reply'), 'thanks');
    await key(labelled('Reply'), { key: 'j' });
    expect(location.hash).to.equal('#/mail/1');
    await key(document.body, { key: 'j' });
    await until(() => expect(text('.message h3')).to.equal('A bug'));
    expect(labelled('Reply').value).to.equal('');
    await key(document.body, { key: 'k' });
    await until(() => expect(text('.message h3')).to.equal('Engine notes'));
    await type(labelled('Reply'), 'ok');
    await submit($('form'));
    expect(text('.sent')).to.equal('Reply sent.');
    await click('Unread');
    expect($$('.inbox li').length).to.equal(2);          // the one still unread, and the open one
    history.back();
    await until(() => expect(location.hash).to.not.equal('#/mail/1'));
    await click('Close');
    await until(() => expect($('.empty')).to.exist);
    // Arriving with a message already in the address opens it.
    await go('counter');
    await go('mail/3');
    await until(() => expect(text('.message h3')).to.equal('Chess'));
  });

  it('kanban: adds, moves, drags, edits, searches, saves and loads its settings lazily', async () => {
    localStorage.removeItem('gallery:kanban');
    await go('kanban');
    const column = name => $(`section[aria-label="${name}"]`);
    const titles = name => Array.from(column(name).querySelectorAll('.title'), el => el.textContent);
    await type(labelled('New card'), 'Tidy up');
    await submit($('.kanban form'));
    expect(titles('To do')).to.include('Tidy up');
    await press('Move Tidy up right');
    expect(titles('Doing')).to.deep.equal(['Add examples', 'Tidy up']);
    column('To do').querySelector('li').dispatchEvent(new Event('dragstart', { bubbles: true }));
    column('Done').dispatchEvent(new Event('drop', { bubbles: true, cancelable: true }));
    await frame();
    expect(titles('Done')).to.deep.equal(['Write the docs']);
    await press('Edit Ship it');
    expect(document.activeElement).to.equal(labelled('Title'));
    await type(labelled('Title'), 'discarded');
    await key(labelled('Title'), { key: 'Escape' });
    expect($('[role=dialog]')).to.equal(null);
    expect(titles('To do')).to.deep.equal(['Ship it']);
    await press('Edit Ship it');
    await type(labelled('Title'), 'Ship it today');
    await submit($('[role=dialog]'));
    expect(titles('To do')).to.deep.equal(['Ship it today']);
    await type(labelled('Search cards'), 'ship');
    await until(() => expect($$('.column li').length).to.equal(1));
    expect(JSON.parse(localStorage.getItem('gallery:kanban')).cards.map(c => c.title)).to.include('Ship it today');
    await click('Settings');
    await until(() => expect($('.settings')).to.exist);
    $('.settings input').click();
    await frame();
    expect($('.kanban').classList.contains('compact')).to.equal(true);
    expect(JSON.parse(localStorage.getItem('gallery:kanban')).compact).to.equal(true);
    await click('Reset board');
    await type(labelled('Search cards'), '');
    await until(() => expect($$('.column li').length).to.equal(3));
    localStorage.removeItem('gallery:kanban');
  });

  // Last, because what these add stays in the examples' stores.
  for (const [id, form, label] of [['todos', 'form', 'New todo'], ['chat', 'form', 'Message'], ['kanban', '.kanban form', 'New card']]) {
    it(`${id}: the field is cleared when it is typed and submitted before the next render`, async () => {
      const key = 'gallery:kanban', saved = localStorage.getItem(key);
      await go(id);
      const input = labelled(label), search = id === 'kanban' && labelled('Search cards');
      if (search) search.value = 'kept';   // another field of the same form
      input.value = 'Quick one';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      $(form).dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      await frame();
      expect(demo().textContent).to.include('Quick one');
      expect(input.value).to.equal('');
      if (search) expect(search.value).to.equal('kept');
      if (saved == null) localStorage.removeItem(key); else localStorage.setItem(key, saved);
    });
  }
});
