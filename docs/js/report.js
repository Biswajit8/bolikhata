// The month's numbers for the Excel report. Built on the phone; the report server only
// formats them. Phone numbers stay on the phone: the report does not need them.

// "2026-12" -> start and end of that month, in local time.
export function monthRange(month) {
  const [year, index] = month.split('-').map(Number);
  return { start: new Date(year, index - 1, 1).getTime(), end: new Date(year, index, 1).getTime() };
}

const dateOf = (at) => new Date(at).toLocaleDateString('en-CA'); // 2026-12-13

export function monthReport(ledger, month, { shop = '', language = 'en-IN' } = {}) {
  const { start, end } = monthRange(month);
  const all = ledger.allEntries();
  const signed = (e) => (e.type === 'credit' ? e.amount : -e.amount);

  const customers = ledger.customers().map((c) => {
    const mine = all.filter((e) => e.customerId === c.id);
    const before = mine.filter((e) => e.at < start).reduce((s, e) => s + signed(e), c.opening);
    const during = mine.filter((e) => e.at >= start && e.at < end);
    const sum = (type) => during.filter((e) => e.type === type).reduce((s, e) => s + e.amount, 0);
    const credit = sum('credit');
    const paid = sum('payment');
    return { name: c.name, opening: before, credit, paid, closing: before + credit - paid, limit: c.limit || 0 };
  }).filter((c) => c.opening || c.credit || c.paid || c.closing);

  const entries = all
    .filter((e) => e.at >= start && e.at < end)
    .map((e) => ({
      date: dateOf(e.at), customer: ledger.customer(e.customerId)?.name ?? '',
      type: e.type, amount: e.amount, item: e.item || '',
    }));

  const total = (key) => customers.reduce((s, c) => s + c[key], 0);
  return {
    month, shop, language,
    totals: { opening: total('opening'), credit: total('credit'), paid: total('paid'), closing: total('closing') },
    customers,
    entries,
  };
}
