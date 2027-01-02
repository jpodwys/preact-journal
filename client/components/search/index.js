import { app } from '../../js/app-state';
import { day } from '../../js/utils';
import { route } from '../../js/navigation';
import Entries from '../entries';
import Icon from '../icon';

// With nothing to search for, offer other ways to find an entry; otherwise the results are the entries list (which has its own empty state).
// Favorites and On this day are a step in the history of their own, so that going back shows this menu again (handleRouteChange).
export default () => app.filter || app.filterText ? <Entries /> : (
  <ul class="menu fade-up dark-fill entry-text">
    <li onclick={() => { route('/search'); app.filterText = day().slice(5); }}>
      <Icon icon="calendar"/>
      <span>On this day</span>
    </li>


    <li onclick={() => { route('/search'); app.filter = 'favorites'; }}>
      <Icon icon="star-filled"/>
      <span>Favorites</span>
    </li>
  </ul>
);
