// Seeds realistic authoring mistakes into the throwaway copy of the journal app. Each one is a single-line
// edit; `real-app.js` diffs the checker's output against the unseeded baseline to see which were caught.
const fs = require('fs'), path = require('path');
module.exports = function seed(dir) {
  const edit = (file, from, to) => {
    const p = path.join(dir, file), s = fs.readFileSync(p, 'utf8');
    if (!s.includes(from)) throw new Error('seed target missing in ' + file + ': ' + from);
    fs.writeFileSync(p, s.replace(from, to));
  };
  // 1. mutate the store in place instead of replacing the value (the #1 rule of the framework)
  edit('js/actions/entry-actions.js', "set({ entryId: entry.id, entries: [entry, ...app.entries] });", "app.entries.push(entry); set({ entryId: entry.id });");
  // 2. typo in a hook name
  edit('components/virtual-scroll/index.js', "const s = state({ offset: 0, height: 0 })", "const s = statee({ offset: 0, height: 0 })");
  // 3. unitless numeric style (the browser silently ignores it)
  edit('components/virtual-scroll/index.js', "top: start*rowHeight + 'px'", "top: start*rowHeight");
  // 4. misspelled store field read
  edit('components/header/index.js', "const { view, userId, filter, filterText } = app,", "const { view, userIdd, filter, filterText } = app,");
  // 5. wrong event name
  edit('components/virtual-scroll/index.js', "listen(window, 'resize', resized, EVENT_OPTS);", "listen(window, 'resizee', resized, EVENT_OPTS);");
  // 6. misspelled local-state field
  edit('components/entry/index.js', "{s.text}\n      </div>", "{s.txt}\n      </div>");
  // 7. effect whose arrow accidentally returns a timer id instead of a cleanup function
  edit('components/virtual-scroll/index.js', "effect(() => { resized(); scrolled(); });", "effect(() => setInterval(() => {}, 1000));");
  // 8. wrong value type written to the store
  edit('js/actions/global-actions.js', "set({ dark: !app.dark, dialogMode: '' });", "set({ dark: 'toggle', dialogMode: '' });");
};
