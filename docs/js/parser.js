// Turns one spoken or typed sentence into a structured command. No AI model, no network.
import { BALANCE, CREDIT, PAYMENT, SUMMARY, REMIND, ALL, UNITS, UNIT_GROUPS, CURRENCY, FILLERS, YES, NO, POLITE } from './lexicon.js';

export const MAX_AMOUNT = 100000;

export function normalize(text) {
  return String(text ?? '')
    .normalize('NFC')
    .toLowerCase()
    .replace(/[​-‍]/g, '')
    .replace(/[০-৯]/g, (d) => String(d.charCodeAt(0) - 0x09e6))
    .replace(/[०-९]/g, (d) => String(d.charCodeAt(0) - 0x0966))
    .replace(/[೦-೯]/g, (d) => String(d.charCodeAt(0) - 0x0ce6))
    .replace(/(\d),(?=\d)/g, '$1') // 1,250 -> 1250
    .replace(/(\d)(?=\p{L})/gu, '$1 ') // 2kg -> 2 kg
    .replace(/(\p{L}\p{M}*)(?=\d)/gu, '$1 ') // rs120 -> rs 120
    .replace(/[^\p{L}\p{M}\p{N}.]+/gu, ' ')
    .replace(/(?<!\d)\.|\.(?!\d)/g, ' ')
    .trim();
}

export const tokenize = (text) => normalize(text).split(/\s+/).filter(Boolean);

const isNumber = (token) => /^\d+(\.\d+)?$/.test(token);

const isReserved = (t) =>
  isNumber(t) || [BALANCE, CREDIT, PAYMENT, SUMMARY, REMIND, ALL, UNITS, CURRENCY, FILLERS, YES, NO].some((s) => s.has(t));

export function editDistance(a, b) {
  const x = [...a];
  const y = [...b];
  let row = y.map((_, i) => i + 1);
  row.unshift(0);
  for (let i = 1; i <= x.length; i++) {
    const next = [i];
    for (let j = 1; j <= y.length; j++) {
      const cost = x[i - 1] === y[j - 1] ? 0 : 1;
      next[j] = Math.min(next[j - 1] + 1, row[j] + 1, row[j - 1] + cost);
    }
    row = next;
  }
  return row[y.length];
}

export function findIntent(tokens) {
  const has = (set) => tokens.some((t) => set.has(t));
  // "Remind Abdul about his baaki" is a reminder, not a credit.
  if (has(REMIND)) return 'remind';
  if (has(BALANCE)) return 'balance';
  if (has(CREDIT) && has(PAYMENT)) return 'both';
  if (has(CREDIT)) return 'credit';
  if (has(PAYMENT)) return 'payment';
  if (has(SUMMARY)) return 'summary';
  return null;
}

function findSequence(tokens, phrase) {
  const parts = tokenize(phrase);
  for (let i = 0; i + parts.length <= tokens.length; i++) {
    if (parts.every((p, k) => tokens[i + k] === p)) return parts.map((_, k) => i + k);
  }
  return null;
}

function exactMatches(tokens, customers, key) {
  const ids = [];
  const used = new Set();
  for (const customer of customers) {
    for (const alias of customer[key] ?? []) {
      const at = findSequence(tokens, alias);
      if (!at) continue;
      if (!ids.includes(customer.id)) ids.push(customer.id);
      at.forEach((i) => used.add(i));
    }
  }
  return { ids, used };
}

// The words where a name is expected: the first run of non-keyword words (at most two).
function leadingName(tokens) {
  const start = tokens.findIndex((t) => !isReserved(t));
  if (start < 0) return [];
  const run = [start];
  if (tokens[start + 1] && !isReserved(tokens[start + 1])) run.push(start + 1);
  return run;
}

function fuzzyMatches(tokens, customers) {
  const run = leadingName(tokens);
  // Try two words against full names first, then one word against first names.
  for (const [size, key] of [[2, 'full'], [1, 'first']]) {
    if (run.length < size) continue;
    const heard = run.slice(0, size).map((i) => tokens[i]).join(' ');
    let best = Infinity;
    let ids = [];
    for (const customer of customers) {
      for (const alias of customer[key] ?? []) {
        const target = tokenize(alias).join(' ');
        // Short names get less slack, so that "atta" is not read as "Mita".
        const limit = [...target].length <= 4 ? 1 : 2;
        const distance = editDistance(heard, target);
        if (distance > limit || distance > best) continue;
        if (distance < best) ids = [];
        best = distance;
        if (!ids.includes(customer.id)) ids.push(customer.id);
      }
    }
    if (ids.length) return { ids, used: new Set(run.slice(0, size)) };
  }
  return { ids: [], used: new Set() };
}

export function findCustomers(tokens, customers) {
  for (const key of ['full', 'first']) {
    const hit = exactMatches(tokens, customers, key);
    if (hit.ids.length) return hit;
  }
  return fuzzyMatches(tokens, customers);
}

// Money is a bare number: digits that are not followed by a unit such as "kilo".
function moneyPositions(tokens) {
  return tokens.map((t, i) => (isNumber(t) && !UNITS.has(tokens[i + 1]) ? i : -1)).filter((i) => i >= 0);
}

export const isValidAmount = (n) => Number.isInteger(n) && n > 0 && n <= MAX_AMOUNT;

function singleAmount(tokens) {
  const at = moneyPositions(tokens);
  if (at.length !== 1) return { amount: null, index: -1 };
  const value = Number(tokens[at[0]]);
  return isValidAmount(value) ? { amount: value, index: at[0] } : { amount: null, index: at[0] };
}

export function parseCommand(text, customers) {
  const tokens = tokenize(text);
  const { ids, used } = findCustomers(tokens, customers);
  // "Ramesh ka hisaab" asks for one customer's balance; "aaj ka hisaab" for the day.
  const found = findIntent(tokens);
  const intent = found === 'summary' && ids.length ? 'balance' : found;
  const { amount, index } = singleAmount(tokens);
  const keyword = (t) => [BALANCE, CREDIT, PAYMENT, SUMMARY, REMIND, ALL, CURRENCY, FILLERS].some((s) => s.has(t));
  const item = tokens.filter((t, i) => !used.has(i) && i !== index && !keyword(t)).join(' ');
  const guess = leadingName(tokens).map((i) => tokens[i]).join(' ');
  return { intent, matches: ids, amount, item, guess, all: tokens.some((t) => ALL.has(t)) };
}

// Answer to "Save?". A yes counts only if nothing else was said, so background talk cannot save.
export function parseReply(text) {
  const tokens = tokenize(text);
  const saidYes = tokens.some((t) => YES.has(t));
  const saidNo = tokens.some((t) => NO.has(t));
  const { amount } = singleAmount(tokens);
  if (saidNo && !saidYes && tokens.length <= 5) return { answer: 'no', amount };
  const onlyYes = tokens.every((t) => YES.has(t) || POLITE.has(t) || FILLERS.has(t));
  if (saidYes && !saidNo && onlyYes) return { answer: 'yes', amount: null };
  return { answer: 'unclear', amount: null };
}

// Answer to "Ramesh Das or Ramesh Roy?": a surname or a full name among the candidates.
export function pickCandidate(text, candidates) {
  const tokens = tokenize(text);
  for (const key of ['full', 'last']) {
    const { ids } = exactMatches(tokens, candidates, key);
    if (ids.length === 1) return ids[0];
  }
  return null;
}

export function parseAmountReply(text) {
  return singleAmount(tokenize(text)).amount;
}

const UNIT_OF = new Map(Object.entries(UNIT_GROUPS)
  .flatMap(([unit, list]) => list.split(/\s+/).map((word) => [word.normalize('NFC'), unit])));

// "rice 2 kilo" -> { name: 'rice', qty: 2, unit: 'kg' }, used to remember prices.
// Returns null unless there is exactly one quantity with a unit and a name for the goods.
export function parseItem(item) {
  const tokens = tokenize(item);
  const at = tokens.findIndex((t, i) => isNumber(t) && UNIT_OF.has(tokens[i + 1]));
  if (at < 0 || tokens.filter(isNumber).length !== 1) return null;
  const name = tokens.filter((t, i) => i !== at && i !== at + 1).join(' ');
  const qty = Number(tokens[at]);
  return name && qty > 0 ? { name, qty, unit: UNIT_OF.get(tokens[at + 1]) } : null;
}
