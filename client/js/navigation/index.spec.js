import { h } from '../../packages/kyvo/core';
import { mount, fireEvent } from '../../../test/mount';
import { useNavigation, route } from './index';

// Black-box: mount a component that calls useNavigation, drive the URL via route() / history / clicks, and assert what
// the handler is told. Which screen each view shows is covered by the App spec.
describe('navigation', () => {
  let env;
  const originalPathname = location.pathname;

  afterEach(() => {
    if(env) env.cleanup();
    env = null;
    history.replaceState(null, null, originalPathname);
  });

  const Navigating = ({ onChange }, ctx) => {
    useNavigation(ctx, onChange);
    return h('div', null);
  };

  function mountNavigation (path, onChange = () => {}) {
    history.replaceState(null, null, path);
    return mount(h(Navigating, { onChange }));
  }

  it('calls onChange on mount with the current pathname', () => {
    const onChange = sinon.spy();
    env = mountNavigation('/entries', onChange);
    expect(onChange.calledOnce).to.be.true;
    expect(onChange.args[0][0]).to.equal('/entries');
  });

  describe('route(url, replace)', () => {
    it('pushes a history entry and calls onChange with the new URL', () => {
      const onChange = sinon.spy();
      env = mountNavigation('/', onChange);
      onChange.resetHistory();
      const before = history.length;

      route('/entries');

      expect(location.pathname).to.equal('/entries');
      expect(history.length).to.equal(before + 1);
      expect(onChange.calledOnceWith('/entries')).to.be.true;
    });

    it('replaces the current history entry when replace is true', () => {
      env = mountNavigation('/');
      const before = history.length;
      route('/entry/5', true);
      expect(location.pathname).to.equal('/entry/5');
      expect(history.length).to.equal(before);
    });

    it('scrolls to the top on push', () => {
      env = mountNavigation('/');
      const scrollSpy = sinon.spy(window, 'scrollTo');
      try {
        route('/entries');
        expect(scrollSpy.calledWith(0, 0)).to.be.true;
      } finally { scrollSpy.restore(); }
    });

    it('keeps a redirect that onChange makes during a navigation', () => {
      env = mountNavigation('/', url => { if(url === '/entries') route('/', true); });
      const before = history.length;

      route('/entries');

      expect(location.pathname).to.equal('/');
      expect(history.length).to.equal(before + 1);
    });

    it('is a harmless history write when useNavigation is not mounted', () => {
      history.replaceState(null, null, '/');
      route('/entries', true);
      expect(location.pathname).to.equal('/entries');
    });
  });

  it('calls onChange on popstate with the new location', () => {
    const onChange = sinon.spy();
    env = mountNavigation('/', onChange);
    onChange.resetHistory();

    history.pushState(null, null, '/entry/9');
    window.dispatchEvent(new PopStateEvent('popstate'));

    expect(onChange.calledOnceWith('/entry/9')).to.be.true;
  });

  describe('document click interception', () => {
    // Bail-out paths leave the default action in place, which Karma's headless
    // Chrome treats as a real navigation (a page reload). Swallow the default
    // at the window (after the document handler has decided) and
    // record whether it was prevented.
    let prevented;
    const swallowDefault = e => { prevented = e.defaultPrevented; e.preventDefault(); };
    beforeEach(() => { prevented = undefined; window.addEventListener('click', swallowDefault); });
    afterEach(() => window.removeEventListener('click', swallowDefault));

    function addLink (attrs, text) {
      const link = document.createElement('a');
      Object.keys(attrs).forEach(k => link.setAttribute(k, attrs[k]));
      if(text) link.appendChild(text);
      env.host.appendChild(link);
      return link;
    }

    const click = (node, init) => {
      node.dispatchEvent(new MouseEvent('click', Object.assign({ bubbles: true, cancelable: true, button: 0 }, init)));
    };

    it('routes internal /-prefixed links and walks up to the enclosing <a>', () => {
      env = mountNavigation('/');
      const inner = document.createElement('span');
      inner.textContent = 'go';
      addLink({ href: '/entries' }, inner);

      fireEvent.click(inner);

      expect(prevented).to.be.true;
      expect(location.pathname).to.equal('/entries');
    });

    it('routes links with target="_self"', () => {
      env = mountNavigation('/');
      click(addLink({ href: '/entries', target: '_self' }));
      expect(prevented).to.be.true;
      expect(location.pathname).to.equal('/entries');
    });

    ['ctrlKey', 'metaKey', 'shiftKey', 'altKey'].forEach(mod => {
      it(`does not route when ${mod} is held`, () => {
        env = mountNavigation('/');
        click(addLink({ href: '/entries' }), { [mod]: true });
        expect(prevented).to.be.false;
        expect(location.pathname).to.equal('/');
      });
    });

    it('does not route on a non-primary (middle) click', () => {
      env = mountNavigation('/');
      click(addLink({ href: '/entries' }), { button: 1 });
      expect(prevented).to.be.false;
      expect(location.pathname).to.equal('/');
    });

    it('does not route a click event that is not a mouse click (no button)', () => {
      env = mountNavigation('/');
      const a = addLink({ href: '/entries' });
      a.addEventListener('click', e => e.preventDefault());   // keep the browser itself from following it
      a.dispatchEvent(new Event('click', { bubbles: true, cancelable: true }));
      expect(location.pathname).to.equal('/');
    });

    it('does not route links with target="_blank"', () => {
      env = mountNavigation('/');
      click(addLink({ href: '/entries', target: '_blank' }));
      expect(prevented).to.be.false;
      expect(location.pathname).to.equal('/');
    });

    it('ignores clicks on links whose href does not start with /', () => {
      env = mountNavigation('/');
      click(addLink({ href: 'https://example.com' }));
      expect(prevented).to.be.false;
      expect(location.pathname).to.equal('/');
    });

    it('ignores clicks outside any link', () => {
      env = mountNavigation('/');
      const span = document.createElement('span');
      env.host.appendChild(span);
      click(span);
      expect(prevented).to.be.false;
      expect(location.pathname).to.equal('/');
    });

    // A listener's error does not reach dispatchEvent's caller, so it is caught where the browser reports it.
    it('ignores a click whose target is not an element', () => {
      env = mountNavigation('/');
      const errors = [], onError = e => { errors.push(e.message); e.preventDefault(); };
      window.addEventListener('error', onError);
      try {
        click(document);
        click(env.host.appendChild(document.createTextNode('x')));
      } finally { window.removeEventListener('error', onError); }
      expect(errors).to.deep.equal([]);
      expect(location.pathname).to.equal('/');
    });
  });

  describe('listener cleanup', () => {
    it('stops intercepting clicks and handling popstate after it unmounts', () => {
      const onChange = sinon.spy();
      env = mountNavigation('/', onChange);
      onChange.resetHistory();
      env.cleanup();
      env = null;

      const a = document.createElement('a');
      a.setAttribute('href', '/entries');
      document.body.appendChild(a);
      // Record whether anything intercepted the click, then stop the browser really following the link.
      let intercepted;
      document.addEventListener('click', e => { intercepted = e.defaultPrevented; e.preventDefault(); }, { once: true });
      fireEvent.click(a);
      a.remove();
      expect(intercepted, 'click no longer intercepted').to.be.false;
      expect(location.pathname).to.equal('/');

      window.dispatchEvent(new PopStateEvent('popstate'));
      expect(onChange.called, 'popstate no longer reported').to.be.false;
    });

    it('route() after unmount is just a history write (no onChange, no errors)', () => {
      const onChange = sinon.spy();
      env = mountNavigation('/', onChange);
      onChange.resetHistory();
      env.cleanup();
      env = null;
      route('/entries', true);
      expect(location.pathname).to.equal('/entries');
      expect(onChange.called).to.be.false;
    });
  });
});
