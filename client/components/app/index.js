import { h } from '../../packages/kyvo/core';

import { useRouter } from '../../js/router';
import Header from '../header';
import Login from '../login';
import Entries from '../entries';
import Search from '../search';
import Entry from '../entry';
import DialogWrapper from '../dialog-wrapper';
import { handleRouteChange } from '../../js/actions/global-actions';
import useShortcuts from '../../js/shortcuts';
import { app } from '../../js/app-state';

// The screen for each view. A view that is not here (an unknown URL, before its redirect) shows nothing.
const entry = <Entry/>;
const screens = {
  '/': <Login/>,
  '/switch': <Login cancelable/>,
  '/entries': <Entries/>,
  '/search': <Search/>,
  '/entry': entry,
  '/new': entry
};

export default (props, ctx) => {
  useRouter(ctx, handleRouteChange);
  useShortcuts(ctx);
  return (
    <div>
      <Header />
      <main>
        {screens[app.view]}
      </main>
      <DialogWrapper />
    </div>
  );
};
