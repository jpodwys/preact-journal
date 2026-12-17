// The name shortening step of the build (build-options.js).  node --test test/build/*.spec.js
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { shortenNames, SHORT_NAMES } = require('../../build-options');

// Every name once, as the strict check requires.
const all = Object.keys(SHORT_NAMES).map(n => JSON.stringify(n)).join(',');
const rest = js => shortenNames(`[${all}];${js}`, true).split(';').slice(1).join(';');

test('replaces a string that is exactly a name, in any quotes', () => {
  assert.equal(rest(`x={"star-empty":1};y='person-add';z=\`header-add\``), `x={"se":1};y='pa';z=\`ha\``);
});

test('replaces a name quoted inside another string', () => {
  assert.equal(rest(`q("svg[icon=\\"star-filled\\"]")`), `q("svg[icon=\\"sf\\"]")`);
});

test('leaves a name that is only part of a string', () => {
  const js = `a="Toggle favorite";b="favorites";c="favorited";d="header-added";e=star-empty`;
  assert.equal(rest(js), js);
});

test('strict: fails when a name is no longer used', () => {
  assert.throws(() => shortenNames('a="star-empty"', true), /not in the bundle: .*star-filled/);
});

test('strict: fails when a short name is already a string in the bundle', () => {
  assert.throws(() => shortenNames(`[${all}];a="se"`, true), /already used: se/);
});

test('short names are distinct', () => {
  const short = Object.values(SHORT_NAMES);
  assert.equal(new Set(short).size, short.length);
});
