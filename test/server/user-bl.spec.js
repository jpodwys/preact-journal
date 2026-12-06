const test = require('node:test');
const assert = require('node:assert');
const bcrypt = require('bcryptjs');
const UserBl = require('../../server/bl/user-bl');

const HASH = bcrypt.hashSync('right', 4);
const setup = () => {
  const users = { alice: { id: 1, username: 'alice', password: HASH } };
  return new UserBl({ getUserByUsername: name => Promise.resolve(users[name] || null) });
};
const login = (username, password) => setup().attemptLogin({ body: { username, password } });
const refused = { status: 400, message: 'Invalid username/password combination' };

test('attemptLogin accepts the right password', async () => {
  assert.deepStrictEqual(await login('alice', 'right'), { id: 1, username: 'alice' });
});

test('attemptLogin refuses a wrong password', async () => {
  await assert.rejects(login('alice', 'wrong'), refused);
});

test('attemptLogin refuses an unknown username the same way', async () => {
  await assert.rejects(login('mallory', 'right'), refused);
});

// The refusal for an unknown username must cost a bcrypt comparison, or its speed tells an attacker the name is free.
test('attemptLogin runs bcrypt for an unknown username', async () => {
  const compare = bcrypt.compare;
  let compared = 0;
  bcrypt.compare = function(){ compared++; return compare.apply(this, arguments); };
  try {
    await assert.rejects(login('mallory', 'anything'), refused);
  } finally {
    bcrypt.compare = compare;
  }
  assert.strictEqual(compared, 1);
});

// Each of these used to throw inside Sequelize or bcrypt and answer with a 500.
test('attemptLogin refuses a missing or non-string username or password with the usual 400', async () => {
  const bodies = [
    {}, { username: 'alice' }, { password: 'right' },
    { username: 'alice', password: '' }, { username: '', password: 'right' },
    { username: 'mallory' }, { username: 'alice', password: ['right'] },
    { username: { $ne: '' }, password: 'right' }, { username: 'alice', password: 42 }
  ];
  for(const body of bodies){
    await assert.rejects(setup().attemptLogin({ body }), refused, JSON.stringify(body));
  }
});
