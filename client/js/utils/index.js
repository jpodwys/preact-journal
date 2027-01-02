import { clear, del } from '../idb';

const findObjectIndexById = (id, list) => list.findIndex(obj => obj.id === id);

// Newest first. The oldest-first choice is switched off: sort order is switched off
function sortObjectsByDate (list /* , sort = 'desc' */) {
  if(!list) return [];
  return list.sort((a, b) => (a.date < b.date) - (a.date > b.date) /* ) * (sort === 'desc' ? 1 : -1 */);
};

// The entries written on today's month and day, in an earlier year. Goes by the date alone: text that mentions the date does not count.
// Formatting a date is slow, and this runs at every render of the main list, so today's is formatted once and not for each entry.
const onThisDay = list => {
  const today = new Date().toLocaleDateString('en-CA'), day = today.slice(4);
  return list.filter(({ date }) => date.slice(4) === day && date < today);
};

function applyFilters (view, query, filter, /* sort, */ list) {
  if(view === '/search' && !query && !filter) return [];
  list = list.filter(entry => !entry.deleted);
  if(filter === 'favorites') list = list.filter(entry => entry.favorited);
  if(filter === 'day') list = onThisDay(list);
  list = sortObjectsByDate(list /* , sort */);
  if(!query) return list;
  query = query.toLowerCase();
  return list.flatMap(obj => {
    const i = obj.text.toLowerCase().indexOf(query), start = Math.max(0, i - 40);
    return i < 0 ? obj.date.includes(query) ? obj : [] : { ...obj, previewText: (start ? '...' : '') + obj.text.substr(start) };
  });
};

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
  onThisDay,
  applyFilters,
  getViewFromPathname,
  clearData
};
