// ITERATION 5: an app screen, the kind of thing a phone app shows. A header, a virtualized list of tappable 64px rows
// made of several small components each, swipe-to-archive, and a tab bar. Data changes only once a second: what is
// measured here is scrolling, tapping and swiping, not a firehose.
import { h, render } from '../../../../core.js';
import { Grid } from '../iter2/grid.js';
import { app, view, init, openItem, toggleStar, archive, showTab } from './data.js';

const ROW = 64;

const Avatar = ({ name, hue, online }) => {
  const [a, b] = name.split(' ');
  return <span class="av" style={`background:hsl(${hue},45%,38%)`}>{a[0] + b[0]}{online && <i class="dot" />}</span>;
};
const Time = ({ minutes }) => <time>{minutes < 1 ? 'now' : minutes < 60 ? minutes + 'm' : minutes < 1440 ? Math.floor(minutes / 60) + 'h' : Math.floor(minutes / 1440) + 'd'}</time>;
const Heading = ({ name, minutes, unread }) => <div class="t1"><b class={unread ? 'new' : ''}>{name}</b><Time minutes={minutes} /></div>;
const Preview = ({ text }) => <div class="t2">{text}</div>;
const Badge = ({ count }) => <span class={count ? 'badge' : 'badge none'}>{count || ''}</span>;
const Star = ({ on }) => (
  <svg viewBox="0 0 24 24" width="20" height="20"><path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z" fill={on ? '#fbbf24' : 'none'} stroke={on ? '#fbbf24' : '#7b8aa3'} stroke-width="1.6" /></svg>
);
const StarButton = ({ id, on }) => (
  <button class="star" aria-label="Star" aria-pressed={String(on)} onClick={e => { e.stopPropagation(); toggleStar(id); }}><Star on={on} /></button>
);

// Swiping a row writes its offset to the store on every move, so the row follows the finger through renders.
let startX = 0;
const down = (id, e) => { startX = e.clientX; app.swipe = { id, dx: 0 }; };
const move = (id, e) => { if (app.swipe && app.swipe.id === id) app.swipe = { id, dx: e.clientX - startX }; };
const up = id => {
  const s = app.swipe;
  app.swipe = null;
  if (s && s.id === id && Math.abs(s.dx) > 160) archive(id);
};

const Item = ({ m, y, open, dx }) => (
  <div class={'item' + (open ? ' open' : '')} data-id={m.id} style={`transform:translate(${dx}px,${y}px)`}
    onClick={() => openItem(m.id)} onPointerDown={e => down(m.id, e)} onPointerMove={e => move(m.id, e)}
    onPointerUp={() => up(m.id)} onPointerCancel={() => { app.swipe = null; }}>
    <Avatar name={m.name} hue={m.hue} online={m.online} />
    <div class="mid">
      <Heading name={m.name} minutes={m.minutes} unread={m.unread} />
      <Preview text={m.text} />
    </div>
    <Badge count={m.unread} />
    <StarButton id={m.id} on={m.starred} />
  </div>
);

const Header = ({ unread }) => (
  <header class="bar"><a href="?iter=1" aria-label="Back">‹</a><h1>Inbox</h1><span class="total">{unread.toLocaleString()} unread</span></header>
);

const TABS = [['all', 'All'], ['unread', 'Unread'], ['starred', 'Starred']];
const TabBar = ({ counts }) => (
  <nav class="tabs">
    {TABS.map(([key, label]) => (
      <button key={key} class={app.tab === key ? 'on' : ''} onClick={() => showTab(key)}>{label}<small>{counts[key].toLocaleString()}</small></button>
    ))}
  </nav>
);

const App = ({ height }) => {
  const { ids, counts, items } = view(), s = app.swipe;
  return (
    <div class="appscreen">
      <Header unread={counts.unread} />
      <Grid ids={ids} rowH={ROW} height={height} renderRow={(k, y) => {
        const m = items[k];
        return <Item key={m.id} m={m} y={y} open={app.open === m.id} dx={s && s.id === m.id ? s.dx : 0} />;
      }} />
      <TabBar counts={counts} />
    </div>
  );
};

export function start(opts) {
  init(opts);
  // the same list height on every device, so the same number of rows is rendered
  render(<App height={opts.gridH || 640} />, document.getElementById('app'));
  window.__ready = true;
}
