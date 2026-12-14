// The steps gulpfile.js runs on the bundle after esbuild, applied to a test bundle: terser with the shipped flags, then the
// class name, icon name and key shortening. The class map comes from a real build (made in .test-artifact/, never dist/), so selectors in the
// specs are shortened exactly as the names in the app are.
const fs = require('fs');
const path = require('path');
const { minify } = require('terser');
const { terserOptions, shortenClasses, shortenNames } = require('../build-options');
const artifact = require('./artifact/build-artifact');

module.exports = async function minifyLikeProduction (file) {
  artifact.build();
  const map = JSON.parse(fs.readFileSync(path.join(artifact.DIST, 'class-map.json'), 'utf8'));
  const { code } = await minify(fs.readFileSync(file, 'utf8'), terserOptions());
  fs.writeFileSync(file, shortenNames(shortenClasses(code, map)));
};
