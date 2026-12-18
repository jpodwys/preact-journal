import Dialog, { closeDialog } from '../dialog';
import Icon from '../icon';
import { app, loadAccounts } from '../../js/app-state';
import { route } from '../../js/navigation';
import { toggleDarkMode } from '../../js/actions/global-actions';
// import { toggleSort, exportEntries } from '../../js/actions/entry-actions';   // switched off, see below
import { switchAccount } from '../../js/actions/user-actions';

export default () => {
  const { dialogMode, dark, /* view, sort, */ userId, accounts } = app;
  if(dialogMode !== 'menu') return;
  const hasOtherAccount = loadAccounts().some(a => a.id != userId);

  return (
    <Dialog type="menu">
      <ul class={`menu ${dark ? '' : 'dark-fill'}`}>
        <li class="menu-username">{accounts.find(a => a.active)?.username}</li>
        <li onclick={toggleDarkMode}>
          <Icon icon="contrast"/>
          <span>{dark ? 'Light' : 'Dark'}</span>
        </li>
        {/* Sort order is switched off to save download size: the list is always newest first. To restore it, search for
          "sort order is switched off" and "toggleSort", and uncomment the code and specs (the CSS has rotate90/270). Both
          this and the export item need `view` (above) and `var notOnEntry = view !== '/entry' && view !== '/new';` back.
        {notOnEntry &&
          <li onclick={toggleSort}>
            <Icon icon="back" class={sort === 'desc' ? 'rotate90' : 'rotate270'}/>
            <span>{sort === 'desc' ? 'Oldest' : 'Latest'}</span>
          </li>
        }
        */}
        {/* Export is switched off to save download size (about 190 B). client/js/export-entries is kept.
          To restore it, uncomment this, its import above, the action in entry-actions, the `download` icon and the specs.
        {notOnEntry &&
          <li onclick={exportEntries}>
            <Icon icon="download"/>
            <span>Export</span>
          </li>
        }
        */}
        {hasOtherAccount
          ? <li onclick={() => { closeDialog(); switchAccount(loadAccounts().find(a => a.id != userId)?.id); }}>
              <Icon icon="people"/>
              <span>Switch</span>
            </li>
          : <li onclick={() => { closeDialog(); route('/switch'); }}>
              <Icon icon="person-add"/>
              <span>Add</span>
            </li>
        }
        <li onclick={() => { app.dialogMode = 'modal:logout'; }}>
          <Icon icon="logout"/>
          <span>Logout</span>
        </li>
      </ul>
    </Dialog>
  );
};
