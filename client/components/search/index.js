import { app } from '../../js/app-state';
import { countThisDay, thisDayText } from '../../js/utils';
import { route } from '../../js/navigation';
import { searchThisDay } from '../../js/actions/entry-actions';
import Entries from '../entries';
import { openRandomEntry } from '../../js/actions/entry-actions';
import Icon from '../icon';

// With nothing to search for, offer other ways to find an entry; otherwise the results are the entries list (which has its own empty state).
// Favorites and On this day are a step in the history of their own, so that going back shows this menu again (handleRouteChange).
export default () => app.filter || app.filterText ? <Entries /> : (
  <ul class="menu fade-up dark-fill entry-text">
    <li onclick={() => { route('/search'); searchThisDay(); }}>
      <Icon icon="calendar"/>
      <span>{thisDayText(countThisDay(app.entries))}</span>
    </li>

    <li onclick={openRandomEntry}>
      <Icon icon="dice"/>
      <span>Random entry</span>
    </li>

    <li onclick={() => route('/months')}>
      <Icon icon="grid"/>
      <span>By month</span>
    </li>

    <li onclick={() => { route('/search'); app.filter = 'favorites'; }}>
      <Icon icon="star-filled"/>
      <span>Favorites</span>
    </li>
  </ul>
);
