// The credit book. Data stays on this device (localStorage), with an in-memory fallback.
import { SEED_CUSTOMERS, aliasesFor } from './lexicon.js';

const KEY = 'bolikhata.v1';
export const DUPLICATE_WINDOW_MS = 60000;
export const BACKUP_FORMAT = 'bolikhata-backup';

const fresh = (samples = true) => ({ customers: samples ? structuredClone(SEED_CUSTOMERS) : [], entries: [], nextId: 1 });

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

function makeCustomer({ id, name, phone = '', opening = 0, spellings = [] }) {
  return { id, name, phone, opening, spellings, ...aliasesFor(name, spellings) };
}

const isWhole = (n) => Number.isInteger(n) && n >= 0;

// Accepts saved data or a backup file. Returns clean data, or null if it cannot be trusted.
export function sanitize(raw) {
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
  return { customers, entries, nextId };
}

export function createLedger(storage, now = () => Date.now()) {
  let data = fresh();
  try {
    const saved = sanitize(JSON.parse(storage?.getItem(KEY)));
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

    add({ customerId, type, amount, item = '' }) {
      if (!customer(customerId)) throw new Error('Unknown customer');
      if (type !== 'credit' && type !== 'payment') throw new Error('Unknown entry type');
      if (!Number.isInteger(amount) || amount <= 0) throw new Error('Bad amount');
      if (type === 'payment' && amount > balance(customerId)) throw new Error('Overpayment');
      const entry = { id: data.nextId++, customerId, type, amount, item: String(item).slice(0, 80), at: now() };
      data.entries.push(entry);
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
        id, name, opening: old.opening,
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
      const clean = sanitize(raw);
      if (!clean) return false;
      data = clean;
      persist();
      return true;
    },

    reset(samples = true) {
      data = fresh(samples);
      persist();
    },
  };
}
