import { app } from '../../js/app-state';
import { searchThisDay, openRandomEntry } from '../../js/actions/entry-actions';
import { countThisDay, thisDayText } from '../../js/utils';
import Entries from '../entries';
import Icon from '../icon';

// With nothing to search for, offer the two canned searches and a random entry; otherwise the results are the entries list (which has its own empty state).
export default () => app.filter || app.filterText ? <Entries /> : (
  <ul class="menu fade-up dark-fill entry-text">
    <li onclick={() => { app.filter = 'favorites'; }}>
      <Icon icon="star-filled"/>
      <span>Favorites</span>
    </li>
    <li onclick={searchThisDay}>
      <Icon icon="calendar"/>
      <span>{thisDayText(countThisDay(app.entries))}</span>
    </li>
    <li onclick={openRandomEntry}>
      <Icon icon="dice"/>
      <span>Random entry</span>
    </li>
  </ul>
);
