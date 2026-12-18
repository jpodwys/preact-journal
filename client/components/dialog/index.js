import { app } from '../../js/app-state';

export const closeDialog = () => { app.dialogMode = ''; };

// The box and the backdrop. A tap outside closes it.
export default ({ type, children }) => (
  <div>
    <div class={`modal-dialog modal-${type} grow`}>{children}</div>
    <div class={`modal-overlay modal-${type} fade-in`} onclick={closeDialog}></div>
  </div>
);
