
import Router from '../router';
import Header from '../header';
import Menu from '../menu';
import Confirm from '../confirm';
import useShortcuts from '../../js/shortcuts';

export default (props, ctx) => {
  useShortcuts(ctx);
  return (
    <div>
      <Header />
      <main>
        <Router />
      </main>
      <Menu />
      <Confirm />
    </div>
  );
};
