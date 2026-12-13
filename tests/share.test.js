import test from 'node:test';
import assert from 'node:assert/strict';
import { encodeStatement, decodeStatement, upiLink, isUpiId } from '../docs/js/share.js';

test('UPI links and IDs', () => {
  assert.equal(upiLink({ upiId: 'maatara@okaxis', payee: 'Maa Tara', amount: 460, note: 'BoliKhata Ramesh Das' }),
    'upi://pay?pa=maatara@okaxis&pn=Maa%20Tara&am=460.00&cu=INR&tn=BoliKhata%20Ramesh%20Das');
  assert.ok(isUpiId('9830012345@upi'));
  assert.ok(!isUpiId('not an id'));
  assert.ok(!isUpiId('a@b&am=1'));
});

test('a statement survives the link, and long ones keep the newest entries', async () => {
  const entries = Array.from({ length: 300 }, (_, i) => ({ at: 1e12 + i * 6e7, type: i % 5 ? 'credit' : 'payment', amount: 10 + i, item: `item number ${i}` }));
  const balance = entries.reduce((s, e) => s + (e.type === 'credit' ? e.amount : -e.amount), 500);
  const code = await encodeStatement({ shop: 'माँ तारा', name: 'Ramesh Das', language: 'hi-IN', opening: 500, entries, balance, upiId: 'a@upi', now: 1e12 });
  assert.ok(code.length <= 1100);
  const data = await decodeStatement(code);
  assert.equal(data.s, 'माँ तारा');
  assert.equal(data.e.at(-1)[2], 309, 'newest entry kept');
  const recomputed = data.e.reduce((s, [, type, amount]) => s + (type === 'c' ? amount : -amount), data.o);
  assert.equal(recomputed, balance, 'earlier balance + shown entries = balance');
  assert.equal(await decodeStatement('garbage!!'), null);
});
