import { app } from '../../js/app-state';
import { route } from '../../js/navigation';
import { searchThisDay, openRandomEntry } from '../../js/actions/entry-actions';
import Entries from '../entries';
import Icon from '../icon';

// With nothing to search for, offer the two canned searches, a random entry and the months; otherwise the results are the entries list (which has its own empty state).
export default () => app.filter || app.filterText ? <Entries /> : (
  <ul class="menu fade-up dark-fill entry-text">
    <li onclick={() => { app.filter = 'favorites'; }}>
      <Icon icon="star-filled"/>
      <span>Favorites</span>
    </li>
    <li onclick={searchThisDay}>
      <Icon icon="calendar"/>
      <span>On this day</span>
    </li>
    <li onclick={openRandomEntry}>
      <Icon icon="dice"/>
      <span>Random entry</span>
    </li>
    <li onclick={() => route('/months')}>
      <Icon icon="grid"/>
      <span>By month</span>
    </li>
  </ul>
);
