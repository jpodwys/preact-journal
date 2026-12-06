const test = require('node:test');
const assert = require('node:assert');

process.env.AES_KEY = 'test-key';
const AES = require('../../server/utils/aes');

test('decrypt reverses encrypt', () => {
  const token = 'header.payload.signature';
  assert.strictEqual(AES.decrypt(AES.encrypt(token)), token);
});

test('encrypt uses a fresh IV each time', () => {
  assert.notStrictEqual(AES.encrypt('same'), AES.encrypt('same'));
});

// Each of these would otherwise throw inside the jwt parser and answer the request with a 500.
test('decrypt returns null for anything encrypt did not produce', () => {
  const good = AES.encrypt('x');
  const cases = [
    'deadbeef',                   // the old format: ciphertext with no IV
    '',
    ':' + good.split(':')[1],     // missing IV
    good.split(':')[0] + ':',     // missing ciphertext
    'abcd:' + good.split(':')[1], // IV of the wrong length
    good.toUpperCase(),
    good + ':extra',
    good + 'a',                   // ciphertext of an odd number of hex digits
    good.split(':')[0] + ':abc',
    'zz' + good.slice(2),
    undefined,
    null,
    42
  ];
  for(const c of cases) assert.strictEqual(AES.decrypt(c), null, String(c));
});
