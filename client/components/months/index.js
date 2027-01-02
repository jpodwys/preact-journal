import { app, viewEntries } from '../../js/app-state';
import { route } from '../../js/navigation';

const NAMES = 'JanFebMarAprMayJunJulAugSepOctNovDec';

// Every month written in, newest year first. A month opens an ordinary search for it, such as 2026-06.
export default () => {
  const counts = {}, now = new Date().toLocaleDateString('en-CA').slice(0, 7);
  // A date is whatever was typed: one that does not start with a month is in no block.
  viewEntries().forEach(({ date }) => {
    const key = date.slice(0, 7);
    if(/^\d{4}-(0[1-9]|1[0-2])$/.test(key)) counts[key] = (counts[key] || 0) + 1;
  });
  // The entries are newest first, so the years are too. A year with no entries is left out.
  const years = [...new Set(Object.keys(counts).map(key => key.slice(0, 4)))];
  if(!years.length) return <h2 class="center-text fade-up entry-text">It's empty in here!</h2>

  return (
    <div class="fade-up">
      {years.map(year =>
        <section>
          <div class="first-row">{year}</div>
          <div class="month-grid">
            {[...Array(12).keys()].map(i => {
              const key = year + '-' + String(i + 1).padStart(2, '0'), count = counts[key];
              // A month still to come has no block, unless something is dated in it.
              return (count || key <= now) && (
                <button
                  class="month-block"
                  disabled={!count}
                  style={{ background: `rgba(66, 133, 244, ${count ? Math.min(count, 20) / 40 + .1 : 0})` }}
                  onclick={() => { app.filterText = key; route('/search'); }}>
                  <div>{NAMES.substr(i * 3, 3)}</div>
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
