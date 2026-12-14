// Bundles every client/**/*.spec.js the way the shipped bundle is built (test/esbuild-options.js, then
// test/minify-like-production.js), so the same specs run against production-shaped code.
const path = require('path');
const fs = require('fs');
const { root, baseOptions, esbuild } = require('./esbuild-options');
const minifyLikeProduction = require('./minify-like-production');

const outDir = path.join(__dirname, '.prod');

function walk (dir) {
  return fs.readdirSync(dir, { withFileTypes: true })
    .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
    .flatMap(e => {
      const p = path.join(dir, e.name);
      if(e.isDirectory()) return e.name === 'packages' ? [] : walk(p);   // kyvo has its own runner
      return /\.spec\.js$/.test(e.name) ? [p] : [];
    });
}

const specs = walk(path.join(root, 'client'));
fs.mkdirSync(outDir, { recursive: true });
// Entry lives inside the app dir so relative resolution and node_modules lookup
// behave as they do for the real sources.
const entry = path.join(outDir, 'entry.js');
fs.writeFileSync(entry, specs.map(f => `import ${JSON.stringify(f)};`).join('\n') + '\n');

esbuild.build({
  ...baseOptions(outDir),
  entryPoints: [entry],
  outfile: path.join(outDir, 'bundle.js')
}).then(async r => {
  fs.writeFileSync(path.join(outDir, 'meta.json'), JSON.stringify(r.metafile));
  await minifyLikeProduction(path.join(outDir, 'bundle.js'));
  const size = fs.statSync(path.join(outDir, 'bundle.js')).size;
  console.log(`built ${specs.length} specs -> test/.prod/bundle.js (${size} bytes)`);
}).catch(e => { console.error(e); process.exit(1); });
