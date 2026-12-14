// How the production JavaScript is built. gulpfile.js and the production-shaped test builds (test/esbuild-options.js,
// test/minify-like-production.js) both read it, so a flag or transform changed here is changed in the tests too.
var browserslist = require('browserslist');

var esbuildOptions = {
  bundle: true,
  minifyWhitespace: true, // names are shortened by terser, which picks them better than esbuild
  minifySyntax: true,
  jsx: 'transform',
  jsxFactory: 'h',
  jsxFragment: 'Fragment',
  loader: { '.js': 'jsx' },
  mangleProps: /^_/, // kyvo's internal fields (_dom, _kids, ...) become short names
  define: { __DEV__: 'false' }, // strips kyvo's dev-only checks from the production bundle
  target: browserslist('last 2 versions, not dead, not ie > 0')
    .filter(b => ['chrome', 'firefox', 'safari', 'edge', 'opera'].some(name => b.startsWith(name)))
    .map(b => b.replace(' ', ''))
};

// Terser numbers its short names by how often each character appears, which gave brotli slightly less to match than plain
// alphabetical order does (about 7 B of the served page). Same names, same behaviour, only which one is shortest.
var ALPHABETICAL = (function () {
  var chars = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ$_0123456789'.split('');
  return {
    get: function (n) {
      var name = '', base = 54;
      n++;
      do { n--; name += chars[n % base]; n = Math.floor(n / base); base = 64; } while (n > 0);
      return name;
    }
  };
})();

// `unsafe` and `unsafe_arrows` trade correctness guarantees for ~25 B brotli. If the minified
// bundle misbehaves while dev/unit tests pass, remove them first. See README "Build notes".
// A function, because terser writes into the options it is given.
function terserOptions () {
  return { ecma: 2020, toplevel: true, mangle: { nth_identifier: ALPHABETICAL }, compress: { passes: 3, unsafe: true, unsafe_arrows: true } };
}

// Replaces each class name in `map` ({ long: short }) wherever it stands as a whole word.
function classNamePattern (names) {
  return new RegExp('(?<![\\w-])(' + names.slice().sort(function (a, b) { return b.length - a.length; }).join('|') + ')(?![\\w-])', 'g');
}

function shortenClasses (js, map) {
  return js.replace(classNamePattern(Object.keys(map)), function (n) { return map[n]; });
}

module.exports = { esbuildOptions, terserOptions, classNamePattern, shortenClasses };
