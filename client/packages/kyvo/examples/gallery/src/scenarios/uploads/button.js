import { h } from 'kyvo/core';
import { classes } from 'kyvo/helpers';
import { button, primaryButton, dangerButton } from './uploads.module.css';

// A variant is a prop, and `class` lets the parent add its own. Everything else goes to the element.
export const Button = ({ primary, danger, class: extra, children, key, ...rest }) => (
  <button type="button" class={classes(button, primary && primaryButton, danger && dangerButton, extra)} {...rest}>
    {children}
  </button>
);
