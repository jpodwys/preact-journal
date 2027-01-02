import { app, viewEntries } from '../../js/app-state';
import ScrollViewport from '../virtual-scroll';
import EntryPreview from '../entry-preview';
import Icon from '../icon';
import { plainClick } from '../../js/navigation';
import { applyFilters, readDate, thisDay } from '../../js/utils';
import { searchThisDay } from '../../js/actions/entry-actions';

// The labels are sticky: each stays in view beside its own entries, and the next one pushes it out.
const group = (items, part, label, draw) => [...Map.groupBy(items, entry => readDate(entry.date)[part])].map(([name, items]) =>
  <section>
    <div class={label}>{name}</div>
    {draw(items)}
  </section>
);

const renderer = (filterText, fresh) => items => group(items, 0, 'list-year', items => group(items, 1, 'list-month', items =>
  items.map(entry => <EntryPreview entry={entry} filterText={filterText} fresh={fresh.includes(entry.id)}/>)));

export default () => {
  const { filterText, fresh } = app, entries = viewEntries();
  if(!entries.length){
    return <h2 class="center-text fade-up entry-text">It's empty in here!</h2>
  }

  // Search results are this list too: the line is only for the main one. It counts what the search it opens will find.
  const count = app.view === '/entries' && applyFilters('/search', thisDay(), '', entries).length;

  // The line is beside the virtual list, not a row in it: every row there has to be 83px tall.
  return (
    <div>
      {count > 0 &&
        <a href="/search" class="on-this-day dark-fill" onclick={e => { if(plainClick(e)) searchThisDay(); }}>
          <Icon icon="calendar"/>
          {`${count} entr${count > 1 ? 'ies' : 'y'} on this day`}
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
