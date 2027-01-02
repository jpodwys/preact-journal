import Login from '../login';
import Entries from '../entries';
import Search from '../search';
import Months from '../months';
import Entry from '../entry';
import { useNavigation } from '../../js/navigation';
import { handleRouteChange } from '../../js/actions/global-actions';
import { app } from '../../js/app-state';

// The screen for each view. A view that is not here (an unknown URL, before its redirect) shows nothing.
const entry = <Entry/>;
const screens = {
  '/': <Login/>,
  '/switch': <Login cancelable/>,
  '/entries': <Entries/>,
  '/search': <Search/>,
  '/months': <Months/>,
  '/entry': entry,
  '/new': entry
};

export default () => {
  useNavigation(handleRouteChange);
  return screens[app.view];
};
