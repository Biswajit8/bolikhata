import test from 'node:test';
import assert from 'node:assert/strict';
import { STRINGS, t } from '../docs/js/i18n.js';
import { createFlow } from '../docs/js/flow.js';
import { createLedger } from '../docs/js/ledger.js';

const placeholders = (text) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

test('every message exists in Bengali, Hindi and Kannada with the same placeholders', () => {
  for (const lang of ['bn', 'hi', 'kn']) {
    for (const [key, english] of Object.entries(STRINGS.en)) {
      assert.ok(key in STRINGS[lang], `${lang} is missing "${key}"`);
      assert.deepEqual(placeholders(STRINGS[lang][key]), placeholders(english), `${lang} "${key}"`);
    }
    for (const key of Object.keys(STRINGS[lang])) assert.ok(key in STRINGS.en, `${lang} has unknown "${key}"`);
  }
});

test('amounts are written in the language\'s own digits', async () => {
  const { rupees } = await import('../docs/js/i18n.js');
  assert.equal(rupees(1990, 'bn-IN'), '₹১,৯৯০');
  assert.equal(rupees(125000, 'hi-IN'), '₹१,२५,०००');
  assert.equal(rupees(1990, 'en-IN'), '₹1,990');
  assert.equal(t('en', 'owes', { name: 'A', amount: 1250 }), 'A owes 1250 rupees.');
});

test('lists are joined with the word for "or", nested messages are translated', () => {
  assert.equal(t('hi-IN', 'whichOne', { names: ['A', 'B'] }), 'A या B?');
  assert.equal(t('bn-IN', 'toForm', { message: { key: 'amount' } }), 'কত টাকা? ফর্মটি ব্যবহার করুন।');
  assert.equal(t('xx', 'amount'), 'How much?');
});

test('replies follow the chosen language; the English version goes along for speech', async () => {
  const spoken = [];
  const voice = { supported: true, stop() {}, beep() {}, speak: async (text, options) => { spoken.push({ text, ...options }); } };
  const flow = createFlow({ ledger: createLedger(null), voice, translate: t, shopName: () => 'Maa Tara' });
  flow.state.language = 'bn-IN';
  await flow.handleText('অবদুল কত');
  assert.equal(flow.state.reply, 'Abdul Karim-এর বাকি ১২৫০ টাকা।');
  assert.deepEqual(spoken.at(-1), { text: flow.state.reply, lang: 'bn-IN', fallback: 'Abdul Karim owes 1250 rupees.' });
  flow.state.language = 'hi-IN';
  await flow.handleText('Mita 20 udhaar');
  await flow.handleText('haan');
  assert.equal(flow.state.reply, 'सेव हो गया। Mita Ghosh का कुल बाकी ८० रुपये।');
  assert.equal(flow.state.saved.receipt, 'Maa Tara: Mita Ghosh के नाम ₹२० उधार लिखा गया। कुल बाकी ₹८०।');
});

test('Kannada: keywords, digits, names and replies', async () => {
  const { parseCommand } = await import('../docs/js/parser.js');
  const { SEED_CUSTOMERS } = await import('../docs/js/lexicon.js');
  const c = parseCommand('ರಮೇಶ್ ದಾಸ್ ಅಕ್ಕಿ ೨ ಕೆಜಿ ೧೨೦ ಉದ್ರಿ', SEED_CUSTOMERS);
  assert.deepEqual([c.intent, c.matches, c.amount, c.item], ['credit', ['ramesh-das'], 120, 'ಅಕ್ಕಿ 2 ಕೆಜಿ']);
  const p = parseCommand('Mita 50 kottaru', SEED_CUSTOMERS);
  assert.deepEqual([p.intent, p.matches, p.amount], ['payment', ['mita-ghosh'], 50]);
  assert.equal(parseCommand('ಅಬ್ದುಲ್ ಎಷ್ಟು ಬಾಕಿ', SEED_CUSTOMERS).intent, 'balance');

  const voice = { supported: true, stop() {}, beep() {}, speak: async () => {} };
  const ledger = createLedger(null);
  const flow = createFlow({ ledger, voice, translate: t });
  flow.state.language = 'kn-IN';
  await flow.handleText('ಮೀತಾ ೨೦ ಉದ್ರಿ');
  assert.equal(flow.state.reply, 'Mita Ghosh, ೨೦ ರೂಪಾಯಿ ಉದ್ರಿ. ಉಳಿಸಲೇ?');
  await flow.handleText('ಹೌದು');
  assert.equal(ledger.balance('mita-ghosh'), 80);
  const { rupees } = await import('../docs/js/i18n.js');
  assert.equal(rupees(1990, 'kn-IN'), '₹೧,೯೯೦');
});
