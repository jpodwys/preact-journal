// Specs drive the real App with real events, following the TodoMVC app specification.
const { expect } = window.chai;
import './seed.js';
import { h, render } from 'kyvo/core';
import { App } from '../src/app.js';
import { app, load, filterFromHash } from '../src/store.js';

// Taken before any spec writes to the store.
const initial = { todos: app.todos, filter: app.filter };

const frame = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
const todo = (id, title, completed = false) => ({ id, title, completed });
const saved = () => JSON.parse(localStorage.getItem('todos-kyvo'));

describe('todomvc', () => {
  let host, errors, onerror;
  const $ = selector => host.querySelector(selector);
  const $$ = selector => Array.from(host.querySelectorAll(selector));
  const titles = () => $$('.todo-list label').map(l => l.textContent);
  const row = i => $$('.todo-list li')[i];
  const click = async el => { el.click(); await frame(); };
  const key = async (el, name) => { el.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true })); await frame(); };
  const add = async title => { $('.new-todo').value = title; await key($('.new-todo'), 'Enter'); };
  const edit = async (i, value) => {
    row(i).querySelector('label').dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    await frame();
    const field = $('.edit');
    if (value !== undefined) field.value = value;
    return field;
  };
  const go = async hash => {
    const changed = new Promise(r => addEventListener('hashchange', r, { once: true }));
    location.hash = hash;
    await changed;
    await frame();
  };
  const boot = async (todos = [], hash = '#/') => {
    history.replaceState(null, '', hash);
    Object.assign(app, { todos, filter: filterFromHash() });
    host = document.body.appendChild(document.createElement('div'));
    render(<App />, host);
    await frame();
  };
  const three = () => [todo(1, 'alpha'), todo(2, 'beta', true), todo(3, 'gamma')];

  beforeEach(() => {
    localStorage.clear();
    errors = [];
    onerror = window.onerror;
    window.onerror = message => { errors.push(message); return true; };
  });
  afterEach(async () => {
    render(null, host);
    host.remove();
    await frame();
    window.onerror = onerror;
    history.replaceState(null, '', location.pathname + location.search);
    expect(errors).to.deep.equal([]);
  });

  it('starts from the saved todos and the route in the address', async () => {
    await boot();
    expect(initial).to.deep.equal({ todos: [todo(7, 'seeded', true)], filter: 'completed' });
  });

  describe('no todos', () => {
    it('shows the header and hides the main section and footer', async () => {
      await boot();
      expect($('.todoapp .header h1').textContent).to.equal('todos');
      expect($('.main')).to.equal(null);
      expect($('.footer')).to.equal(null);
    });

    it('focuses the new todo field on load', async () => {
      await boot();
      expect(document.activeElement).to.equal($('.new-todo'));
    });

    it('hides them again when the last todo is removed', async () => {
      await boot([todo(1, 'alpha')]);
      await click($('.destroy'));
      expect($('.main')).to.equal(null);
      expect($('.footer')).to.equal(null);
    });
  });

  describe('new todo', () => {
    it('adds trimmed todos in order on Enter and clears the field', async () => {
      await boot();
      await add('  first ');
      await add('second');
      expect(titles()).to.deep.equal(['first', 'second']);
      expect($('.new-todo').value).to.equal('');
      expect(new Set(app.todos.map(t => t.id)).size).to.equal(2);
    });

    it('does not add an empty todo', async () => {
      await boot();
      await add('   ');
      expect(app.todos).to.deep.equal([]);
    });

    it('waits for Enter', async () => {
      await boot();
      $('.new-todo').value = 'typing';
      await key($('.new-todo'), 'g');
      expect(app.todos).to.deep.equal([]);
      expect($('.new-todo').value).to.equal('typing');
    });
  });

  describe('items', () => {
    it('toggles one todo, marking its row completed', async () => {
      await boot(three());
      await click(row(0).querySelector('.toggle'));
      expect(row(0).classList.contains('completed')).to.equal(true);
      expect(app.todos[0].completed).to.equal(true);
      await click(row(0).querySelector('.toggle'));
      expect(row(0).classList.contains('completed')).to.equal(false);
      expect(app.todos[0].completed).to.equal(false);
    });

    it('removes a todo with its destroy button', async () => {
      await boot(three());
      await click(row(1).querySelector('.destroy'));
      expect(titles()).to.deep.equal(['alpha', 'gamma']);
    });
  });

  describe('toggle all', () => {
    const boxes = () => $$('.toggle').map(b => b.checked);

    it('completes every todo, then clears every one', async () => {
      await boot(three());
      await click($('.toggle-all'));
      expect(boxes()).to.deep.equal([true, true, true]);
      await click($('.toggle-all'));
      expect(boxes()).to.deep.equal([false, false, false]);
    });

    it('is checked exactly when every todo is completed', async () => {
      await boot(three());
      expect($('.toggle-all').checked).to.equal(false);
      await click(row(0).querySelector('.toggle'));
      await click(row(2).querySelector('.toggle'));
      expect($('.toggle-all').checked).to.equal(true);
      await click(row(1).querySelector('.toggle'));
      expect($('.toggle-all').checked).to.equal(false);
    });

    it('works from its label', async () => {
      await boot(three());
      await click($('label[for="toggle-all"]'));
      expect(boxes()).to.deep.equal([true, true, true]);
    });
  });

  describe('editing', () => {
    it('starts on double-click, with the current title, focused', async () => {
      await boot(three());
      expect($('.edit')).to.equal(null);
      const field = await edit(0);
      expect(row(0).classList.contains('editing')).to.equal(true);
      expect(field.value).to.equal('alpha');
      expect(document.activeElement).to.equal(field);
    });

    it('saves a trimmed title on Enter', async () => {
      await boot(three());
      await key(await edit(0, '  ALPHA  '), 'Enter');
      expect(titles()).to.deep.equal(['ALPHA', 'beta', 'gamma']);
      expect($('.editing')).to.equal(null);
      expect($('.edit')).to.equal(null);
    });

    it('saves on blur', async () => {
      await boot(three());
      (await edit(2, 'GAMMA')).blur();
      await frame();
      expect(titles()).to.deep.equal(['alpha', 'beta', 'GAMMA']);
      expect($('.editing')).to.equal(null);
    });

    it('discards the edit on Escape, and the next edit starts from the saved title', async () => {
      await boot(three());
      await key(await edit(0, 'discarded'), 'Escape');
      expect(titles()).to.deep.equal(['alpha', 'beta', 'gamma']);
      expect($('.editing')).to.equal(null);
      expect((await edit(0)).value).to.equal('alpha');
    });

    for (const [how, finish] of [['Enter', f => key(f, 'Enter')], ['blur', async f => { f.blur(); await frame(); }]]) {
      it('removes the todo when the edit is left empty, on ' + how, async () => {
        await boot(three());
        await finish(await edit(1, '   '));
        expect(titles()).to.deep.equal(['alpha', 'gamma']);
        expect($('.editing')).to.equal(null);
      });
    }

    it('saves, without errors, when the filter removes the row being edited', async () => {
      await boot(three());
      await edit(0, 'kept');
      await go('#/completed');
      expect(app.todos[0].title).to.equal('kept');
      expect(titles()).to.deep.equal(['beta']);
    });
  });

  describe('input method composition', () => {
    const composingKey = async (el, name, init) => {
      el.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, ...init }));
      await frame();
    };
    const ways = [['isComposing', { isComposing: true }], ['keyCode 229', { keyCode: 229 }]];

    for (const [how, init] of ways) {
      it('does not add a todo on a composing Enter, by ' + how, async () => {
        await boot();
        $('.new-todo').value = 'half';
        await composingKey($('.new-todo'), 'Enter', init);
        expect(app.todos).to.deep.equal([]);
        expect($('.new-todo').value).to.equal('half');
      });

      it('keeps editing on a composing Enter or Escape, by ' + how, async () => {
        await boot(three());
        const field = await edit(0, 'half');
        await composingKey(field, 'Enter', init);
        await composingKey(field, 'Escape', init);
        expect($('.edit')).to.equal(field);
        expect(app.todos[0].title).to.equal('alpha');
      });
    }
  });

  // Chrome fires `blur` when a focused input is removed; this stands in for the browsers that do not.
  describe('without blur events', () => {
    const swallow = e => e.stopImmediatePropagation();
    beforeEach(() => window.addEventListener('blur', swallow, true));
    afterEach(() => window.removeEventListener('blur', swallow, true));

    it('saves when the filter removes the row being edited', async () => {
      await boot(three());
      await edit(0, 'kept');
      await go('#/completed');
      expect(app.todos[0].title).to.equal('kept');
    });

    it('still discards an Escaped edit', async () => {
      await boot(three());
      await key(await edit(0, 'discarded'), 'Escape');
      await go('#/completed');
      expect(app.todos[0].title).to.equal('alpha');
    });
  });

  describe('counter', () => {
    const count = () => $('.todo-count').textContent;

    it('counts active todos and pluralizes', async () => {
      await boot(three());
      expect(count()).to.equal('2 items left');
      expect($('.todo-count strong').textContent).to.equal('2');
      await click(row(0).querySelector('.toggle'));
      expect(count()).to.equal('1 item left');
      await click(row(2).querySelector('.toggle'));
      expect(count()).to.equal('0 items left');
    });
  });

  describe('clear completed', () => {
    it('is shown only when a todo is completed', async () => {
      await boot([todo(1, 'alpha')]);
      expect($('.clear-completed')).to.equal(null);
      await click($('.toggle'));
      expect($('.clear-completed').textContent).to.equal('Clear completed');
    });

    it('removes the completed todos', async () => {
      await boot(three());
      await click($('.clear-completed'));
      expect(titles()).to.deep.equal(['alpha', 'gamma']);
      expect($('.clear-completed')).to.equal(null);
    });
  });

  describe('routing', () => {
    const selected = () => $$('.filters a.selected').map(a => a.textContent);

    it('has a link for each route', async () => {
      await boot(three());
      expect($$('.filters a').map(a => a.getAttribute('href'))).to.deep.equal(['#/', '#/active', '#/completed']);
      expect(selected()).to.deep.equal(['All']);
    });

    it('filters as the address changes and marks the current link', async () => {
      await boot(three());
      await go('#/active');
      expect(titles()).to.deep.equal(['alpha', 'gamma']);
      expect(selected()).to.deep.equal(['Active']);
      await go('#/completed');
      expect(titles()).to.deep.equal(['beta']);
      expect(selected()).to.deep.equal(['Completed']);
      await go('#/');
      expect(titles()).to.deep.equal(['alpha', 'beta', 'gamma']);
      expect(selected()).to.deep.equal(['All']);
    });

    it('follows a click on a filter link', async () => {
      await boot(three());
      const changed = new Promise(r => addEventListener('hashchange', r, { once: true }));
      $('a[href="#/active"]').click();
      await changed;
      await frame();
      expect(titles()).to.deep.equal(['alpha', 'gamma']);
    });

    it('starts on the route in the address', async () => {
      await boot(three(), '#/completed');
      expect(titles()).to.deep.equal(['beta']);
      expect(selected()).to.deep.equal(['Completed']);
    });

    it('drops a row from a filtered list as soon as it no longer matches', async () => {
      await boot(three(), '#/active');
      await click(row(0).querySelector('.toggle'));
      expect(titles()).to.deep.equal(['gamma']);
      expect(row(0).querySelector('.toggle').checked).to.equal(false);
    });

    it('keeps the footer and counter when the filter shows nothing', async () => {
      await boot([todo(1, 'alpha')], '#/completed');
      expect(titles()).to.deep.equal([]);
      expect($('.todo-count').textContent).to.equal('1 item left');
    });
  });

  describe('persistence', () => {
    it('saves id, title and completed, and nothing about editing', async () => {
      await boot();
      await add('alpha');
      await click($('.toggle'));
      await edit(0, 'half typed');
      expect(saved()).to.deep.equal([{ id: app.todos[0].id, title: 'alpha', completed: true }]);
    });

    it('clears the field and keeps working when storage refuses the write', async () => {
      await boot();
      const setItem = Storage.prototype.setItem;
      Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError'); };
      try {
        await add('alpha');
      } finally {
        Storage.prototype.setItem = setItem;
      }
      expect($('.new-todo').value).to.equal('');
      expect(titles()).to.deep.equal(['alpha']);
    });

    it('loads what was saved', async () => {
      await boot();
      localStorage.setItem('todos-kyvo', JSON.stringify(three()));
      expect(load()).to.deep.equal(three());
    });

    it('starts empty when the saved value is unreadable', async () => {
      await boot();
      for (const bad of ['{', '{"a":1}', 'null']) {
        localStorage.setItem('todos-kyvo', bad);
        expect(load(), bad).to.deep.equal([]);
      }
    });
  });
});
