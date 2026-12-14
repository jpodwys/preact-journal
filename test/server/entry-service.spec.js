const { test } = require('node:test');
const assert = require('node:assert');
const Sequelize = require('sequelize');
const EntryService = require('../../server/services/entry-service');
const entryModel = require('../../server/models/entry-model');
const date = require('../../server/utils/date');

// The real model and query generator, with the last step replaced: the SQL is kept instead of sent. No database.
function setUp () {
  const db = new Sequelize('mysql://user:password@localhost/unused', { logging: false });
  const Entry = entryModel(db, Sequelize);
  const queryInterface = db.getQueryInterface();
  const sent = [];
  queryInterface.bulkDelete = async (table, where, options) => {
    sent.push(queryInterface.queryGenerator.deleteQuery(table, where, options, Entry));
    return 0;
  };
  return { service: new EntryService(Entry, db), sent };
}

// updated_at holds seconds, so anything but a number here (a Date becomes a quoted string) matches no row.
test('the purge deletes only soft-deleted entries last changed over 91 days ago, comparing seconds', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.UTC(2026, 11, 14, 3) });
  const { service, sent } = setUp();

  await service.removeAllDeletedEntries();

  const cutoff = date.getUtcZeroTimestamp() - 91 * 24 * 60 * 60;
  assert.deepStrictEqual(sent, ['DELETE FROM `Entries` WHERE `deleted` = 1 AND `updated_at` < ' + cutoff]);
});
