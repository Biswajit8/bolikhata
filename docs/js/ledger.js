// The credit book. Data stays on this device (localStorage), with an in-memory fallback.
import { SEED_CUSTOMERS, aliasesFor } from './lexicon.js';
import { parseItem } from './parser.js';

const KEY = 'bolikhata.v1';
export const DUPLICATE_WINDOW_MS = 60000;
export const DAY_MS = 86400000;
// A debt counts as due for a reminder once it is this old, or the customer is over their limit.
export const REMIND_AFTER_DAYS = 7;
// Someone reminded recently is left alone for this long.
export const REMIND_AGAIN_DAYS = 2;
export const BACKUP_FORMAT = 'bolikhata-backup';

// Sample customers' opening balances are dated some days back, so debts have different ages.
const fresh = (samples, now) => ({
  customers: samples ? SEED_CUSTOMERS.map(({ daysOld, ...c }) => ({ ...structuredClone(c), since: now - daysOld * DAY_MS })) : [],
  entries: [], nextId: 1, prices: {},
});

export const cleanName = (raw) => String(raw ?? '').trim().replace(/\s+/g, ' ').slice(0, 40)
  .replace(/(^|\s)(\p{Ll})/gu, (_, gap, letter) => gap + letter.toUpperCase());

// Indian mobile numbers: 10 digits starting 6 to 9, with an optional +91 or 0 in front.
// Returns '' for no number and null for one that is not valid.
export function cleanPhone(raw) {
  const digits = String(raw ?? '').replace(/\D/g, '');
  if (!digits) return '';
  const local = digits.length > 10 && /^(91|0)/.test(digits) ? digits.replace(/^(91|0)/, '') : digits;
  return /^[6-9]\d{9}$/.test(local) ? local : null;
}

export const splitSpellings = (raw) => (Array.isArray(raw) ? raw : String(raw ?? '').split(','))
  .map((s) => String(s).trim().replace(/\s+/g, ' ')).filter(Boolean).slice(0, 12);

// since: when the opening balance was run up. limit: the most credit allowed (0 = no limit).
// remindedAt: when a reminder was last sent (0 = never).
function makeCustomer({ id, name, phone = '', opening = 0, spellings = [], since = 0, limit = 0, remindedAt = 0 }) {
  return { id, name, phone, opening, spellings, since, limit, remindedAt, ...aliasesFor(name, spellings) };
}

const isWhole = (n) => Number.isInteger(n) && n >= 0;

// Accepts saved data or a backup file. Returns clean data, or null if it cannot be trusted.
export function sanitize(raw, now = Date.now()) {
  if (!Array.isArray(raw?.customers) || !Array.isArray(raw?.entries)) return null;
  const seeds = new Map(SEED_CUSTOMERS.map((c) => [c.id, c]));
  const customers = [];
  for (const c of raw.customers) {
    const name = cleanName(c?.name);
    if (typeof c?.id !== 'string' || !name || customers.some((x) => x.id === c.id)) return null;
    // Data saved before spellings existed: keep its full-name aliases, or the sample's spellings.
    const spellings = Array.isArray(c.spellings) ? splitSpellings(c.spellings)
      : seeds.get(c.id)?.spellings ?? splitSpellings(c.full ?? []);
    customers.push(makeCustomer({
      id: c.id, name, phone: cleanPhone(c.phone) || '', opening: isWhole(c.opening) ? c.opening : 0, spellings,
      since: Number.isFinite(c.since) ? c.since : null, limit: isWhole(c.limit) ? c.limit : 0,
      remindedAt: Number.isFinite(c.remindedAt) ? c.remindedAt : 0,
    }));
  }
  const known = new Set(customers.map((c) => c.id));
  const entries = [];
  for (const e of raw.entries) {
    const valid = Number.isInteger(e?.id) && known.has(e.customerId) && ['credit', 'payment'].includes(e.type)
      && Number.isInteger(e.amount) && e.amount > 0 && Number.isFinite(e.at);
    if (!valid) return null;
    entries.push({ id: e.id, customerId: e.customerId, type: e.type, amount: e.amount, item: String(e.item ?? '').slice(0, 80), at: e.at });
  }
  const numbers = [...entries.map((e) => e.id), ...customers.map((c) => Number(c.id.split('-').pop()) || 0)];
  const nextId = Math.max(Number.isInteger(raw.nextId) ? raw.nextId : 1, ...numbers.map((n) => n + 1));
  // Older data has no date for opening balances: use the customer's first entry, or now.
  for (const c of customers) {
    if (c.since === null) c.since = entries.find((e) => e.customerId === c.id)?.at ?? now;
  }
  const prices = {};
  for (const [key, p] of Object.entries(raw.prices ?? {})) {
    if (typeof key === 'string' && Number.isFinite(p?.per) && p.per > 0 && Number.isFinite(p.at)) prices[key] = { per: p.per, at: p.at };
  }
  return { customers, entries, nextId, prices };
}

export function createLedger(storage, now = () => Date.now()) {
  let data = fresh(true, now());
  try {
    const saved = sanitize(JSON.parse(storage?.getItem(KEY)), now());
    if (saved) data = saved;
  } catch {
    // Unreadable or blocked storage: start from the demo data.
  }

  const persist = () => {
    try {
      storage?.setItem(KEY, JSON.stringify(data));
    } catch {
      // Storage full or blocked: keep working in memory.
    }
  };

  const customer = (id) => data.customers.find((c) => c.id === id);
  const findByName = (name) => data.customers.find((c) => c.name.toLowerCase() === cleanName(name).toLowerCase());

  const balance = (id) =>
    data.entries
      .filter((e) => e.customerId === id)
      .reduce((sum, e) => sum + (e.type === 'credit' ? e.amount : -e.amount), customer(id)?.opening ?? 0);

  return {
    customers: () => data.customers,
    customer,
    findByName,
    balance,
    entries: (id) => data.entries.filter((e) => e.customerId === id).reverse(),
    recent: (count = 5) => data.entries.slice(-count).reverse(),
    allEntries: () => data.entries.slice(),
    lastEntry: (id) => data.entries.findLast((e) => e.customerId === id),

    // Money owed to the shop now, and what moved today.
    totals() {
      const start = new Date(now());
      start.setHours(0, 0, 0, 0);
      const today = data.entries.filter((e) => e.at >= start.getTime());
      const sum = (type) => today.filter((e) => e.type === type).reduce((s, e) => s + e.amount, 0);
      return {
        due: data.customers.reduce((s, c) => s + balance(c.id), 0),
        creditToday: sum('credit'),
        paidToday: sum('payment'),
        customers: data.customers.length,
      };
    },

    // How old the unpaid money is. Payments clear the oldest credit first, so what is left
    // is the most recent credit. Returns the unpaid pieces, oldest first.
    unpaid(id) {
      const person = customer(id);
      if (!person) return [];
      const mine = data.entries.filter((e) => e.customerId === id);
      const pieces = [{ at: person.since, amount: person.opening }, ...mine.filter((e) => e.type === 'credit')]
        .filter((p) => p.amount > 0).map((p) => ({ at: p.at, amount: p.amount }));
      let paid = mine.filter((e) => e.type === 'payment').reduce((sum, e) => sum + e.amount, 0);
      while (paid > 0 && pieces.length) {
        const used = Math.min(paid, pieces[0].amount);
        pieces[0].amount -= used;
        paid -= used;
        if (!pieces[0].amount) pieces.shift();
      }
      return pieces;
    },

    // Customers who owe money, most urgent first: a bigger amount owed for longer ranks higher.
    collections() {
      const today = now();
      return data.customers.map((c) => {
        const due = balance(c.id);
        const pieces = this.unpaid(c.id);
        const days = pieces.length ? Math.floor((today - pieces[0].at) / DAY_MS) : 0;
        const lastPaid = data.entries.findLast((e) => e.customerId === c.id && e.type === 'payment')?.at ?? null;
        const overLimit = c.limit > 0 && due > c.limit;
        const recentlyReminded = today - c.remindedAt < REMIND_AGAIN_DAYS * DAY_MS;
        return { id: c.id, due, days, lastPaid, overLimit, recentlyReminded, score: due * (1 + days / 15) * (overLimit ? 1.5 : 1) };
      })
        .filter((c) => c.due > 0)
        .sort((a, b) => b.score - a.score);
    },

    // Who to remind today: owed for at least a week, or over their credit limit,
    // and not already reminded in the last two days.
    toRemind(count = 5) {
      return this.collections()
        .filter((c) => (c.days >= REMIND_AFTER_DAYS || c.overLimit) && !c.recentlyReminded)
        .slice(0, count);
    },

    markReminded(id) {
      const person = customer(id);
      if (!person) return;
      person.remindedAt = now();
      persist();
    },

    // Money owed across the shop, by how old it is.
    ageing() {
      const today = now();
      const buckets = { recent: 0, month: 0, old: 0 };
      for (const c of data.customers) {
        for (const piece of this.unpaid(c.id)) {
          const days = (today - piece.at) / DAY_MS;
          buckets[days <= 15 ? 'recent' : days <= 30 ? 'month' : 'old'] += piece.amount;
        }
      }
      return buckets;
    },

    // The last price paid for the same goods: "rice 3 kilo" after "rice 2 kilo" for 120 gives 180.
    priceFor(item) {
      const parsed = parseItem(item ?? '');
      const known = parsed && data.prices[`${parsed.name}|${parsed.unit}`];
      if (!known) return null;
      const total = Math.round(known.per * parsed.qty);
      return total > 0 ? { ...parsed, per: known.per, total } : null;
    },

    add({ customerId, type, amount, item = '' }) {
      if (!customer(customerId)) throw new Error('Unknown customer');
      if (type !== 'credit' && type !== 'payment') throw new Error('Unknown entry type');
      if (!Number.isInteger(amount) || amount <= 0) throw new Error('Bad amount');
      if (type === 'payment' && amount > balance(customerId)) throw new Error('Overpayment');
      const entry = { id: data.nextId++, customerId, type, amount, item: String(item).slice(0, 80), at: now() };
      data.entries.push(entry);
      const goods = type === 'credit' ? parseItem(entry.item) : null;
      if (goods) data.prices[`${goods.name}|${goods.unit}`] = { per: amount / goods.qty, at: entry.at };
      persist();
      return entry;
    },

    // Returns false if removing the entry would leave a negative balance.
    remove(entryId) {
      const entry = data.entries.find((e) => e.id === entryId);
      if (!entry) return false;
      if (entry.type === 'credit' && balance(entry.customerId) < entry.amount) return false;
      data.entries = data.entries.filter((e) => e !== entry);
      persist();
      return true;
    },

    findDuplicate({ customerId, type, amount }) {
      return data.entries.find(
        (e) => e.customerId === customerId && e.type === type && e.amount === amount
          && now() - e.at < DUPLICATE_WINDOW_MS,
      );
    },

    // Takes a name, or { name, phone, opening, spellings }. Returns an existing customer of
    // the same name rather than making a second one, and null if the name is empty.
    addCustomer(input) {
      const fields = typeof input === 'object' && input !== null ? input : { name: input };
      const name = cleanName(fields.name);
      if (!name) return null;
      const existing = findByName(name);
      if (existing) return existing;
      const added = makeCustomer({
        id: `customer-${data.nextId++}`, name,
        phone: cleanPhone(fields.phone) || '',
        opening: isWhole(fields.opening) ? fields.opening : 0,
        spellings: splitSpellings(fields.spellings),
        since: now(),
        limit: isWhole(fields.limit) ? fields.limit : 0,
      });
      data.customers.push(added);
      persist();
      return added;
    },

    updateCustomer(id, fields) {
      const index = data.customers.findIndex((c) => c.id === id);
      const name = cleanName(fields.name);
      if (index < 0 || !name) return null;
      const old = data.customers[index];
      const updated = makeCustomer({
        id, name, opening: old.opening, since: old.since, remindedAt: old.remindedAt,
        limit: fields.limit === undefined ? old.limit : (isWhole(fields.limit) ? fields.limit : 0),
        phone: fields.phone === undefined ? old.phone : cleanPhone(fields.phone) || '',
        spellings: fields.spellings === undefined ? old.spellings : splitSpellings(fields.spellings),
      });
      data.customers[index] = updated;
      persist();
      return updated;
    },

    // Only a settled customer can be removed, so no money owed is ever lost.
    removeCustomer(id) {
      if (!customer(id) || balance(id) !== 0) return false;
      data.customers = data.customers.filter((c) => c.id !== id);
      data.entries = data.entries.filter((e) => e.customerId !== id);
      persist();
      return true;
    },

    exportData: () => ({ format: BACKUP_FORMAT, version: 1, exportedAt: new Date(now()).toISOString(), ...structuredClone(data) }),

    importData(raw) {
      const clean = sanitize(raw, now());
      if (!clean) return false;
      data = clean;
      persist();
      return true;
    },

    reset(samples = true) {
      data = fresh(samples, now());
      persist();
    },
  };
}
