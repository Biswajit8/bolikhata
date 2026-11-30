// The credit book. Data stays on this device (localStorage), with an in-memory fallback.
import { SEED_CUSTOMERS } from './lexicon.js';

const KEY = 'bolikhata.v1';
export const DUPLICATE_WINDOW_MS = 60000;

const fresh = () => ({ customers: structuredClone(SEED_CUSTOMERS), entries: [], nextId: 1 });

const looksValid = (data) => Array.isArray(data?.customers) && Array.isArray(data?.entries);

export function createLedger(storage, now = () => Date.now()) {
  let data = fresh();
  try {
    const saved = JSON.parse(storage?.getItem(KEY));
    if (looksValid(saved)) data = saved;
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

  const balance = (id) =>
    data.entries
      .filter((e) => e.customerId === id)
      .reduce((sum, e) => sum + (e.type === 'credit' ? e.amount : -e.amount), customer(id)?.opening ?? 0);

  return {
    customers: () => data.customers,
    customer,
    balance,
    entries: (id) => data.entries.filter((e) => e.customerId === id).reverse(),
    recent: (count = 5) => data.entries.slice(-count).reverse(),

    add({ customerId, type, amount, item = '' }) {
      if (!customer(customerId)) throw new Error('Unknown customer');
      if (type !== 'credit' && type !== 'payment') throw new Error('Unknown entry type');
      if (!Number.isInteger(amount) || amount <= 0) throw new Error('Bad amount');
      if (type === 'payment' && amount > balance(customerId)) throw new Error('Overpayment');
      const entry = { id: data.nextId++, customerId, type, amount, item, at: now() };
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

    addCustomer(rawName) {
      const name = String(rawName).trim().replace(/\s+/g, ' ')
        .replace(/(^|\s)(\p{Ll})/gu, (_, gap, letter) => gap + letter.toUpperCase());
      if (!name) return null;
      const lower = name.toLowerCase();
      const existing = data.customers.find((c) => c.name.toLowerCase() === lower);
      if (existing) return existing;
      const [first, ...rest] = lower.split(' ');
      const added = {
        id: `customer-${data.nextId++}`, name, opening: 0,
        full: rest.length ? [lower] : [], first: [first], last: rest.slice(-1),
      };
      data.customers.push(added);
      persist();
      return added;
    },

    reset() {
      data = fresh();
      persist();
    },
  };
}
