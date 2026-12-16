import { h } from '../../packages/kyvo/core';

import { useRouter } from '../router';
import Header from '../header';
import Login from '../login';
import Entries from '../entries';
import Search from '../search';
import Entry from '../entry';
import DialogWrapper from '../dialog-wrapper';
import { handleRouteChange } from '../../js/actions/global-actions';
import shortcuts from '../../js/shortcuts';
import { app } from '../../js/app-state';

// A plain function, not a component. A view with no case (an unknown URL, before its redirect) shows nothing.
export const screen = view => {
  switch(view) {
    // Keyed, so switching between these two starts with empty fields.
    case '/':        return <Login key={view}/>;
    case '/switch':  return <Login key={view} cancelable/>;
    case '/entries': return <Entries/>;
    case '/search':  return <Search/>;
    case '/entry':   // Fallthrough
    case '/new':     return <Entry/>;
  }
};

export default (props, ctx) => {
  useRouter(ctx, handleRouteChange);
  shortcuts(ctx);
  return (
    <div>
      <Header />
      <main>
        {screen(app.view)}
      </main>
      <DialogWrapper />
    </div>
  );
};
