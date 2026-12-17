import { h } from 'kyvo/core';

// A small part of Markdown, turned into elements rather than an HTML string: typed text can only ever become text.

// `code`, [text](url), **strong** and *emphasis*. Each part stops at its own closing mark, so half-typed
// input does not send the pattern searching back and forth.
const INLINE = /`([^`]+)`|\[([^[\]]*)\]\(((?:[^()\s]|\([^()\s]*\))*)\)|\*\*(?!\s)([^*]+)(?<!\s)\*\*|\*(?!\s)([^*]+)(?<!\s)\*/g;

// Allow what is known to be safe. Anything else (javascript:, data: and so on) stays as typed.
const safe = url => /^(https?:|mailto:)/i.test(url);

function inline(text) {
  const out = [];
  let end = 0;
  for (const m of text.matchAll(INLINE)) {
    const [all, code, label, url, strong, em] = m;
    out.push(text.slice(end, m.index));
    if (code) out.push(<code>{code}</code>);
    else if (strong) out.push(<strong>{inline(strong)}</strong>);
    else if (em) out.push(<em>{inline(em)}</em>);
    else if (safe(url)) out.push(<a href={url} target="_blank" rel="noopener noreferrer">{inline(label)}</a>);
    else out.push(all);
    end = m.index + all.length;
  }
  out.push(text.slice(end));
  return out;
}

const FENCE = /^```/;
const HEADING = /^(#{1,6})\s+(.*)/;
const BULLET = /^\s*[-*+]\s+(.*)/;
const NUMBER = /^\s*(\d{1,9})[.)]\s+(.*)/;
const plain = line => line.trim() && ![FENCE, HEADING, BULLET, NUMBER].some(start => start.test(line));

export function parse(source) {
  const lines = source.split('\n');
  const blocks = [];
  let i = 0;
  // Every turn takes at least one line, so the loop ends whatever has been typed.
  while (i < lines.length) {
    const line = lines[i++];
    const heading = HEADING.exec(line);
    const list = BULLET.test(line) ? BULLET : NUMBER.test(line) ? NUMBER : null;

    if (FENCE.test(line)) {
      const code = [];
      while (i < lines.length && !FENCE.test(lines[i])) code.push(lines[i++]);
      i++;                                   // the closing fence, if it has been typed yet
      blocks.push(<pre><code>{code.join('\n')}</code></pre>);
    } else if (heading) {
      const Level = 'h' + heading[1].length;
      blocks.push(<Level>{inline(heading[2])}</Level>);
    } else if (list) {
      const items = [list.exec(line)];
      while (i < lines.length && list.test(lines[i])) items.push(list.exec(lines[i++]));
      const rows = items.map(item => <li>{inline(item[item.length - 1])}</li>);
      blocks.push(list === BULLET ? <ul>{rows}</ul> : <ol start={items[0][1]}>{rows}</ol>);
    } else if (plain(line)) {
      const text = [line];
      while (i < lines.length && plain(lines[i])) text.push(lines[i++]);
      blocks.push(<p>{inline(text.join('\n'))}</p>);
    }
  }
  return blocks;
}
