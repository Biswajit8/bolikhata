import test from 'node:test';
import assert from 'node:assert/strict';
import { createLedger, cleanPhone, sanitize } from '../docs/js/ledger.js';
import { parseCommand } from '../docs/js/parser.js';

const memory = () => {
  const items = new Map();
  return { getItem: (k) => items.get(k) ?? null, setItem: (k, v) => items.set(k, v) };
};

test('phone numbers: 10 digits from 6 to 9, with or without +91', () => {
  assert.equal(cleanPhone('+91 98300 12345'), '9830012345');
  assert.equal(cleanPhone('09830012345'), '9830012345');
  assert.equal(cleanPhone(''), '');
  assert.equal(cleanPhone('12345'), null);
  assert.equal(cleanPhone('5830012345'), null);
});

test('a new customer with other spellings is found by voice in any script', () => {
  const ledger = createLedger(null);
  const added = ledger.addCustomer({ name: 'gopal sen', phone: '9830012345', opening: 200, spellings: 'গোপাল সেন, गोपाल सेन' });
  assert.equal(added.name, 'Gopal Sen');
  assert.equal(ledger.balance(added.id), 200);
  assert.deepEqual(parseCommand('গোপাল ৫০ বাকি', ledger.customers()).matches, [added.id]);
  assert.deepEqual(parseCommand('गोपाल सेन कितना', ledger.customers()).matches, [added.id]);
  assert.equal(ledger.addCustomer('Gopal Sen'), added, 'same name is not added twice');
});

test('editing keeps the opening balance; only settled customers can be deleted', () => {
  const ledger = createLedger(null);
  const edited = ledger.updateCustomer('mita-ghosh', { name: 'Mita Ghosh Pal', phone: '9830012345' });
  assert.equal(edited.opening, 60);
  assert.ok(parseCommand('Mita 20 udhaar', ledger.customers()).matches.includes('mita-ghosh'));
  assert.equal(ledger.removeCustomer('mita-ghosh'), false);
  ledger.add({ customerId: 'mita-ghosh', type: 'payment', amount: 60 });
  assert.equal(ledger.removeCustomer('mita-ghosh'), true);
  assert.equal(ledger.customer('mita-ghosh'), undefined);
});

test('totals count today only', () => {
  let clock = new Date(2026, 11, 10, 18).getTime();
  const ledger = createLedger(null, () => clock);
  ledger.add({ customerId: 'mita-ghosh', type: 'credit', amount: 40 });
  clock = new Date(2026, 11, 11, 9).getTime();
  ledger.add({ customerId: 'mita-ghosh', type: 'credit', amount: 25 });
  ledger.add({ customerId: 'abdul-karim', type: 'payment', amount: 250 });
  assert.deepEqual(ledger.totals(), { due: 340 + 90 + 0 + 1000 + 125, creditToday: 25, paidToday: 250, customers: 5 });
});

test('backup round trip, and bad files are refused', () => {
  const ledger = createLedger(memory());
  ledger.add({ customerId: 'ramesh-das', type: 'credit', amount: 120, item: 'rice' });
  const backup = JSON.parse(JSON.stringify(ledger.exportData()));
  const other = createLedger(null);
  other.reset(false);
  assert.equal(other.importData(backup), true);
  assert.equal(other.balance('ramesh-das'), 460);
  assert.equal(other.importData({ customers: [{ id: 'x', name: '' }], entries: [] }), false);
  assert.equal(other.importData({ customers: [], entries: [{ id: 1, customerId: 'nobody', type: 'credit', amount: 5, at: 1 }] }), false);
  assert.equal(other.balance('ramesh-das'), 460, 'a refused file changes nothing');
});

test('data saved by the first version still loads, with its spellings', () => {
  const old = {
    customers: [{ id: 'abdul-karim', name: 'Abdul Karim', opening: 1250, full: ['abdul karim'], first: ['abdul'], last: ['karim'] },
      { id: 'customer-3', name: 'Gopal', opening: 0, full: [], first: ['gopal'], last: [] }],
    entries: [{ id: 2, customerId: 'customer-3', type: 'credit', amount: 80, item: '', at: 5 }],
    nextId: 4,
  };
  const data = sanitize(old);
  assert.ok(data.customers[0].first.includes('অবদুল'), 'sample customer gets its spellings back');
  assert.equal(data.nextId, 4);
  const ledger = createLedger({ getItem: () => JSON.stringify(old), setItem() {} });
  assert.equal(ledger.balance('customer-3'), 80);
  assert.equal(ledger.addCustomer('Hari').id, 'customer-4');
});
