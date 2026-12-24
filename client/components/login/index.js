import { login } from '../../js/actions/user-actions';
import { route } from '../../js/navigation';

const onLogin = e => {
  e.preventDefault();
  const form = e.currentTarget.elements;   // the form's own controls, by id
  login({ username: form.luser.value, password: form.lpass.value });
}

export default ({ cancelable }) => (
  <div class={cancelable ? 'fade-up' : ''}>
    <h1 class="center-text">Journalize</h1>
    <h4 class="center-text">Private journal entries</h4>
    <form onsubmit={onLogin} class="login-form">
      <fieldset>
        <legend>Login</legend>
        <input id="luser" placeholder="username" autocapitalize="off"/>
        <input id="lpass" type="password" placeholder="password"/>
        <input type="submit" value="Submit"/>
      </fieldset>
      {cancelable &&
        <button type="button" class="login-cancel mdl-button" onclick={() => route('/entries')}>
          Cancel
        </button>
      }
    </form>
  </div>
);
