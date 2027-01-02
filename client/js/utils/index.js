import { clear, del } from '../idb';

const findObjectIndexById = (id, list) => list.findIndex(obj => obj.id === id);

// Newest first. The oldest-first choice is switched off: sort order is switched off
function sortObjectsByDate (list /* , sort = 'desc' */) {
  if(!list) return [];
  return list.sort((a, b) => (a.date < b.date) - (a.date > b.date) /* ) * (sort === 'desc' ? 1 : -1 */);
};

// What "On this day" searches for, such as 06-30: an ordinary search, so text that mentions it counts as well.
const thisDay = () => new Date().toLocaleDateString('en-CA').slice(5);

function applyFilters (view, query, filter, /* sort, */ list) {
  if(view === '/search' && !query && !filter) return [];
  list = list.filter(entry => !entry.deleted);
  if(filter === 'favorites') list = list.filter(entry => entry.favorited);
  list = sortObjectsByDate(list /* , sort */);
  if(!query) return list;
  query = query.toLowerCase();
  return list.flatMap(obj => {
    const i = obj.text.toLowerCase().indexOf(query), start = Math.max(0, i - 40);
    return i < 0 ? obj.date.includes(query) ? obj : [] : { ...obj, previewText: (start ? '...' : '') + obj.text.substr(start) };
  });
};

// How many entries the "On this day" search would find, and the text that says so.
const countThisDay = list => applyFilters('/search', thisDay(), '', list).length;
const thisDayText = count => `${count || 'No'} ${count === 1 ? 'entry' : 'entries'} on this day`;

function getViewFromPathname (href) {
  if(href.includes('/new')) return '/new';
  var i = href.lastIndexOf('/');
  return i > 0 ? href.substr(0, i) : href;
};

function clearData (userId) {
  if(userId) {
    del('entries_' + userId);
    localStorage.removeItem('timestamp_' + userId);
  } else {
    clear();
    localStorage.clear();
  }
};

export {
  findObjectIndexById,
  sortObjectsByDate,
  thisDay,
  applyFilters,
  countThisDay,
  thisDayText,
  getViewFromPathname,
  clearData
};
