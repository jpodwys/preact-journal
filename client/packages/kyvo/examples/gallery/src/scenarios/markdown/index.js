import { h } from 'kyvo/core';
import { parse } from './parse.js';

const SAMPLE = [
  '# Markdown',
  '',
  'Type above and read below, with *emphasis*, **strong** and `inline code`.',
  '',
  '- a [link](https://developer.mozilla.org)',
  '- HTML such as <b> shows as text',
  '',
  '1. First',
  '2. Second',
  '',
  '```',
  'const answer = 6 * 7;',
  '```'
].join('\n');

export default function Markdown(props, ctx) {
  const s = ctx.state({ text: SAMPLE });

  return (
    <div class="markdown">
      <textarea aria-label="Markdown" value={s.text} oninput={e => { s.text = e.target.value; }} />
      {/* parse returns elements, so they go in like any other children. */}
      <section class="rendered" aria-label="Preview">{parse(s.text)}</section>
    </div>
  );
}
