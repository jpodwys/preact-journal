import { app, viewEntries } from '../../js/app-state';
import ScrollViewport from '../virtual-scroll';
import EntryPreview from '../entry-preview';
import Icon from '../icon';
import { plainClick } from '../../js/navigation';
import { applyFilters, readDate, thisDay } from '../../js/utils';
import { searchThisDay } from '../../js/actions/entry-actions';

const year = entry => readDate(entry.date)[0], month = entry => readDate(entry.date)[1];

// The labels are sticky: each stays in view beside its own entries, and the next one pushes it out.
const renderer = (filterText, fresh) => items =>
  [...Map.groupBy(items, year)].map(([name, items]) =>
    <section>
      <div class="list-year">{name}</div>
      {[...Map.groupBy(items, month)].map(([name, items]) =>
        <section>
          <div class="list-month">{name}</div>
          {items.map(entry => <EntryPreview entry={entry} filterText={filterText} fresh={fresh.includes(entry.id)}/>)}
        </section>
      )}
    </section>
  );

export default () => {
  const { filterText, fresh } = app, entries = viewEntries();
  if(!entries.length){
    return <h2 class="center-text fade-up entry-text">It's empty in here!</h2>
  }

  // Search results are this list too: the line is only for the main one. It counts what the search it opens will find.
  const count = app.view === '/entries' ? applyFilters('/search', thisDay(), '', entries).length : 0;

  // The line is beside the virtual list, not a row in it: every row there has to be 83px tall.
  return (
    <div>
      {count > 0 &&
        <a href="/search" class="on-this-day dark-fill" onclick={e => { if(plainClick(e)) searchThisDay(); }}>
          <Icon icon="calendar"/>
          {`${count} ${count > 1 ? 'entries' : 'entry'} on this day`}
          <Icon icon="left" class="rotate180"/>
        </a>
      }
      <ScrollViewport
        items={entries}
        renderer={renderer(filterText, fresh)}
        rowHeight={83}>
      </ScrollViewport>
    </div>
  );
}
