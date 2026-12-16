import { h } from '../../packages/kyvo/core';

import Router from '../router';
import Header from '../header';
import DialogWrapper from '../dialog-wrapper';
import useShortcuts from '../../js/shortcuts';

export default (props, ctx) => {
  useShortcuts(ctx);
  return (
    <div>
      <Header />
      <main>
        <Router />
      </main>
      <DialogWrapper />
    </div>
  );
};
