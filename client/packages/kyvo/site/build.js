// Writes the docs site: every page under docs/ as HTML, plus site.css and site.js.
// usage: node build.js <out folder> [base URL, default /kyvo/]   (.github/workflows/kyvo-docs.yml builds with /preact-journal/)
const fs = require('fs'), path = require('path');
const { pages, page, urlOf } = require('./render.js');

function build(out, base = '/kyvo/') {
  for (const rel of pages()) {
    const file = path.join(out, urlOf(rel));
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, page(rel, { base }));
  }
  for (const f of ['site.css', 'site.js']) fs.copyFileSync(path.join(__dirname, f), path.join(out, f));
}

module.exports = build;
if (require.main === module) build(path.resolve(process.argv[2] || 'dist'), process.argv[3]);
