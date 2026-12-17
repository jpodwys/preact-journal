import { h } from 'kyvo/core';

// A small highlighter for the gallery's own scenarios: JavaScript and JSX, by pattern rather than by parsing. It only
// has to be right for the files in scenarios/ (avoid apostrophes in on-screen text there). The pieces always add up to exactly the source text.
const PATTERNS = [
  ['comment', /\{\/\*[\s\S]*?\*\/\}|\/\*[\s\S]*?\*\/|\/\/.*/],
  ['string', /'(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"|`(?:\\.|[^`\\])*`/],
  // A slash starts a pattern only where a value can begin; elsewhere it divides or closes a tag.
  ['string', /(?<=(?:[=(,:[?&|!]|=>|return)\s*)\/(?![/*\s>])(?:\\.|\[(?:\\.|[^\]\\\n])*\]|[^/\\\n[])+\/[a-z]*/],
  ['tag', /<\/?[A-Za-z][\w.-]*|<\/?>|\/>/],
  ['attr', /(?<=\s)[A-Za-z][\w-]*(?==["{])/],
  ['keyword', /(?<![.\w])(?:import|from|export|default|function|const|let|return|if|else|new|async|await|try|catch)(?![\w:])/],
  ['literal', /(?<![.\w])(?:true|false|null|undefined|\d+(?:\.\d+)?)(?!\w)/],
  ['call', /[A-Za-z_$][\w$]*(?=\()/]
];
const CSS = [
  ['comment', /\/\*[\s\S]*?\*\//],
  ['string', /"(?:\\.|[^"\\\n])*"/],
  ['keyword', /@[\w-]+/],
  ['attr', /(?<=[{;]\s*)-{0,2}[a-z][\w-]*(?=:\s)/],
  ['call', /\.[A-Za-z][\w-]*/],
  ['literal', /(?<![\w-])(?:#[\da-f]{3,8}|\d*\.?\d+(?:px|em|s|%)?)(?![\w-])/]
];
const grammar = patterns => [patterns, new RegExp(patterns.map(([, re]) => '(' + re.source + ')').join('|'), 'g')];
const JS_GRAMMAR = grammar(PATTERNS), CSS_GRAMMAR = grammar(CSS);

function tokenize(source, [patterns, all]) {
  const out = [];
  let end = 0;
  for (const m of source.matchAll(all)) {
    if (m.index > end) out.push(source.slice(end, m.index));
    const kind = patterns[m.slice(1).findIndex(group => group !== undefined)][0];
    out.push(<span class={'tok-' + kind}>{m[0]}</span>);
    end = m.index + m[0].length;
  }
  out.push(source.slice(end));
  return out;
}

// Every store write re-renders the page, so each file is tokenized once.
const cache = new Map();
export const highlight = (source, name = '') => cache.get(source) ||
  cache.set(source, tokenize(source, name.endsWith('.css') ? CSS_GRAMMAR : JS_GRAMMAR)).get(source);
