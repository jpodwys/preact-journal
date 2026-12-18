# Gallery: kyvo by example

Thirty-two scenarios in eight stages, from a first component to two small apps, each with an explanation, where useful a warning or a tip, the running demo and the code
that runs it.

The look follows the docs site (dark, the same palette), copied into `styles.css` rather than linked. Wide screens (1200px and up) show the demo and the
code side by side under the notes. Below 1200px the page is exactly the viewport tall and does not scroll: a bar at the foot chooses one pane (Read, Demo or Code),
which fills the screen and is the only thing that scrolls. Below 720px the sidebar is a slide-out menu, as on the docs site. Stages are collapsible groups, and
previous and next links (and the ← and → keys) page through the scenarios.

    node build.js app && open index.html     # PROD=1 for a minified build
    npm run test:gallery                     # from the repo root

Most scenarios are one file in `src/scenarios/`; `widget/`, `markdown/`, `uploads/`, `mail/` and `kanban/` are folders, and their Code tab has a file picker.
`src/scenarios.js` imports each file twice, as a module and as text (`?source`), so the Code tab cannot drift from the
demo. To add one: write the file, add its entry there (with its stage), add a spec.

Real code splitting is shown in `../splitting/` (the gallery builds one bundle) and large lists in `../dashboard/`.
