import test from 'node:test';
import assert from 'node:assert/strict';
import { createFlow } from '../docs/js/flow.js';
import { createLedger, DAY_MS } from '../docs/js/ledger.js';

function setup({ heard = [] } = {}) {
  let clock = Date.UTC(2026, 11, 13, 6);
  const timers = { setTimeout: () => 0, clearTimeout() {} };
  const ledger = createLedger(null, () => clock);
  const queue = [...heard];
  let listens = 0;
  const voice = {
    supported: true, speak: async () => {}, stop() {}, beep() {}, finish() {},
    listen: async () => {
      listens += 1;
      const text = queue.shift();
      if (!text) throw Object.assign(new Error('no-speech'), { code: 'no-speech' });
      return { text, confidence: 0 };
    },
  };
  const flow = createFlow({ ledger, voice, timers });
  return { flow, ledger, say: (text) => flow.handleText(text), listens: () => listens, tick: (ms) => { clock += ms; } };
}

test('"aaj ka hisaab" speaks the day and who to remind first; with a name it is a balance', async () => {
  const { say, flow } = setup();
  await say('Mita 20 udhaar');
  await say('yes');
  await say('aaj ka hisaab');
  assert.equal(flow.state.reply,
    'Today: 20 rupees given on credit, 0 rupees collected. Total due 1760 rupees. Remind first: Abdul Karim, Ramesh Das, Ramesh Roy.');
  await say('Ramesh Das ka hisaab');
  assert.equal(flow.state.reply, 'Ramesh Das owes 340 rupees.');
});

test('crossing a credit limit is said out loud before saving', async () => {
  const { say, flow, ledger } = setup();
  await say('Ramesh Das 200 udhaar');
  assert.equal(flow.state.reply, 'Ramesh Das, 200 rupees credit. This crosses the 500 rupee limit. Save?');
  await say('yes');
  assert.equal(ledger.balance('ramesh-das'), 540);
  assert.equal(ledger.collections().find((c) => c.id === 'ramesh-das').overLimit, true);
});

test('price memory: the same goods are offered at last time\'s price', async () => {
  const { say, flow, ledger } = setup();
  await say('Mita rice 2 kilo 120 udhaar');
  await say('yes');
  await say('Sunita rice 3 kilo udhaar');
  assert.equal(flow.state.reply, 'rice 3 kilo: 180 rupees, like last time? Say yes, or enter the amount.');
  await say('haan');
  assert.equal(flow.state.reply, 'Sunita Sharma, 180 rupees credit. Save?');
  await say('yes');
  assert.equal(ledger.balance('sunita-sharma'), 180);
  await say('Sunita dal 1 kilo udhaar');
  assert.equal(flow.state.reply, 'How much?', 'unknown goods are not guessed');
});

test('payments clear the oldest debt first; ages drive who to remind', () => {
  const { ledger, tick } = setup();
  assert.deepEqual(ledger.toRemind().map((c) => [c.id, c.days]),
    [['abdul-karim', 34], ['ramesh-das', 12], ['ramesh-roy', 48]]);
  ledger.add({ customerId: 'abdul-karim', type: 'payment', amount: 1000 });
  tick(2 * DAY_MS);
  ledger.add({ customerId: 'abdul-karim', type: 'credit', amount: 100 });
  assert.deepEqual(ledger.unpaid('abdul-karim').map((p) => p.amount), [250, 100]);
  ledger.add({ customerId: 'abdul-karim', type: 'payment', amount: 250 });
  assert.equal(ledger.collections().find((c) => c.id === 'abdul-karim').days, 0, 'only the new credit is left');
  assert.deepEqual(ledger.ageing(), { recent: 100 + 340 + 60, month: 0, old: 90 });
});

test('hands-free: entries keep coming without a tap, then it pauses after a quiet minute', async () => {
  const { flow, ledger, listens } = setup({ heard: ['Mita 20 udhaar', 'haan', 'Sunita 30 udhaar', 'yes'] });
  await flow.setHandsFree(true);
  assert.equal(ledger.balance('mita-ghosh'), 80);
  assert.equal(ledger.balance('sunita-sharma'), 30);
  assert.equal(flow.state.handsFree, false);
  assert.equal(flow.state.reply, 'Hands-free off.');
  assert.ok(listens() >= 14, 'kept listening through the quiet minute');
});

test('hands-free still needs a tap for a large amount', async () => {
  const { flow, ledger } = setup({ heard: ['Mita 2500 udhaar', 'yes', 'yes'] });
  await flow.setHandsFree(true);
  assert.equal(flow.state.prompt.step, 'large');
  assert.equal(ledger.balance('mita-ghosh'), 60);
  await flow.answer(true);
  assert.equal(ledger.balance('mita-ghosh'), 2560);
});
