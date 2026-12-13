import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCommand, parseReply, pickCandidate, normalize } from '../docs/js/parser.js';
import { SEED_CUSTOMERS as people } from '../docs/js/lexicon.js';

const parse = (text) => parseCommand(text, people);

test('credit with item and quantity', () => {
  const c = parse('Ramesh Das, rice 2 kilo, 120 udhaar');
  assert.deepEqual([c.intent, c.matches, c.amount, c.item], ['credit', ['ramesh-das'], 120, 'rice 2 kilo']);
});

test('first name alone is ambiguous, surname settles it', () => {
  assert.deepEqual(parse('Ramesh 50 udhaar').matches, ['ramesh-das', 'ramesh-roy']);
  assert.equal(pickCandidate('Roy', people.slice(0, 2)), 'ramesh-roy');
});

test('Hindi script and Hindi digits', () => {
  assert.deepEqual([parse('अब्दुल कितना').intent, parse('अब्दुल कितना').matches], ['balance', ['abdul-karim']]);
  const credit = parse('रमेश दास १२० रुपये उधार');
  assert.deepEqual([credit.intent, credit.matches, credit.amount], ['credit', ['ramesh-das'], 120]);
  const hi = parse('मीता ने ५० रुपये जमा');
  assert.deepEqual([hi.intent, hi.matches, hi.amount], ['payment', ['mita-ghosh'], 50]);
});

test('mixed language balance question wins over "baaki"', () => {
  assert.equal(parse('Abdul ka kitna baaki?').intent, 'balance');
});

test('credit and payment words together', () => {
  assert.equal(parse('Mita 50 udhaar jama').intent, 'both');
});

test('missing or doubtful amounts are not guessed', () => {
  assert.equal(parse('Sunita udhaar').amount, null);
  assert.equal(parse('Mita 20 30 udhaar').amount, null);
  assert.equal(parse('Mita oil 2kg udhaar').amount, null);
  assert.equal(parse('Mita 12.5 udhaar').amount, null);
});

test('spelling variants match, grocery words do not become names', () => {
  assert.deepEqual(parse('Sunitha Sarma 40 udhaar').matches, ['sunita-sharma']);
  assert.deepEqual(parse('atta 40 udhaar').matches, []);
  assert.deepEqual(parse('Gopal 40 udhaar').matches, []);
});

test('only a plain yes saves', () => {
  assert.equal(parseReply('haan ji').answer, 'yes');
  assert.equal(parseReply('हाँ').answer, 'yes');
  assert.equal(parseReply('yes give me two soap').answer, 'unclear');
  assert.equal(parseReply('nahi').answer, 'no');
  assert.deepEqual(parseReply('No, 150'), { answer: 'no', amount: 150 });
});

test('normalising amounts', () => {
  assert.equal(normalize('₹1,250 2kg'), '1250 2 kg');
});
