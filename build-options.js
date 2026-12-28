// How the production JavaScript is built. gulpfile.js and the production-shaped test builds (test/build.js,
// test/minify-like-production.js) both read it, so a flag or transform changed here is changed in the tests too.
var browserslist = require('browserslist');
var { leaveOut } = require('./client/packages/kyvo/record');

var esbuildOptions = {
  bundle: true,
  minifyWhitespace: true, // names are shortened by terser, which picks them better than esbuild
  minifySyntax: true,
  jsx: 'transform',
  jsxFactory: 'h',
  jsxFragment: 'Fragment',
  inject: [require('path').join(__dirname, 'client/js/jsx.js')], // every JSX file gets `h` without importing it
  loader: { '.js': 'jsx' },
  mangleProps: /^_/, // kyvo's internal fields (_dom, _kids, ...) become short names
  define: { __DEV__: 'false' }, // strips kyvo's dev-only checks from the production bundle
  plugins: [leaveOut(require('./kyvo-left-out.json'))], // the parts of kyvo no test needed: npm run record:kyvo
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

// Icon names and element keys that are shortened in the built JavaScript; the source keeps the readable ones. Only a string
// that is exactly one of these is replaced, quoted on its own or inside another string (`svg[icon="star-empty"]`), so
// words in text such as "Toggle favorite" are left alone. A name here must only ever mean that icon or key.
var SHORT_NAMES = {
  'star-empty': 'se', 'star-filled': 'sf', 'person-add': 'pa',
  'header-back': 'hb', 'header-clear': 'hc', 'header-search': 'hs', 'header-delete': 'hd', 'header-share': 'hh',
  'header-menu': 'hm', 'header-add': 'ha'
};

// A string that is exactly `name`: the same quote, escaped or not, on both sides.
function quoted (names) {
  return new RegExp('(\\\\?["\'`])(' + names.join('|') + ')\\1', 'g');
}

// `strict` is for the app bundle: it fails the build if a name is no longer used, or if a short name is already a string
// there (two things would then share it). Test bundles carry third-party code, where neither check means anything.
function shortenNames (js, strict) {
  var names = Object.keys(SHORT_NAMES);
  if (strict) {
    var used = new Set(Array.from(js.matchAll(quoted(names)), function (m) { return m[2]; }));
    var missing = names.filter(function (n) { return !used.has(n); });
    if (missing.length) throw new Error('shortenNames: not in the bundle: ' + missing.join(', '));
    var taken = Array.from(js.matchAll(quoted(Object.values(SHORT_NAMES))), function (m) { return m[2]; });
    if (taken.length) throw new Error('shortenNames: short name already used: ' + taken.join(', '));
  }
  return js.replace(quoted(names), function (all, quote, n) { return quote + SHORT_NAMES[n] + quote; });
}

module.exports = { esbuildOptions, terserOptions, classNamePattern, shortenClasses, shortenNames, SHORT_NAMES };
