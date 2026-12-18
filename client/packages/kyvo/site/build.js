// Writes the docs site: every page under docs/ as HTML, plus site.css, site.js and the live examples (needs esbuild).
// usage: node build.js <out folder> [base URL, default /kyvo/]   (.github/workflows/kyvo-docs.yml builds with /preact-journal/)
const fs = require('fs'), path = require('path');
const { pages, page, urlOf, demos, demoPage } = require('./render.js');

function build(out, base = '/kyvo/') {
  for (const rel of pages()) {
    const file = path.join(out, urlOf(rel));
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, page(rel, { base }));
  }
  // The live examples run against a copy of core.js.
  fs.mkdirSync(path.join(out, 'demo'), { recursive: true });
  for (const id of demos()) fs.writeFileSync(path.join(out, 'demo', id + '.html'), demoPage(id));
  fs.copyFileSync(path.join(__dirname, '../core.js'), path.join(out, 'core.js'));
  for (const f of ['site.css', 'site.js']) fs.copyFileSync(path.join(__dirname, f), path.join(out, f));
}

module.exports = build;
if (require.main === module) build(path.resolve(process.argv[2] || 'dist'), process.argv[3]);
