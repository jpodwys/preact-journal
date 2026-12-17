import { h } from 'kyvo/core';
import { classes, Exit } from 'kyvo/helpers';
import { Button } from './button.js';
import { Row } from './row.js';
// Each class is imported by name, so a misspelt one stops the build.
import { queue, compact, toolbar, spacer, toggle, list, empty } from './uploads.module.css';

const NAMES = ['holiday.jpg', 'report.pdf', 'broken-video.mov', 'notes.txt', 'mix.mp3'];
const make = id => ({ id, name: NAMES[(id - 1) % NAMES.length], progress: 0, status: 'queued', selected: false });

// One step of the pretend upload: two files at a time, and a "broken" file fails once.
function step(files) {
  let free = 2;
  return files.map(f => {
    if (f.status === 'done' || f.status === 'failed' || !free) return f;
    free--;
    const progress = Math.min(100, f.progress + 5);
    const fails = f.name.startsWith('broken') && !f.retried && progress >= 60;
    return { ...f, progress, status: fails ? 'failed' : progress === 100 ? 'done' : 'uploading' };
  });
}

export default function Uploads(props, ctx) {
  const s = ctx.state({ files: [make(1), make(2), make(3)], next: 4, compact: false });
  const patch = (id, fields) => { s.files = s.files.map(f => (f.id === id ? { ...f, ...fields } : f)); };
  const busy = s.files.some(f => f.status === 'queued' || f.status === 'uploading');
  const selected = s.files.filter(f => f.selected).length;

  ctx.effect(() => {
    if (!busy) return;
    const timer = setInterval(() => { s.files = step(s.files); }, 200);
    return () => clearInterval(timer);
  }, [busy]);

  return (
    <div class={classes(queue, s.compact && compact)}>
      <div class={toolbar}>
        <Button primary onclick={() => { s.files = [...s.files, make(s.next++)]; }}>Add file</Button>
        <Button disabled={!selected} onclick={() => { s.files = s.files.filter(f => !f.selected); }}>
          Remove selected
        </Button>
        <span class={spacer} />
        <Button class={toggle} aria-pressed={String(s.compact)} onclick={() => { s.compact = !s.compact; }}>Compact</Button>
      </div>
      <Exit tag="ul" class={list}>
        {s.files.map(file => (
          <Row key={file.id} file={file}
            onSelect={on => patch(file.id, { selected: on })}
            onRetry={() => patch(file.id, { status: 'queued', progress: 0, retried: true })}
            onRemove={() => { s.files = s.files.filter(f => f.id !== file.id); }} />
        ))}
      </Exit>
      {!s.files.length && <p class={empty}>Nothing to upload.</p>}
    </div>
  );
}
