const { expect } = window.chai;
localStorage.clear();
import { render } from '../src/kyvo/core.js';
import { app } from '../src/store.js';
import { App } from '../src/app.js';
const frame = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
const wait = ms => new Promise(r => setTimeout(r, ms));
const $ = (host, s) => host.querySelector(s), $$ = (host, s) => [...host.querySelectorAll(s)];
const type = (input, text) => { input.value = text; input.dispatchEvent(new Event('input', { bubbles: true })); };
const submit = form => form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
const titles = host => $$(host, '.books > li:not([data-exit]) .title').map(e => e.textContent);
const until = async (fn, ms = 2000) => { const end = Date.now() + ms; for (;;) { try { return fn(); } catch (e) { if (Date.now() > end) throw e; await frame(); } } };

describe('tutorial app', () => {
  let host;
  before(() => { host = document.createElement('div'); document.body.appendChild(host); render(<App />, host); });
  it('adds books and persists', async () => {
    const input = $(host, '.add input');
    type(input, 'Dune'); await frame(); submit($(host, '.add')); await frame();
    expect(input.value).to.equal('');
    type(input, '  Emma '); await frame(); submit($(host, '.add')); await frame();
    type(input, '   '); await frame(); submit($(host, '.add')); await frame();
    expect(titles(host)).to.deep.equal(['Dune', 'Emma']);
    expect(JSON.parse(localStorage.getItem('books')).map(b => b.title)).to.deep.equal(['Dune', 'Emma']);
    expect(host.textContent).to.contain('2 left to read');
  });
  it('clears the field when a book is typed and submitted before the next render', async () => {
    const input = $(host, '.add input'), before = app.books;
    type(input, ''); await frame();
    type(input, 'Quick'); submit($(host, '.add')); await frame();
    expect(titles(host)).to.deep.equal(['Dune', 'Emma', 'Quick']);
    expect(input.value).to.equal('');
    app.books = before;
    await until(() => expect($$(host, '.books > li').length).to.equal(2));
  });
  it('toggles read', async () => {
    $(host, '.books li input[type=checkbox]').click(); await frame();
    expect(host.textContent).to.contain('1 left to read');
    expect($(host, '.books li').className).to.equal('book read');
  });
  it('renames with focus', async () => {
    $$(host, '.books li')[1].querySelector('button').click(); await frame();
    const input = $(host, '.books li form input');
    expect(document.activeElement).to.equal(input);
    expect(input.value).to.equal('Emma');
    type(input, 'Middlemarch'); await frame(); submit($(host, '.books li form')); await frame();
    expect(titles(host)).to.deep.equal(['Dune', 'Middlemarch']);
  });
  it('filters (debounced)', async () => {
    const q = $(host, 'input[type=search]');
    type(q, 'mid'); await frame();
    expect(app.query).to.equal('');
    await wait(200); await frame();
    expect(app.query).to.equal('mid');
    await until(() => expect(titles(host)).to.deep.equal(['Middlemarch']));
    await until(() => expect($$(host, '.books > li').length).to.equal(1));
    type(q, ''); await wait(200); await frame();
    await until(() => expect(titles(host)).to.deep.equal(['Dune', 'Middlemarch']));
  });
  it('removes and undoes in place', async () => {
    $$(host, '.books li')[0].querySelectorAll('button')[1].click(); await frame();
    expect(titles(host)).to.deep.equal(['Middlemarch']);
    expect(host.textContent).to.contain('Removed Dune');
    $(host, '.toast button').click(); await frame();
    expect(titles(host)).to.deep.equal(['Dune', 'Middlemarch']);
    await until(() => expect($(host, '.toast')).to.equal(null));
  });
  it('toast times out', async function () {
    this.timeout(8000);
    $$(host, '.books li')[1].querySelectorAll('button')[1].click(); await frame();
    expect($(host, '.toast')).to.not.equal(null);
    await wait(5100); await frame();
    expect(app.removed).to.equal(null);
    await until(() => expect($(host, '.toast')).to.equal(null));
    expect(titles(host)).to.deep.equal(['Dune']);
  });
});
