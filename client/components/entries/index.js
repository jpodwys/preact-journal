import { app, viewEntries } from '../../js/app-state';
import ScrollViewport from '../virtual-scroll';
import EntryPreview from '../entry-preview';
import { readDate } from '../../js/utils';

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

  return (
    <ScrollViewport
      items={entries}
      renderer={renderer(filterText, fresh)}
      rowHeight={83}>
    </ScrollViewport>
  );
}
