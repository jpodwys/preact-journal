import Dialog, { closeDialog } from '../dialog';
import { app, selected } from '../../js/app-state';
import { deleteEntry } from '../../js/actions/entry-actions';
import { logout } from '../../js/actions/user-actions';

export default () => {
  const { dialogMode } = app;
  if(!dialogMode.startsWith('modal:')) return;
  const isDel = dialogMode === 'modal:delete', [entry] = selected();
  if(isDel && !entry) return;

  return (
    <Dialog type="modal">
      <div class="modal-message">{isDel ? 'Delete this entry?' : 'Logout?'}</div>
      <div>
        <button class="mdl-button" onclick={closeDialog}>Cancel</button>
        <button class="mdl-button" onclick={isDel ? () => deleteEntry(entry.id) : logout}>{isDel ? 'Delete' : 'Logout'}</button>
      </div>
    </Dialog>
  );
};
