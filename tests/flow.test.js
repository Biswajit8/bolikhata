import test from 'node:test';
import assert from 'node:assert/strict';
import { createFlow } from '../docs/js/flow.js';
import { createLedger } from '../docs/js/ledger.js';

function setup({ voice = {}, online = true } = {}) {
  let clock = 0;
  let queue = [];
  let ids = 0;
  const timers = {
    setTimeout: (fn, ms) => { queue.push({ id: ++ids, at: clock + ms, fn }); return ids; },
    clearTimeout: (id) => { queue = queue.filter((t) => t.id !== id); },
  };
  const advance = (ms) => {
    const end = clock + ms;
    for (;;) {
      const next = queue.filter((t) => t.at <= end).sort((a, b) => a.at - b.at)[0];
      if (!next) break;
      queue = queue.filter((t) => t !== next);
      clock = next.at;
      next.fn();
    }
    clock = end;
  };
  const ledger = createLedger(null, () => clock);
  const fake = { supported: true, speak: async () => {}, stop() {}, beep() {}, listen: async () => ({ text: '', confidence: 0 }), ...voice };
  const flow = createFlow({ ledger, voice: fake, timers, isOnline: () => online });
  const say = (text, options) => flow.handleText(text, options);
  return { flow, ledger, advance, say };
}

test('acceptance 1: credit then yes gives balance 460', async () => {
  const { say, ledger, flow } = setup();
  await say('Ramesh Das rice 2 kilo 120 udhaar');
  assert.equal(ledger.balance('ramesh-das'), 340, 'nothing saved before YES');
  await say('yes');
  assert.equal(ledger.balance('ramesh-das'), 460);
  assert.equal(flow.state.reply, 'Saved. Ramesh Das total due 460 rupees.');
});

test('acceptance 2 to 5', async () => {
  const { say, flow } = setup();
  await say('Ramesh 50 udhaar');
  assert.equal(flow.state.reply, 'Ramesh Das or Ramesh Roy?');
  await say('Mita 100 jama');
  assert.equal(flow.state.reply, 'Only 60 rupees due.');
  await say('Sunita udhaar');
  assert.equal(flow.state.reply, 'How much?');
  await say('অবদুল কত');
  assert.equal(flow.state.reply, 'Abdul Karim owes 1250 rupees.');
});

test('acceptance 6: no changes nothing', async () => {
  const { say, ledger } = setup();
  await say('Mita 20 udhaar');
  await say('no');
  assert.equal(ledger.balance('mita-ghosh'), 60);
});

test('"no, 150" corrects the amount and asks again', async () => {
  const { say, flow, ledger } = setup();
  await say('Mita 20 udhaar');
  await say('No, 150');
  assert.equal(flow.state.reply, 'Mita Ghosh, 150 rupees credit. Save?');
  await say('haan');
  assert.equal(ledger.balance('mita-ghosh'), 210);
});

test('large amounts need a tap; voice yes is not enough', async () => {
  const { say, flow, ledger } = setup();
  await say('Mita 2500 udhaar');
  await say('yes');
  assert.equal(flow.state.prompt.step, 'large');
  await say('yes');
  assert.equal(ledger.balance('mita-ghosh'), 60);
  await flow.answer(true);
  assert.equal(ledger.balance('mita-ghosh'), 2560);
});

test('duplicate within 60 seconds is questioned, later one is not', async () => {
  const { say, flow, advance, ledger } = setup();
  await say('Mita 20 udhaar');
  await say('yes');
  await say('Mita 20 udhaar');
  await say('yes');
  assert.equal(flow.state.reply, 'Possible duplicate. Add again?');
  await say('no');
  advance(61000);
  await say('Mita 20 udhaar');
  await say('yes');
  assert.equal(ledger.balance('mita-ghosh'), 100);
});

test('unanswered confirmation is discarded after 30 seconds', async () => {
  const { say, flow, advance, ledger } = setup();
  await say('Mita 20 udhaar');
  advance(29000);
  assert.ok(flow.state.prompt);
  advance(1000);
  assert.equal(flow.state.prompt, null);
  assert.equal(ledger.balance('mita-ghosh'), 60);
});

test('undo works for 10 seconds', async () => {
  const { say, flow, advance, ledger } = setup();
  await say('Mita 20 udhaar');
  await say('yes');
  flow.undo();
  assert.equal(ledger.balance('mita-ghosh'), 60);
  await say('Mita 30 udhaar');
  await say('yes');
  advance(10000);
  assert.equal(flow.state.saved, null);
});

test('two failures in a row open the form', async () => {
  const { say, flow } = setup();
  await say('Mita 20 udhaar', { confidence: 0.3 });
  assert.equal(flow.state.screen, 'home');
  await say('hello there');
  assert.equal(flow.state.screen, 'manual');
});

test('microphone denied and offline open the form', async () => {
  const denied = setup({ voice: { listen: async () => { throw Object.assign(new Error(), { code: 'not-allowed' }); } } });
  await denied.flow.tapMic();
  assert.equal(denied.flow.state.screen, 'manual');
  const offline = setup({ online: false });
  await offline.flow.tapMic();
  assert.match(offline.flow.state.reply, /internet/);
});

test('new customer is created only after confirmation', async () => {
  const { say, flow, ledger } = setup();
  await say('Gopal Sen 80 udhaar');
  assert.equal(flow.state.reply, 'Customer not found.');
  await flow.startNewCustomer();
  await flow.proposeCustomer('gopal sen');
  assert.equal(ledger.customers().length, 5);
  await flow.answer(true);
  await flow.answer(true);
  assert.equal(ledger.customers().at(-1).name, 'Gopal Sen');
  assert.equal(ledger.balance(ledger.customers().at(-1).id), 80);
});

test('undo refuses to leave a negative balance', async () => {
  const { ledger } = setup();
  const credit = ledger.add({ customerId: 'sunita-sharma', type: 'credit', amount: 50 });
  ledger.add({ customerId: 'sunita-sharma', type: 'payment', amount: 50 });
  assert.equal(ledger.remove(credit.id), false);
});

test('a lower guess is used for a new command when the top guess is not understood', async () => {
  const heard = { text: 'अब्दुल का', confidence: 0, alternatives: ['अब्दुल का', 'अब्दुल का कितना बाकी'] };
  const { flow } = setup({ voice: { listen: async () => heard } });
  await flow.tapMic();
  assert.equal(flow.state.reply, 'Abdul Karim owes 1250 rupees.');
});

test('lower guesses can never answer YES', async () => {
  const heard = { text: 'bus', confidence: 0, alternatives: ['bus', 'yes'] };
  const { flow, say, ledger } = setup({ voice: { listen: async () => heard } });
  await say('Mita 20 udhaar');
  await flow.tapMic();
  assert.equal(ledger.balance('mita-ghosh'), 60);
});

test('tap to stop keeps the words already heard', async () => {
  let done;
  const voice = {
    listen: () => new Promise((resolve) => { done = resolve; }),
    finish: () => done({ text: 'Abdul kitna', confidence: 0 }),
  };
  const { flow } = setup({ voice });
  const listening = flow.tapMic();
  flow.tapMic();
  await listening;
  assert.equal(flow.state.reply, 'Abdul Karim owes 1250 rupees.');
});

test('Hindi and Bengali spellings of English keywords', async () => {
  const { say, flow } = setup();
  await say('मीता 20 क्रेडिट');
  assert.equal(flow.state.reply, 'Mita Ghosh, 20 rupees credit. Save?');
  await say('রমেশ দাশ কতো');
  assert.equal(flow.state.reply, 'Ramesh Das owes 340 rupees.');
});

test('the words of an unknown name do not end up as the item', async () => {
  const { say, flow, ledger } = setup();
  await say('Gopal Sen dal 1 kilo 80 udhaar');
  await flow.startNewCustomer();
  await flow.proposeCustomer('Gopal Sen');
  await flow.answer(true);
  await flow.answer(true);
  assert.equal(ledger.recent(1)[0].item, 'dal 1 kilo');
  await say('Mitta 30 udhaar');
  if (flow.state.prompt?.step === 'unknown') await flow.chooseCustomer('mita-ghosh');
  await flow.answer(true);
  assert.equal(ledger.recent(1)[0].item, '');
});
