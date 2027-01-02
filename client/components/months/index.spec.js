import { h } from '../../packages/kyvo/core';
import { mount, within, fireEvent, waitFor } from '../../../test/mount';
import { preserveLocation } from '../../js/actions/spec-helpers';
import { app } from '../../js/app-state';
import Months from './index';

describe('months', () => {
  let env;
  preserveLocation();
  beforeEach(() => localStorage.clear());
  afterEach(() => { if(env) env.cleanup(); env = null; });

  const mountMonths = dates => {
    env = mount(h(Months, null), { state: { view: '/months', entries: dates.map((date, id) => ({ id, date, text: 'x' })) } });
  };
  const years = () => [...env.host.querySelectorAll('section')].map(s => s.firstElementChild.textContent);
  // The blocks of a year, as 'Jan 2'.
  const section = year => env.getByText(year).closest('section');
  const blocks = year => [...section(year).querySelectorAll('button')].map(b => [...b.children].map(c => c.textContent).join(' '));

  it('shows the years that have entries, newest first, with a count in each month', () => {
    mountMonths(['2019-01-31', '2021-06-02', '2021-06-30', '2021-12-01']);
    expect(years()).to.deep.equal(['2021', '2019']);
    expect(blocks('2021')).to.deep.equal(
      ['Jan –', 'Feb –', 'Mar –', 'Apr –', 'May –', 'Jun 2', 'Jul –', 'Aug –', 'Sep –', 'Oct –', 'Nov –', 'Dec 1']);
  });

  it('only lets a month with entries be pressed', () => {
    mountMonths(['2021-06-02']);
    const enabled = [...section('2021').querySelectorAll('button')].filter(b => !b.disabled);
    expect(enabled.length).to.equal(1);
    expect(within(enabled[0]).getByText('Jun')).to.exist;
  });

  it('is stronger the more entries a month has', () => {
    mountMonths(['2021-01-01', '2021-02-01', '2021-02-02', ...Array(20).fill('2021-03-01'), ...Array(31).fill('2021-04-01')]);
    const alpha = [...section('2021').querySelectorAll('button')].map(b => +/([\d.]+)\)$/.exec(b.style.backgroundColor)[1]);
    expect(alpha[0]).to.be.below(alpha[1]);
    expect(alpha[1]).to.be.below(alpha[2]);
    expect(alpha[2]).to.equal(alpha[3]);
    expect(alpha[4]).to.equal(0);
  });

  it('leaves out the months still to come, but not one that has an entry', () => {
    const now = new Date(), year = now.getFullYear(), month = now.getMonth() + 1;
    mountMonths([new Date().toLocaleDateString('en-CA'), year + 1 + '-03-01']);
    expect(blocks(String(year)).length).to.equal(month);
    expect(blocks(String(year + 1))).to.deep.equal(['Mar 1']);
  });

  it('ignores a date that cannot be read', () => {
    mountMonths(['2021-06-02', 'yesterday', '2021-13-01', '']);
    expect(years()).to.deep.equal(['2021']);
  });

  it('shows the zero-state without entries, and fills in when they arrive', async () => {
    mountMonths([]);
    expect(env.getByText("It's empty in here!")).to.exist;
    app.entries = [{ id: 1, date: '2021-06-02', text: 'x' }];
    await waitFor(() => expect(years()).to.deep.equal(['2021']));
  });

  it('searches for the month that is pressed', () => {
    mountMonths(['2021-06-02']);
    fireEvent.click(env.getByText('Jun').closest('button'));
    expect(app.filterText).to.equal('2021-06');
    expect(location.pathname).to.equal('/search');
  });
});
