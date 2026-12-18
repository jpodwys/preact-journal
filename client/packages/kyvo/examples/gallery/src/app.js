import { store } from 'kyvo/core';
import { scenarios } from './scenarios.js';
import { highlight } from './highlight.js';

// Hash routing: #/<scenario id>. The tab is not part of the address and goes back to Read on each new page.
// Anything after the id (#/mail/2) belongs to the scenario itself.
const fromHash = () => (scenarios.find(s => s.id === location.hash.split('/')[1]) || scenarios[0]).id;
// `menu` is the phone drawer; `opened` holds the stages the reader has opened (replaced, never changed, as values are).
const stages = [...new Set(scenarios.map(s => s.stage))];
const stageOf = id => scenarios.find(s => s.id === id).stage;
export const nav = store({ id: fromHash(), tab: 'read', file: 0, menu: false, ready: false, opened: { [stageOf(fromHash())]: true } });
// Sidebar animations start after the first frame, so stages open on load appear open without sliding.
requestAnimationFrame(() => requestAnimationFrame(() => { nav.ready = true; }));
export const sync = () => {
  const id = fromHash();
  if (id !== nav.id) Object.assign(nav, { id, tab: 'read', file: 0, menu: false, opened: { ...nav.opened, [stageOf(id)]: true } });
};
addEventListener('hashchange', sync);

// Escape closes the drawer. ← and → go to the previous and next scenario, unless focus is in a demo or the code, or a key is held.
addEventListener('keydown', e => {
  if (e.key === 'Escape' && nav.menu) { nav.menu = false; return; }
  if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
  if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.defaultPrevented || nav.menu || (e.target.closest && e.target.closest('.panes'))) return;
  const to = scenarios[scenarios.findIndex(s => s.id === nav.id) + (e.key === 'ArrowLeft' ? -1 : 1)];
  if (to) location.hash = '#/' + to.id;
});

const Tab = ({ name, label }) => (
  <button role="tab" aria-selected={String(nav.tab === name)} onclick={() => { nav.tab = name; }}>{label}</button>
);

const Code = ({ files }) => {
  const shown = files[nav.file] || files[0];
  return (
    <div class="code">
      {files.length > 1 && (
        <div class="files" aria-label="Files">
          {files.map((f, i) => <button aria-pressed={String(f === shown)} onclick={() => { nav.file = i; }}>{f.name}</button>)}
        </div>
      )}
      <pre aria-label={shown.name}><code>{highlight(shown.source, shown.name)}</code></pre>
    </div>
  );
};

// All three panes (Read, Demo, Code) are always on the page, so nothing resets the demo. A wide screen shows them together;
// a narrow one shows the pane the bottom bar chose and hides the others, which carry `away` (styles.css decides, so resizing needs no script).
const Page = ({ scenario }) => {
  const { Demo } = scenario;
  return (
    <article>
      <section class={nav.tab === 'read' ? 'read' : 'read away'} aria-label="Read">
        <h1>{scenario.title}</h1>
        <p>{scenario.about}</p>
        {scenario.footgun && <p class="footgun"><strong>Watch out:</strong> {scenario.footgun}</p>}
        {scenario.tip && <p class="tip"><strong>Tip:</strong> {scenario.tip}</p>}
      </section>
      <div class="panes">
        <section class={nav.tab === 'demo' ? 'demo' : 'demo away'} aria-label="Demo"><div class="stage"><Demo /></div></section>
        <section class={nav.tab === 'code' ? 'source' : 'source away'} aria-label="Code"><Code files={scenario.files} /></section>
      </div>
    </article>
  );
};

const GITHUB = 'https://github.com/jpodwys/preact-journal/tree/master/client/packages/kyvo/examples/gallery';
const Octocat = () => (
  <svg viewBox="0 0 16 16" width="22" height="22" aria-hidden="true">
    <path fill="currentColor" d="M8 0c4.42 0 8 3.58 8 8a8.013 8.013 0 0 1-5.45 7.59c-.4.08-.55-.17-.55-.38 0-.27.01-1.13.01-2.2 0-.75-.25-1.23-.54-1.48 1.78-.2 3.65-.88 3.65-3.95 0-.88-.31-1.59-.82-2.15.08-.2.36-1.02-.08-2.12 0 0-.67-.22-2.2.82-.64-.18-1.32-.27-2-.27-.68 0-1.36.09-2 .27-1.53-1.03-2.2-.82-2.2-.82-.44 1.1-.16 1.92-.08 2.12-.51.56-.82 1.28-.82 2.15 0 3.06 1.86 3.75 3.64 3.95-.23.2-.44.55-.51 1.07-.46.21-1.61.55-2.33-.66-.15-.24-.6-.83-1.23-.82-.67.01-.27.38.01.53.34.19.73.9.82 1.13.16.45.68 1.31 2.69.94 0 .67.01 1.3.01 1.49 0 .21-.15.45-.55.38A7.995 7.995 0 0 1 0 8c0-4.42 3.58-8 8-8Z" />
  </svg>
);

// Previous and next scenario. In the sidebar (pinned at its foot, always in view) they are short buttons around the position;
// at the end of the Read pane, on a phone, they carry the scenario titles.
const Pager = ({ at, class: cls, compact }) => {
  const prev = scenarios[at - 1], next = scenarios[at + 1];
  if (compact) {
    return (
      <div class={cls}>
        {prev ? <a href={'#/' + prev.id} title={prev.title}><span class="arrow">←</span> Previous</a> : <span />}
        <span class="count">{at + 1} / {scenarios.length}</span>
        {next ? <a href={'#/' + next.id} title={next.title}>Next <span class="arrow">→</span></a> : <span />}
      </div>
    );
  }
  return (
    <div class={cls}>
      <span>{prev && <a href={'#/' + prev.id}><span class="arrow">←</span> {prev.title}</a>}</span>
      <span>{next && <a href={'#/' + next.id}>{next.title} <span class="arrow">→</span></a>}</span>
    </div>
  );
};

export const App = () => {
  const at = scenarios.findIndex(s => s.id === nav.id), scenario = scenarios[at];
  return (
    <div class={nav.menu ? 'layout nav-open' : 'layout'} data-tab={nav.tab}>
      <header>
        <button class="menu" aria-label="Menu" aria-expanded={String(nav.menu)} aria-controls="nav" onclick={() => { nav.menu = !nav.menu; }}><span /></button>
        <a class="brand" href="#/">kyvo</a>
        <span class="tag">gallery</span>
        <span class="here">{scenario.title}</span>
        <a class="docs" href="../">Docs</a>
        <a class="github" href={GITHUB} aria-label="The gallery on GitHub" title="The gallery on GitHub"><Octocat /></a>
      </header>
      <aside id="nav" class={nav.ready ? 'ready' : null}>
        <nav aria-label="Scenarios">
          {stages.map(stage => (
            <section key={stage}>
              <details open={!!nav.opened[stage]} ontoggle={e => { if (e.target.open !== !!nav.opened[stage]) nav.opened = { ...nav.opened, [stage]: e.target.open }; }}>
                <summary><h3>{stage}</h3></summary>
                <ul>
                  {scenarios.filter(s => s.stage === stage).map(s => (
                    <li key={s.id}>
                      <a href={'#/' + s.id} aria-current={s.id === nav.id ? 'page' : null}>{s.title}<small>{s.teaches}</small></a>
                    </li>
                  ))}
                </ul>
              </details>
            </section>
          ))}
        </nav>
        <Pager at={at} class="side-pager" compact />
      </aside>
      <div class="scrim" onclick={() => { nav.menu = false; }} />
      <div class="page">
        <main>
          <Page key={scenario.id} scenario={scenario} />
          <Pager at={at} class={nav.tab === 'read' ? 'pager' : 'pager away'} />
        </main>
        <div role="tablist" aria-label="Pane"><Tab name="read" label="Read" /><Tab name="demo" label="Demo" /><Tab name="code" label="Code" /></div>
      </div>
    </div>
  );
};
