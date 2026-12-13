import test from 'node:test';
import assert from 'node:assert/strict';
import { STRINGS, t } from '../docs/js/i18n.js';
import { createFlow } from '../docs/js/flow.js';
import { createLedger } from '../docs/js/ledger.js';

const placeholders = (text) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

test('every message exists in Hindi with the same placeholders', () => {
  for (const lang of ['hi']) {
    for (const [key, english] of Object.entries(STRINGS.en)) {
      assert.ok(key in STRINGS[lang], `${lang} is missing "${key}"`);
      assert.deepEqual(placeholders(STRINGS[lang][key]), placeholders(english), `${lang} "${key}"`);
    }
    for (const key of Object.keys(STRINGS[lang])) assert.ok(key in STRINGS.en, `${lang} has unknown "${key}"`);
  }
});

test('amounts are written in the language\'s own digits', async () => {
  const { rupees } = await import('../docs/js/i18n.js');
  assert.equal(rupees(125000, 'hi-IN'), '₹१,२५,०००');
  assert.equal(rupees(1990, 'en-IN'), '₹1,990');
  assert.equal(t('en', 'owes', { name: 'A', amount: 1250 }), 'A owes 1250 rupees.');
});

test('lists are joined with the word for "or", nested messages are translated', () => {
  assert.equal(t('hi-IN', 'whichOne', { names: ['A', 'B'] }), 'A या B?');
  assert.equal(t('xx', 'amount'), 'How much?');
});

test('Hindi replies in Hindi; the English version goes along for speech', async () => {
  const spoken = [];
  const voice = { stop() {}, speak: async (text, options) => { spoken.push({ text, ...options }); } };
  const flow = createFlow({ ledger: createLedger(null), voice, translate: t, shopName: () => 'Maa Tara' });
  flow.state.language = 'hi-IN';
  await flow.handleText('अब्दुल कितना');
  assert.equal(flow.state.reply, 'Abdul Karim का बाकी १२५० रुपये है।');
  assert.deepEqual(spoken.at(-1), { text: flow.state.reply, lang: 'hi-IN', fallback: 'Abdul Karim owes 1250 rupees.' });
  await flow.handleText('मीता 20 उधार');
  await flow.handleText('haan');
  assert.equal(flow.state.reply, 'सेव हो गया। Mita Ghosh का कुल बाकी ८० रुपये।');
  assert.equal(flow.state.saved.receipt, 'Maa Tara: Mita Ghosh के नाम ₹२० उधार लिखा गया। कुल बाकी ₹८०।');
});

test('replies follow the script Wispr Flow typed: Devanagari is Hindi, Latin is English', async () => {
  const spoken = [];
  const voice = { stop() {}, speak: async (text, options) => { spoken.push(options.lang); } };
  const flow = createFlow({ ledger: createLedger(null), voice, translate: t, shopName: () => 'Maa Tara' });
  flow.state.language = 'en-IN';
  await flow.handleText('अब्दुल का कितना बाकी');
  assert.equal(flow.state.reply, 'Abdul Karim का बाकी १२५० रुपये है।');
  assert.equal(spoken.at(-1), 'hi-IN');
  assert.equal(flow.state.language, 'en-IN', 'the on-screen language stays as chosen');
  await flow.handleText('Abdul balance');
  assert.equal(flow.state.reply, 'Abdul Karim owes 1250 rupees.');
  assert.equal(spoken.at(-1), 'en-IN');

  // Picking a language by hand goes back to it until the next command.
  flow.setLanguage('hi-IN');
  await flow.summary();
  assert.equal(spoken.at(-1), 'hi-IN');
});

test('an answer to a question does not switch the reply language', async () => {
  const spoken = [];
  const voice = { stop() {}, speak: async (text, options) => { spoken.push(options.lang); } };
  const flow = createFlow({ ledger: createLedger(null), voice, translate: t, shopName: () => 'Maa Tara' });
  flow.state.language = 'en-IN';
  await flow.handleText('मीता 20 उधार');
  await flow.handleText('yes');
  assert.equal(flow.state.reply, 'सेव हो गया। Mita Ghosh का कुल बाकी ८० रुपये।');
  assert.equal(spoken.at(-1), 'hi-IN');
});
