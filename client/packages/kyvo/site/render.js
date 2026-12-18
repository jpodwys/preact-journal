// Renders kyvo's docs (Markdown under docs/) as HTML pages. Used by build.js (the site on GitHub Pages) and
// serve.js (a local preview that renders on request). The Markdown subset the docs use is parsed here; the only
// dependency is esbuild, and only for the live examples (a ```jsx live fence), which compile with it.
const fs = require('fs'), path = require('path');

const KYVO = path.resolve(__dirname, '..'), DOCS = path.join(KYVO, 'docs');
// Links that leave docs/ (source files, examples) go to the repository.
const REPO = 'https://github.com/jpodwys/preact-journal/', IN_REPO = 'client/packages/kyvo';

// Examples marked live, by id: demos() lists them and demoPage(id) is the page that runs one.
const LIVE = new Map();
const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const slug = h => h.trim().toLowerCase().replace(/<[^>]+>/g, '').replace(/[^\w\- ]/g, '').replace(/ /g, '-');

// Syntax highlighting by pattern, after the gallery's highlighter (examples/gallery/src/highlight.js), with CSS added.
const JS = [
  ['comment', /\{\/\*[\s\S]*?\*\/\}|\/\*[\s\S]*?\*\/|\/\/.*/],
  ['string', /'(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"|`(?:\\.|[^`\\])*`/],
  ['tag', /<\/?[A-Za-z][\w.-]*|<\/?>|\/?>(?=\s*$|\s*[\n)<{])/],
  ['attr', /(?<=\s)[A-Za-z][\w-]*(?==["{])/],
  ['keyword', /(?<![.\w])(?:import|from|export|default|function|const|let|var|return|if|else|new|async|await|try|catch|finally|for|of|in|while|typeof|throw|class|extends|type|interface|declare|module|namespace|global|this)(?![\w:])/],
  ['literal', /(?<![.\w])(?:true|false|null|undefined|NaN|Infinity|\d+(?:\.\d+)?)(?!\w)/],
  ['call', /[A-Za-z_$][\w$]*(?=\()/],
  ['op', /=>|===|!==|&&|\|\||\?\?=?|\|\|=|&&=|\.\.\./],
];
const CSSP = [
  ['comment', /\/\*[\s\S]*?\*\//],
  ['keyword', /@[\w-]+/],
  ['attr', /[\w-]+(?=\s*:)/],
  ['literal', /-?\d*\.?\d+(?:px|rem|em|s|ms|%|vh|vw|deg)?|#[0-9a-fA-F]{3,8}\b/],
  ['call', /[\w-]+(?=\()/],
  ['tag', /\[[^\]]+\]|[.#][\w-]+/],
];
const SH = [['comment', /#.*/], ['string', /'[^']*'|"[^"]*"/], ['call', /^\s*[\w./-]+/m]];
const LANGS = { js: JS, jsx: JS, ts: JS, tsx: JS, json: JS, javascript: JS, css: CSSP, sh: SH, bash: SH, '': null };
function highlight(source, lang) {
  const pats = lang in LANGS ? LANGS[lang] : JS;
  if (!pats) return esc(source);
  const all = new RegExp(pats.map(([, re]) => '(' + re.source + ')').join('|'), 'gm');
  let out = '', end = 0;
  for (const m of source.matchAll(all)) {
    if (!m[0]) { all.lastIndex++; continue; }
    out += esc(source.slice(end, m.index));
    const kind = pats[m.slice(1).findIndex(g => g !== undefined)][0];
    out += `<span class="t-${kind}">${esc(m[0])}</span>`;
    end = m.index + m[0].length;
  }
  return out + esc(source.slice(end));
}

function inline(s) {
  const codes = [];
  s = s.replace(/`([^`]+)`/g, (_, c) => { codes.push('<code>' + esc(c) + '</code>'); return '\u0000' + (codes.length - 1) + '\u0000'; });
  s = esc(s)
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, t, u) => `<a href="${u}">${t}</a>`)
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^\w*])\*([^*\s][^*]*)\*/g, '$1<em>$2</em>');
  // restore code spans (and let link text contain them)
  return s.replace(/\u0000(\d+)\u0000/g, (_, i) => codes[i]);
}

function block(lines) {
  const out = [], seen = {};
  let i = 0;
  const para = [];
  const flush = () => { if (para.length) out.push('<p>' + inline(para.join(' ')) + '</p>'); para.length = 0; };
  while (i < lines.length) {
    const l = lines[i];
    if (/^\s*$/.test(l)) { flush(); i++; continue; }
    let m;
    if ((m = l.match(/^(\s*)```(\w*)(?: live(?:=(\d+))?)?/))) {
      flush();
      const ind = m[1].length, code = [];
      i++;
      while (i < lines.length && !/^\s*```\s*$/.test(lines[i])) code.push(lines[i++].slice(ind));
      i++;
      out.push(`<pre data-lang="${m[2]}"><code>${highlight(code.join('\n'), m[2])}</code></pre>`);
      // "```jsx live" also runs the example, in an iframe so that each one has its own kyvo root.
      if (/ live/.test(l)) {
        const id = require('crypto').createHash('sha1').update(code.join('\n')).digest('hex').slice(0, 8);
        LIVE.set(id, code.join('\n'));
        out.push(`<div class="live"><iframe src="@BASE@demo/${id}.html" title="Result of the example above" loading="lazy" height="${m[3] || 90}"></iframe></div>`);
      }
      continue;
    }
    if ((m = l.match(/^(#{1,6}) (.+)$/))) {
      flush();
      let id = slug(m[2]);
      if (seen[id] != null) id += '-' + ++seen[id]; else seen[id] = 0;
      out.push(`<h${m[1].length} id="${id}"><a class="anchor" href="#${id}">#</a>${inline(m[2])}</h${m[1].length}>`);
      i++; continue;
    }
    if (/^\|/.test(l)) {
      flush();
      const rows = [];
      while (i < lines.length && /^\|/.test(lines[i])) rows.push(lines[i++]);
      const cells = r => r.replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map(c => c.trim());
      const head = cells(rows[0]), aligns = cells(rows[1]).map(c => /:$/.test(c) ? 'right' : 'left');
      out.push('<table><thead><tr>' + head.map((c, j) => `<th style="text-align:${aligns[j]}">${inline(c)}</th>`).join('') + '</tr></thead><tbody>' +
        rows.slice(2).map(r => '<tr>' + cells(r).map((c, j) => `<td style="text-align:${aligns[j]}">${inline(c)}</td>`).join('') + '</tr>').join('') + '</tbody></table>');
      continue;
    }
    if (/^>/.test(l)) {
      flush();
      const q = [];
      while (i < lines.length && /^>/.test(lines[i])) q.push(lines[i++].replace(/^> ?/, ''));
      out.push('<blockquote>' + block(q) + '</blockquote>');
      continue;
    }
    if ((m = l.match(/^(-|\d+\.) /))) {
      flush();
      const ordered = m[1] !== '-', items = [];
      while (i < lines.length) {
        const mm = lines[i].match(/^(-|\d+\.) (.*)$/);
        if (!mm) break;
        const w = mm[1].length + 1, item = [mm[2]];
        i++;
        while (i < lines.length && (/^\s*$/.test(lines[i]) || /^\s{2,}\S/.test(lines[i]))) {
          if (/^\s*$/.test(lines[i]) && !(lines[i + 1] && /^\s{2,}\S/.test(lines[i + 1]))) break;
          item.push(lines[i].slice(Math.min(w, lines[i].search(/\S|$/)))); i++;
        }
        while (i < lines.length && /^\s*$/.test(lines[i]) && lines[i + 1] && /^(-|\d+\.) /.test(lines[i + 1]) === true && (ordered === /^\d/.test(lines[i + 1]))) i++;
        items.push(item);
      }
      const tag = ordered ? 'ol' : 'ul';
      out.push(`<${tag}>` + items.map(it => {
        const html = block(it);
        return '<li>' + (it.some(x => /^\s*$/.test(x) || /^\s*```/.test(x)) ? html : html.replace(/^<p>([\s\S]*?)<\/p>/, '$1')) + '</li>';
      }).join('') + `</${tag}>`);
      continue;
    }
    para.push(l.trim());
    i++;
  }
  flush();
  return out.join('\n');
}


const GITHUB = '<svg viewBox="0 0 16 16" width="22" height="22" aria-hidden="true"><path fill="currentColor" d="M8 0c4.42 0 8 3.58 8 8a8.013 8.013 0 0 1-5.45 7.59c-.4.08-.55-.17-.55-.38 0-.27.01-1.13.01-2.2 0-.75-.25-1.23-.54-1.48 1.78-.2 3.65-.88 3.65-3.95 0-.88-.31-1.59-.82-2.15.08-.2.36-1.02-.08-2.12 0 0-.67-.22-2.2.82-.64-.18-1.32-.27-2-.27-.68 0-1.36.09-2 .27-1.53-1.03-2.2-.82-2.2-.82-.44 1.1-.16 1.92-.08 2.12-.51.56-.82 1.28-.82 2.15 0 3.06 1.86 3.75 3.64 3.95-.23.2-.44.55-.51 1.07-.46.21-1.61.55-2.33-.66-.15-.24-.6-.83-1.23-.82-.67.01-.27.38.01.53.34.19.73.9.82 1.13.16.45.68 1.31 2.69.94 0 .67.01 1.3.01 1.49 0 .21-.15.45-.55.38A7.995 7.995 0 0 1 0 8c0-4.42 3.58-8 8-8Z"/></svg>';

// site.css and site.js are linked with a hash of their content, so a browser holding an older copy (GitHub Pages lets
// it keep one for 10 minutes) fetches the new one as soon as a page names it.
const version = f => require('crypto').createHash('sha1').update(fs.readFileSync(path.join(__dirname, f))).digest('hex').slice(0, 8);

// docs/a/b.md is served as a/b.html, and a README.md as its folder's index.html.
const urlOf = rel => rel.replace(/(^|\/)README\.md$/, '$1index.html').replace(/\.md$/, '.html');

// A link written in a page (relative to that page's file) becomes one that works on the site.
function link(href, fromRel) {
  if (/^([a-z]+:|#|\/)/.test(href)) return href;
  const [target, hash = ''] = href.split('#'), h = hash && '#' + hash;
  const abs = path.resolve(path.dirname(path.join(DOCS, fromRel)), target), rel = path.relative(DOCS, abs).split(path.sep).join('/');
  if (!rel.startsWith('..') && rel.endsWith('.md')) return path.posix.relative(path.posix.dirname(urlOf(fromRel)), urlOf(rel)) + h;
  const repoPath = path.posix.normalize(IN_REPO + '/' + path.relative(KYVO, abs).split(path.sep).join('/'));
  const dir = fs.existsSync(abs) && fs.statSync(abs).isDirectory();
  return REPO + (dir ? 'tree' : 'blob') + '/master/' + repoPath + h;
}

// The sidebar: docs/nav.md. "**Group**" lines start a group; "- [Title](path)" lines are pages.
function navigation() {
  const groups = [];
  for (const line of fs.readFileSync(path.join(DOCS, 'nav.md'), 'utf8').split('\n')) {
    let m;
    if ((m = line.match(/^\*\*(.+)\*\*\s*$/))) groups.push({ title: m[1], pages: [] });
    else if ((m = line.match(/^- \[(.+?)\]\(([^)]+)\)/)) && groups.length) groups[groups.length - 1].pages.push({ title: m[1], rel: m[2] });
  }
  return groups;
}

// Every page under docs/, as paths relative to it.
function pages(dir = DOCS) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(d => d.isDirectory() ? pages(path.join(dir, d.name))
    : d.name.endsWith('.md') && d.name !== 'nav.md' ? [path.relative(DOCS, path.join(dir, d.name)).split(path.sep).join('/')] : []);
}

// One page. `base` is the URL the site is served from ('/kyvo/'); `note` is an optional line above the content.
function page(rel, { base = '/kyvo/', note = '' } = {}) {
  const src = fs.readFileSync(path.join(DOCS, rel), 'utf8');
  const body = block(src.split('\n')).replace(/@BASE@/g, base).replace(/<a href="([^"]+)"/g, (_, u) => `<a href="${link(u.replace(/&amp;/g, '&'), rel)}"`);
  // A paragraph of nothing but links separated by " · " is a row of buttons; the first is the main one.
  const buttons = body.replace(/<p>((?:<a href="[^"]+">[^<]+<\/a>(?: · )?){2,})<\/p>/g, (_, links) => '<p class="actions">' + links.replace(/ · /g, '') + '</p>');
  const title = (src.match(/^# (.+)$/m) || [, 'kyvo'])[1].replace(/`/g, '');
  const groups = navigation(), flat = groups.flatMap(g => g.pages), at = flat.findIndex(p => p.rel === rel);
  const href = p => base + urlOf(p.rel).replace(/(^|\/)index\.html$/, '$1');
  // Each group is a <details>, open when it holds the current page; site.js keeps groups the reader opened open.
  const side = groups.map(g => `<section><details data-g="${esc(g.title)}"${g.pages.some(p => p.rel === rel) ? ' open' : ''}><summary><h4>${inline(g.title)}</h4></summary><ul>` +
    g.pages.map(p => `<li><a href="${href(p)}"${p.rel === rel ? ' class="here" aria-current="page"' : ''}>${inline(p.title)}</a></li>`).join('') + '</ul></details></section>').join('');
  const prev = at > 0 && flat[at - 1], next = at >= 0 && flat[at + 1];
  const pager = `<nav class="page-nav"><div class="inner"><span>${prev ? `<span class="arrow">←</span> <a href="${href(prev)}">${inline(prev.title)}</a>` : ''}</span><span>${next ? `<a href="${href(next)}">${inline(next.title)}</a> <span class="arrow">→</span>` : ''}</span></div></nav>`;
  // The same two pages, at the foot of the phone menu, and as <link rel> for site.js's arrow keys.
  const sidePager = (prev || next) ? `<div class="side-pager">${prev ? `<a href="${href(prev)}"><span class="arrow">←</span> ${inline(prev.title)}</a>` : ''}${next ? `<a href="${href(next)}">${inline(next.title)} <span class="arrow">→</span></a>` : ''}</div>` : '';
  const rels = (prev ? `<link rel="prev" href="${href(prev)}">` : '') + (next ? `<link rel="next" href="${href(next)}">` : '');
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title === 'kyvo' ? 'kyvo · All of the UI, none of the ceremony' : esc(title) + ' · kyvo'}</title>
<link rel="stylesheet" href="${base}site.css?v=${version('site.css')}"><script src="${base}site.js?v=${version('site.js')}" defer></script>${rels}
<header><button class="menu" aria-label="Menu" aria-expanded="false" aria-controls="nav"><span></span></button><a class="brand" href="${base}">kyvo</a><span class="tag">all of the UI, none of the ceremony</span><a class="gallery" href="${base}gallery/">Gallery</a><a class="github" href="${REPO}tree/master/${IN_REPO}" aria-label="kyvo on GitHub" title="kyvo on GitHub">${GITHUB}</a></header>
<aside id="nav">${side}${sidePager}</aside><div class="scrim"></div>
<div class="page"><main>${note ? `<div class="banner">${esc(note)}</div>` : ''}${buttons}</main>${pager}</div></html>`;
}

// The page an example runs in: its JSX compiled in place, importing the same core.js the site serves beside it.
function demoPage(id) {
  if (!LIVE.has(id)) pages().forEach(rel => page(rel));
  if (!LIVE.has(id)) return null;
  const { transformSync } = require('esbuild');
  const code = "import { h } from '../core.js';\n" + LIVE.get(id).replace("'./kyvo/core.js'", "'../core.js'");
  const js = transformSync(code, { loader: 'jsx', jsxFactory: 'h' }).code.replace(/<\/script/g, '<\\/script');
  return `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<style>:root { color-scheme: dark } body { margin: 0; padding: 1.1rem 1.3rem; background: #1b1e28; color: #d6dbe5; font: 15px/1.5 system-ui, sans-serif }
button { font: inherit; font-weight: 600; padding: .5rem 1rem; border: 1px solid #343a4d; border-radius: 8px; background: #232838; color: inherit; cursor: pointer }
button:hover { border-color: #7aa2f7 } span { margin-left: .6rem }</style>
<script type="module">${js}</script>`;
}
const demos = () => { pages().forEach(rel => page(rel)); return [...LIVE.keys()]; };

module.exports = { DOCS, pages, page, urlOf, demoPage, demos };
