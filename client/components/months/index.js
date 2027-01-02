import { app, viewEntries } from '../../js/app-state';
import { readDate } from '../../js/utils';
import { route } from '../../js/navigation';

// Every month written in, newest year first. A month opens an ordinary search for it, such as 2026-06.
export default () => {
  const months = Map.groupBy(viewEntries(), entry => entry.date.slice(0, 7)), now = new Date().toLocaleDateString('en-CA');
  // The entries are newest first, so the years are too. A year with no entries is left out, and so is a date that cannot be read.
  const years = [...new Set([...months.keys()].map(key => readDate(key + '-01')[0]))].filter(year => year);
  if(!years.length) return <h2 class="center-text fade-up entry-text">It's empty in here!</h2>

  return (
    <div class="fade-up">
      {years.map(year =>
        <section>
          <div class="first-row">{year}</div>
          <div class="month-grid">
            {Array(12).fill().map((_, i) => {
              const key = year + '-' + String(i + 101).slice(1), count = months.get(key)?.length;
              // '2026-06' sorts before any day in it. A month still to come has no block, unless something is dated in it.
              return (count || key <= now) && (
                <button
                  class="month-block"
                  disabled={!count}
                  style={{ background: `rgba(66, 133, 244, ${count ? Math.min(count, 20) / 40 + .1 : 0})` }}
                  onclick={() => { app.filterText = key; route('/search'); }}>
                  <div>{readDate(key + '-01')[1]}</div>
                  <small>{count || '–'}</small>
                </button>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
};
