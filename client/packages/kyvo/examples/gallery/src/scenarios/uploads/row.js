import { h } from 'kyvo/core';
import { Button } from './button.js';
import { classes } from 'kyvo/helpers';
import { row, selected, name, status, bar, actions, reveal } from './uploads.module.css';

const LABELS = { queued: 'Waiting', uploading: 'Uploading', done: 'Done', failed: 'Failed' };

// Classes say yes or no (selected). A data attribute says which one of several (the status).
export const Row = ({ file, onSelect, onRetry, onRemove }) => (
  <li class={classes(row, file.selected && selected)} data-status={file.status}>
    <input type="checkbox" aria-label={'Select ' + file.name} checked={file.selected}
      onchange={e => onSelect(e.currentTarget.checked)} />
    <span class={name}>{file.name}</span>
    <span class={status}>{LABELS[file.status]}</span>
    <span class={actions}>
      {file.status === 'failed' && <Button onclick={onRetry}>Retry</Button>}
      <Button danger class={reveal} aria-label={'Remove ' + file.name} onclick={onRemove}>✕</Button>
    </span>
    {/* A value that changes continuously goes in a custom property, and the stylesheet decides what it means. */}
    <span class={bar} style={{ '--progress': file.progress + '%' }} role="progressbar" aria-label={file.name}
      aria-valuenow={file.progress} />
  </li>
);
