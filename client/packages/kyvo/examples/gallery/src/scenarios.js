// The routes, in order of difficulty. Each file is imported twice: to run, and (`?source`) as the text on the Code tab.
// In a scenario with several files, the first is its entry.
import Hello from './scenarios/hello.js';
import helloSource from './scenarios/hello.js?source';
import Props from './scenarios/props.js';
import propsSource from './scenarios/props.js?source';
import Children from './scenarios/children.js';
import childrenSource from './scenarios/children.js?source';
import Lists from './scenarios/lists.js';
import listsSource from './scenarios/lists.js?source';
import Counter from './scenarios/counter.js';
import counterSource from './scenarios/counter.js?source';
import Events from './scenarios/events.js';
import eventsSource from './scenarios/events.js?source';
import Conditional from './scenarios/conditional.js';
import conditionalSource from './scenarios/conditional.js?source';
import TextInput from './scenarios/text-input.js';
import textInputSource from './scenarios/text-input.js?source';
import Cart from './scenarios/cart.js';
import cartSource from './scenarios/cart.js?source';
import Todos from './scenarios/todos.js';
import todosSource from './scenarios/todos.js?source';
import Settings from './scenarios/settings.js';
import settingsSource from './scenarios/settings.js?source';
import Search from './scenarios/search.js';
import searchSource from './scenarios/search.js?source';
import Preferences from './scenarios/preferences.js';
import preferencesSource from './scenarios/preferences.js?source';
import Stopwatch from './scenarios/stopwatch.js';
import stopwatchSource from './scenarios/stopwatch.js?source';
import Modal from './scenarios/modal.js';
import modalSource from './scenarios/modal.js?source';
import Profile from './scenarios/profile.js';
import profileSource from './scenarios/profile.js?source';
import Metronome from './scenarios/metronome.js';
import metronomeSource from './scenarios/metronome.js?source';
import Notes from './scenarios/notes.js';
import notesSource from './scenarios/notes.js?source';
import Widget from './scenarios/widget/index.js';
import widgetIndexSource from './scenarios/widget/index.js?source';
import widgetSliderSource from './scenarios/widget/slider.js?source';
import Tabs from './scenarios/tabs.js';
import tabsSource from './scenarios/tabs.js?source';
import Signup from './scenarios/signup.js';
import signupSource from './scenarios/signup.js?source';
import Table from './scenarios/table.js';
import tableSource from './scenarios/table.js?source';
import Markdown from './scenarios/markdown/index.js';
import markdownIndexSource from './scenarios/markdown/index.js?source';
import markdownParseSource from './scenarios/markdown/parse.js?source';
import Uploads from './scenarios/uploads/index.js';
import uploadsIndexSource from './scenarios/uploads/index.js?source';
import uploadsRowSource from './scenarios/uploads/row.js?source';
import uploadsButtonSource from './scenarios/uploads/button.js?source';
import uploadsCssSource from './scenarios/uploads/uploads.module.css?source';
import Undo from './scenarios/undo.js';
import undoSource from './scenarios/undo.js?source';
import Reorder from './scenarios/reorder.js';
import reorderSource from './scenarios/reorder.js?source';
import Chart from './scenarios/chart.js';
import chartSource from './scenarios/chart.js?source';
import ExitDemo from './scenarios/exit.js';
import exitSource from './scenarios/exit.js?source';
import Favorites from './scenarios/favorites.js';
import favoritesSource from './scenarios/favorites.js?source';
import Chat from './scenarios/chat.js';
import chatSource from './scenarios/chat.js?source';
import Mail from './scenarios/mail/index.js';
import mailIndexSource from './scenarios/mail/index.js?source';
import mailStoreSource from './scenarios/mail/store.js?source';
import mailListSource from './scenarios/mail/list.js?source';
import mailMessageSource from './scenarios/mail/message.js?source';
import Kanban from './scenarios/kanban/index.js';
import kanbanIndexSource from './scenarios/kanban/index.js?source';
import kanbanStoreSource from './scenarios/kanban/store.js?source';
import kanbanColumnSource from './scenarios/kanban/column.js?source';
import kanbanEditorSource from './scenarios/kanban/editor.js?source';
import kanbanSettingsSource from './scenarios/kanban/settings.js?source';

const file = (name, source) => ({ name, source });

export const scenarios = [
  {
    stage: 'Basics', id: 'hello', title: 'Hello', teaches: 'components, JSX', Demo: Hello, files: [file('hello.js', helloSource)],
    about: 'A component is a plain function that returns what to show. Braces drop a JavaScript value into the markup.',
    tip: 'To show two elements side by side, wrap them in one. Returning an array from a component throws.'
  },
  {
    stage: 'Basics', id: 'props', title: 'Props', teaches: 'passing data down', Demo: Props, files: [file('props.js', propsSource)],
    about: 'A parent passes values like attributes, and the component receives them in props. Defaults are ordinary JavaScript.',
    tip: 'times="2" passes the string "2", not the number. Use braces for anything that is not a string.'
  },
  {
    stage: 'Basics', id: 'children', title: 'Children', teaches: 'composition', Demo: Children, files: [file('children.js', childrenSource)],
    about: 'A component can wrap whatever is put between its tags, which is how layout pieces are built.'
  },
  {
    stage: 'Basics', id: 'lists', title: 'Lists', teaches: 'map, key', Demo: Lists, files: [file('lists.js', listsSource)],
    about: 'There is no loop syntax: build the elements with map.'
  },
  {
    stage: 'State', id: 'counter', title: 'Counter', teaches: 'ctx.state', Demo: Counter, files: [file('counter.js', counterSource)],
    about: 'ctx.state gives a component an object that survives renders. Assign to a field and the app re-renders. There is no setter to call.',
    tip: 'The initial object is used on the first render only. Passing a different one later changes nothing.'
  },
  {
    stage: 'State', id: 'events', title: 'Events', teaches: 'handlers', Demo: Events, files: [file('events.js', eventsSource)],
    about: 'Attributes starting with "on" are event handlers, and they receive the browser event itself.',
    tip: 'onclick={save()} calls save during every render, not on click. Write onclick={save} or onclick={() => save()}.'
  },
  {
    stage: 'State', id: 'conditional', title: 'Show and hide', teaches: 'conditional rendering', Demo: Conditional, files: [file('conditional.js', conditionalSource)],
    about: 'Use a ternary to pick between two things, and && to show something or nothing.',
    tip: 'In count && ..., a count of 0 puts "0" on the page. Write count > 0 && ... instead.'
  },
  {
    stage: 'State', id: 'text-input', title: 'Text input', teaches: 'value, oninput', Demo: TextInput, files: [file('text-input.js', textInputSource)],
    about: 'State holds the text, the input shows it, and each keystroke writes it back.',
    tip: 'Use oninput to follow every keystroke. onchange waits until the field is committed, for example when it loses focus.'
  },
  {
    stage: 'State', id: 'cart', title: 'Shared cart', teaches: 'store', Demo: Cart, files: [file('cart.js', cartSource)],
    about: 'A store is shared state. Any component reads it by name, and any write re-renders everything, so nothing needs to subscribe.',
    tip: 'Replace the array, as add and remove do. After cart.items.push(id) the screen does not update.'
  },
  {
    stage: 'State', id: 'todos', title: 'Todo list', teaches: 'keys, per-row state', Demo: Todos, files: [file('todos.js', todosSource)],
    about: 'Each row keeps its own editing flag. Start editing a row, then move another to the top: the flag stays with its todo because of the key.',
    tip: 'Without the key on each row, pressing To top while a row is being edited would leave the edit box on a different todo.'
  },
  {
    stage: 'Forms and data', id: 'settings', title: 'Settings form', teaches: 'form controls, styles', Demo: Settings, files: [file('settings.js', settingsSource)],
    about: 'Bind each control by setting its value or checked, and storing what the event reports.',
    footgun: 'If a handler rejects or ignores what was typed, so the stored value does not change, the control goes on showing the typed text.'
  },
  {
    stage: 'Forms and data', id: 'search', title: 'Search a list', teaches: 'derived data, debounced', Demo: Search, files: [file('search.js', searchSource)],
    about: 'The matching names are computed during render. debounced delays the update until typing pauses.',
    tip: 'A second debounced in the same component needs its own key as the fourth argument. A development build throws without one.'
  },
  {
    stage: 'Forms and data', id: 'preferences', title: 'Saved preferences', teaches: 'watch', Demo: Preferences, files: [file('preferences.js', preferencesSource)],
    about: 'watch runs a function after each changed write to a store. It suits persistence.',
    tip: 'Call watch once, outside components. It cannot be removed, and a development build throws if it is called during a render.'
  },
  {
    stage: 'Lifecycle', id: 'stopwatch', title: 'Stopwatch', teaches: 'ctx.effect, live props', Demo: Stopwatch, files: [file('stopwatch.js', stopwatchSource)],
    about: 'ctx.effect starts work once and cleans it up on removal. Change the step while it runs: the timer picks it up without restarting.',
    footgun: 'If the timer used a destructured step, it would keep adding the first value after you change it, with no error. Read props.step.'
  },
  {
    stage: 'Lifecycle', id: 'modal', title: 'Modal', teaches: 'listen, ref, conditional rendering', Demo: Modal, files: [file('modal.js', modalSource)],
    about: 'The Escape listener exists only while the modal does. A ref receives the element once it is on the page.',
    tip: 'A ref runs when its element is created, not on later renders. To focus again while the element stays, call focus() yourself.'
  },
  {
    stage: 'Lifecycle', id: 'profile', title: 'Profile by id', teaches: 'key, loading and errors', Demo: Profile, files: [file('profile.js', profileSource)],
    about: 'Write a message on both cards, then pick another user. The card without a key keeps the old name and your message. The keyed card starts over and loads the new user.'
  },
  {
    stage: 'Lifecycle', id: 'metronome', title: 'Metronome', teaches: 'effect', Demo: Metronome, files: [file('metronome.js', metronomeSource)],
    about: 'effect restarts one piece of work when a listed value changes, while the component and its state stay. Change the speed: the timer is replaced and the count carries on. A key would reset the count.',
    tip: 'With an empty list instead of [s.ms], pressing Faster would change the number shown but not the speed of the timer.'
  },
  {
    stage: 'Lifecycle', id: 'notes', title: 'Autosaving notes', teaches: 'keyed debounced, key', Demo: Notes, files: [file('notes.js', notesSource)],
    about: 'Type, then switch notes at once. The pending save still reaches the note you typed in.',
    tip: "Store what's typed right away and delay only the save. Otherwise, switching notes and back before the save runs shows the old text."
  },
  {
    stage: 'Lifecycle', id: 'widget', title: 'Another library', teaches: 'ref, effect, DOM kyvo does not own', Demo: Widget, files: [file('index.js', widgetIndexSource), file('slider.js', widgetSliderSource)],
    about: 'slider.js is written without kyvo, like a map or chart library. Drag it or use the arrow keys, then press +10: changes flow both ways, and the slider is built once however often the page re-renders.',
    tip: 'Give the library an element that kyvo renders with no children. kyvo compares its own renders, never the page, so it leaves the library\'s nodes alone.',
    footgun: "If kyvo's own class on that element changes, kyvo sets the whole attribute and any classes the library added are gone. Let one of them own the class, or wrap the element."
  },
  {
    stage: 'Building blocks', id: 'tabs', title: 'Tabs and accordion', teaches: 'reusable components', Demo: Tabs, files: [file('tabs.js', tabsSource)],
    about: 'Tabs reads the title of each child, and each accordion section keeps its own state. Neither knows what it contains.',
    footgun: 'If you filter the empty slot out of props.children, a panel switched on in the middle shifts the later ones, and open sections or typed text in them are lost.'
  },
  {
    stage: 'Building blocks', id: 'signup', title: 'Sign-up form', teaches: 'validation, async submit', Demo: Signup, files: [file('signup.js', signupSource)],
    about: 'Errors are computed from the fields on each render. While the request runs the button is disabled, so it cannot be sent twice.',
    tip: 'If the component is removed while a request is running, later writes to its state do nothing. Put work that must still happen in a store.'
  },
  {
    stage: 'Building blocks', id: 'table', title: 'Data table', teaches: 'derived data', Demo: Table, files: [file('table.js', tableSource)],
    about: 'Only the search text, sort, page and selection are stored. The visible rows are worked out from those on every render.',
    tip: 'Clamp the stored page to the number of pages. Otherwise, filtering while on a later page can leave you on an empty one.'
  },
  {
    stage: 'Building blocks', id: 'markdown', title: 'Markdown editor', teaches: 'text to elements', Demo: Markdown, files: [file('index.js', markdownIndexSource), file('parse.js', markdownParseSource)],
    about: 'The preview follows every keystroke. parse.js turns the text into elements, not an HTML string, and they are rendered like any other children.',
    tip: 'kyvo ignores innerHTML. Build elements from text you do not trust, and typed tags show up as text.',
    footgun: 'Elements do not make a link safe: a javascript: address runs script when clicked. Allow the schemes you want, as safe() does, rather than listing ones to block.'
  },
  {
    stage: 'Building blocks', id: 'uploads', title: 'Styled upload queue', teaches: 'CSS Modules', Demo: Uploads,
    files: [file('index.js', uploadsIndexSource), file('row.js', uploadsRowSource), file('button.js', uploadsButtonSource), file('uploads.module.css', uploadsCssSource)],
    about: 'Styling as an app needs it: variants, states, a progress bar, enter and exit animations, and a layout that adapts to its own width. The CSS is an ordinary file whose class names the build makes unique. kyvo has no part in it.',
    tip: 'Import class names one by one. A misspelt name is then a build error, where styles.typo is silently undefined.',
    footgun: 'The build must know the file is a module: with esbuild, set the .module.css loader to local-css and link the .css file it writes beside the script.'
  },
  {
    stage: 'Interaction and time', id: 'undo', title: 'Undo and redo', teaches: 'history, listen', Demo: Undo, files: [file('undo.js', undoSource)],
    about: 'Because values are replaced and never changed, the history is simply the old values. Paint, then undo with the buttons or Ctrl/Cmd+Z.'
  },
  {
    stage: 'Interaction and time', id: 'reorder', title: 'Drag to reorder', teaches: 'keys, drag events', Demo: Reorder, files: [file('reorder.js', reorderSource)],
    about: 'Type a note in a row, then drag it or use the arrows. The row moves with its note, because the key identifies it.'
  },
  {
    stage: 'Interaction and time', id: 'chart', title: 'Live chart', teaches: 'effect, SVG', Demo: Chart, files: [file('chart.js', chartSource)],
    about: 'effect restarts the data timer when you change feed or pause, while the points already drawn stay.',
    tip: 'The timer reads s.values on every tick. A copy taken when the effect started would drop the points added since.'
  },
  {
    stage: 'Interaction and time', id: 'exit', title: 'Exit animations', teaches: 'Exit', Demo: ExitDemo, files: [file('exit.js', exitSource)],
    about: 'Open each dialog, then close it. The zoom dialog shrinks and fades; the drop dialog tips over and falls. Both are removed from the state at once, and Exit keeps each on the page until its own [data-exit] rule has finished. While a dialog leaves it cannot be clicked.',
    tip: 'Exit waits only for animations its [data-exit] rule starts. With no rule, or with animation turned off for reduced motion, the dialog goes on the next frame.',
    footgun: 'A leaving child is drawn with its last props. A component that reads what it shows from a store finds it already cleared, so pass it in as props, as Dialog does.'
  },
  {
    stage: 'Async and sync', id: 'favorites', title: 'Optimistic favorites', teaches: 'async actions, rollback', Demo: Favorites, files: [file('favorites.js', favoritesSource)],
    about: 'A star changes at once and is saved afterwards. Turn on failing saves to watch it roll back.',
    tip: 'After a failed save, roll back to what the server last confirmed. A value read before the await may be out of date by then.'
  },
  {
    stage: 'Async and sync', id: 'chat', title: 'Chat rooms', teaches: 'effect, drafts, autoscroll', Demo: Chat, files: [file('chat.js', chatSource)],
    about: 'One effect keeps a connection per room and another scrolls to new messages. Each room keeps its own unsent draft.'
  },
  {
    stage: 'Whole apps', id: 'mail', title: 'Mail reader', teaches: 'routing, shared store, shortcuts', Demo: Mail, files: [file('index.js', mailIndexSource), file('store.js', mailStoreSource), file('list.js', mailListSource), file('message.js', mailMessageSource)],
    about: 'The open message is in the address, so Back works. The code is split into a store, a list and a message view.',
    tip: 'Opening another message empties the reply box, because the view is keyed. Keep drafts in the store if they should survive.'
  },
  {
    stage: 'Whole apps', id: 'kanban', title: 'Kanban board', teaches: 'everything together', Demo: Kanban, files: [file('index.js', kanbanIndexSource), file('store.js', kanbanStoreSource), file('column.js', kanbanColumnSource), file('editor.js', kanbanEditorSource), file('settings.js', kanbanSettingsSource)],
    about: 'A store with saved state, keyed columns and cards, dragging, an edit dialog, debounced search and a lazily loaded panel.'
  }
];
