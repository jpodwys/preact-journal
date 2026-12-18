import { h } from '../../packages/kyvo/core';
import { mount, fireEvent } from '../../../test/mount';
import { app } from '../../js/app-state';
import Dialog from './index';

describe('dialog', () => {
  let env;
  afterEach(() => { if(env) env.cleanup(); env = null; });

  function mountDialog () {
    return mount(h(Dialog, { type: 'menu' }, h('p', null, 'inside')), { state: { dialogMode: 'menu' } });
  }

  it('puts its children in the box, and names the box and backdrop after its type', () => {
    env = mountDialog();
    expect(env.host.querySelector('.modal-dialog.modal-menu').textContent).to.equal('inside');
    expect(env.host.querySelector('.modal-overlay.modal-menu')).to.exist;
  });

  it('clears dialogMode when the backdrop is clicked, not when the box is', () => {
    env = mountDialog();
    fireEvent.click(env.getByText('inside'));
    expect(app.dialogMode).to.equal('menu');
    fireEvent.click(env.host.querySelector('.modal-overlay'));
    expect(app.dialogMode).to.equal('');
  });
});
