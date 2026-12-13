// Draws the screens from the flow's state. All text is set with textContent, never as HTML.
import { t, rupees as money, amount as count, locale } from './i18n.js';
import { whatsappLink, smsLink } from './share.js';

const $ = (id) => document.getElementById(id);

function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children.filter((c) => c != null));
  return node;
}

const button = (label, onclick, className = '') => el('button', { type: 'button', textContent: label, onclick, className });

const initial = (name) => [...name.trim()][0]?.toUpperCase() ?? '?';


const TAB_OF = { home: 'home', manual: 'home', customers: 'customers', customer: 'customers', customerForm: 'customers', more: 'more' };

export function createView({ ledger, getFlow, getShop, onDeleteEntry }) {
  let shownPrompt = null;
  let shownManual = null;
  let shownLanguage = null;
  let lang = 'bn-IN';
  const tr = (key, params) => t(lang, key, params);
  const rupees = (n) => money(n, lang);
  const digits = (n) => count(n, lang);

  const time = (at) => new Date(at).toLocaleTimeString(locale(lang), { hour: 'numeric', minute: '2-digit' });
  function day(at) {
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    if (at >= start.getTime()) return tr('today');
    if (at >= start.getTime() - 86400000) return tr('yesterday');
    return new Date(at).toLocaleDateString(locale(lang), { day: 'numeric', month: 'short', year: 'numeric' });
  }

  // Words written into the page itself: labels, buttons and placeholders.
  function translatePage() {
    document.documentElement.lang = lang.split('-')[0];
    document.querySelectorAll('[data-i18n]').forEach((node) => { node.textContent = tr(node.dataset.i18n); });
    document.querySelectorAll('[data-i18n-placeholder]').forEach((node) => { node.placeholder = tr(node.dataset.i18nPlaceholder); });
    document.querySelectorAll('[data-i18n-aria]').forEach((node) => { node.ariaLabel = tr(node.dataset.i18nAria); });
  }

  function keypad(flow) {
    let typed = '';
    const display = el('output', { className: 'amount-display', textContent: rupees(0) });
    const press = (key) => {
      typed = key === '⌫' ? typed.slice(0, -1) : (typed + key).replace(/^0+/, '').slice(0, 6);
      display.textContent = rupees(typed || 0);
    };
    // Keys are labelled in the language's digits; what is typed stays plain 0-9.
    const label = (k) => (k === '⌫' ? k : digits(Number(k)));
    const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '⌫', '0'].map((k) => button(label(k), () => press(k), 'key'));
    keys.push(button(tr('ok'), () => flow.enterAmount(typed), 'key primary'));
    return el('div', {}, display, el('div', { className: 'keypad' }, ...keys));
  }

  function promptBody(flow, { step, draft }) {
    const row = (...children) => el('div', { className: 'row' }, ...children);
    const cancel = button(tr('cancel'), () => flow.cancel());
    const pick = (id, className = 'primary') => button(ledger.customer(id).name, () => flow.chooseCustomer(id), className);

    if (['confirm', 'duplicate', 'newConfirm'].includes(step)) {
      return [row(button(tr('yes'), () => flow.answer(true), 'primary big'), button(tr('no'), () => flow.answer(false), 'big'))];
    }
    if (step === 'large') {
      return [row(button(tr('confirmAmount', { amount: digits(draft.amount) }), () => flow.answer(true), 'primary big'), cancel)];
    }
    if (step === 'intent') {
      const types = draft.both ? ['credit', 'payment'] : ['credit', 'payment', 'balance'];
      return [row(...types.map((type) => button(tr(`intent.${type}`), () => flow.chooseType(type), 'primary'))), cancel];
    }
    if (step === 'who') return [row(...draft.matches.map((id) => pick(id))), cancel];
    if (step === 'remind' || step === 'remindAll') {
      const person = ledger.customer(step === 'remind' ? draft.customerId : draft.queue[draft.index]);
      const message = reminderText(person);
      // The tap opens WhatsApp; the app records it a moment later, so the link is not
      // replaced while the browser is still following it.
      const sent = () => setTimeout(() => flow.reminderSent(), 300);
      const send = el('a', {
        className: 'button primary big', textContent: tr('send'), target: '_blank', rel: 'noopener',
        href: whatsappLink(person.phone, message), onclick: sent,
      });
      const sms = el('a', { className: 'button', textContent: tr('sms'), href: smsLink(person.phone, message), onclick: sent });
      const rest = step === 'remind'
        ? [sms, cancel]
        : [sms, button(tr('skip'), () => flow.skipReminder()), button(tr('stop'), () => flow.stopReminders())];
      return [send, row(...rest)];
    }
    if (step === 'amount') {
      // Last time's price for the same goods, one tap away.
      const suggestion = draft.suggested
        ? button(rupees(draft.suggested), () => flow.enterAmount(draft.suggested), 'primary big') : null;
      return [suggestion, keypad(flow), cancel].filter(Boolean);
    }
    if (step === 'unknown') {
      const people = [...ledger.customers()].sort((a, b) => a.name.localeCompare(b.name));
      // Most often the name is new, so adding comes first; a misheard name can be picked below.
      return [
        row(button(tr('addNewCustomer'), () => flow.startNewCustomer(), 'primary'), cancel),
        el('div', { className: 'choices' }, ...people.map((c) => pick(c.id, ''))),
      ];
    }
    // step === 'newName'
    const input = el('input', { value: draft.guess ?? '', maxLength: 40, ariaLabel: tr('name') });
    const form = el('form', {}, input, row(el('button', { textContent: tr('continue'), className: 'primary' }), cancel));
    form.onsubmit = (event) => { event.preventDefault(); flow.proposeCustomer(input.value); };
    return [form];
  }

  // One line of the book. On the home screen it opens the customer; on the customer
  // screen it offers to delete the entry.
  function entryRow(entry, { showName, onTap }) {
    const sign = entry.type === 'credit' ? '+' : '−';
    const person = ledger.customer(entry.customerId);
    const title = showName ? person.name : (entry.item || tr(`intent.${entry.type}`));
    const details = showName
      ? [entry.item, `${day(entry.at)} ${time(entry.at)}`]
      : [entry.item ? tr(`intent.${entry.type}`) : '', time(entry.at)];
    const row = button('', onTap, `entry ${entry.type}`);
    row.append(
      el('span', { className: 'badge', textContent: showName ? initial(person.name) : sign }),
      el('span', { className: 'what' }, el('strong', { textContent: title }), el('small', { textContent: details.filter(Boolean).join(' · ') })),
      el('b', { textContent: `${sign}${rupees(entry.amount)}` }),
    );
    return el('li', {}, row);
  }

  const reminderText = (person) => tr('reminder', {
    shop: getShop() || tr('defaultShop'), name: person.name, due: digits(ledger.balance(person.id)),
  });

  // "34 days · Over limit"
  const owedNote = (info) => [info.days ? tr('daysOwed', { days: info.days }) : tr('today'), info.overLimit ? tr('overLimit') : '']
    .filter(Boolean).join(' · ');

  function remindRow(info, flow) {
    const person = ledger.customer(info.id);
    const row = button('', () => flow.show('customer', info.id), 'person due');
    row.append(
      el('span', { className: 'avatar', textContent: initial(person.name) }),
      el('span', { className: 'who' }, el('strong', { textContent: person.name }), el('small', { textContent: owedNote(info) })),
      el('b', { textContent: rupees(info.due) }),
    );
    const send = el('a', {
      className: 'button', href: whatsappLink(person.phone, reminderText(person)), target: '_blank', rel: 'noopener', textContent: tr('whatsapp'),
      onclick: () => setTimeout(() => { ledger.markReminded(info.id); render(flow.state); }, 300),
    });
    return el('li', { className: 'remind-row' }, row, send);
  }

  function renderHome(state, flow) {
    const totals = ledger.totals();
    $('shop-title').textContent = getShop() || tr('defaultShop');
    $('total-due').textContent = rupees(totals.due);
    $('credit-today').textContent = rupees(totals.creditToday);
    $('paid-today').textContent = rupees(totals.paidToday);

    const listening = state.status === 'Listening';
    $('status').textContent = tr(`status.${state.status}`);
    $('status').dataset.status = state.status;
    $('mic').classList.toggle('listening', listening);
    $('mic-label').textContent = tr(listening ? 'tapToStop' : 'tapToSpeak');
    $('transcript').textContent = state.transcript ? `“${state.transcript}”` : '';
    $('reply-card').hidden = !state.reply;
    $('reply').textContent = state.reply;
    $('hint').hidden = Boolean(state.reply);

    // Rebuild the question only when it changes, so half-typed input is not lost.
    const id = state.prompt?.id ?? null;
    if (id !== shownPrompt) {
      shownPrompt = id;
      $('prompt').replaceChildren(...(state.prompt ? promptBody(flow, state.prompt) : []));
    }

    // A pending question takes the card; the last receipt comes back if it is cancelled.
    $('saved').hidden = !state.saved || Boolean(state.prompt);
    if (state.saved) {
      const phone = ledger.customer(state.saved.customerId)?.phone;
      $('receipt').textContent = state.saved.receipt;
      $('receipt-whatsapp').href = whatsappLink(phone, state.saved.receipt);
      $('receipt-sms').href = smsLink(phone, state.saved.receipt);
    }
    $('view-customer').hidden = !state.customerId || Boolean(state.prompt);

    $('hands-free').setAttribute('aria-pressed', String(state.handsFree));
    const urgent = ledger.toRemind(3);
    $('remind-card').hidden = !urgent.length;
    $('remind-list').replaceChildren(...urgent.map((info) => remindRow(info, flow)));

    const recent = ledger.recent(6);
    $('recent').replaceChildren(...(recent.length
      ? recent.map((e) => entryRow(e, { showName: true, onTap: () => flow.show('customer', e.customerId) }))
      : [el('li', { className: 'empty', textContent: tr('noEntries') })]));
  }

  function renderCustomers(flow) {
    const totals = ledger.totals();
    $('customers-summary').textContent = tr('customersSummary', { count: totals.customers, due: digits(totals.due) });
    // Money owed, split by how old it is.
    const age = ledger.ageing();
    const total = age.recent + age.month + age.old;
    $('ageing').hidden = !total;
    if (total) {
      const parts = [['recent', 'ageRecent'], ['month', 'ageMonth'], ['old', 'ageOld']];
      $('age-bar').replaceChildren(...parts.map(([key]) => {
        const part = el('span', { className: `age-${key}` });
        part.style.width = `${(age[key] / total) * 100}%`;
        return part;
      }));
      $('age-legend').replaceChildren(...parts.map(([key, label]) => el('span', {},
        el('i', { className: `age-${key}` }), tr(label), el('b', { textContent: rupees(age[key]) }))));
    }
    const owing = new Map(ledger.collections().map((info) => [info.id, info]));

    const query = $('search').value.trim().toLowerCase();
    const all = ledger.customers();
    const shown = all
      .filter((c) => !query || c.name.toLowerCase().includes(query) || c.phone.includes(query)
        || c.full.concat(c.first).some((alias) => alias.includes(query)))
      .map((c) => ({ c, due: ledger.balance(c.id), last: ledger.lastEntry(c.id)?.at ?? 0 }))
      .sort((a, b) => b.due - a.due || b.last - a.last || a.c.name.localeCompare(b.c.name));

    if (!shown.length) {
      $('customer-list').replaceChildren(el('li', { className: 'empty', textContent: tr(all.length ? 'noMatch' : 'noCustomers') }));
      return;
    }
    $('customer-list').replaceChildren(...shown.map(({ c, due, last }) => {
      const row = button('', () => flow.show('customer', c.id), `person ${due > 0 ? 'due' : 'clear'}`);
      const sub = owing.has(c.id) ? owedNote(owing.get(c.id)) : [c.phone, last ? day(last) : ''].filter(Boolean).join(' · ');
      row.append(
        el('span', { className: 'avatar', textContent: initial(c.name) }),
        el('span', { className: 'who' }, el('strong', { textContent: c.name }), sub ? el('small', { textContent: sub }) : null),
        el('b', { textContent: due > 0 ? rupees(due) : tr('settled') }),
      );
      return el('li', {}, row);
    }));
  }

  function renderCustomer(state) {
    const person = ledger.customer(state.customerId);
    if (!person) return;
    const due = ledger.balance(person.id);
    $('customer-name').textContent = person.name;
    $('customer-phone').textContent = person.phone ? `+91 ${person.phone.slice(0, 5)} ${person.phone.slice(5)}` : '';
    $('customer-balance').textContent = due > 0 ? rupees(due) : tr('settled');
    $('customer-balance').parentElement.classList.toggle('clear', due <= 0);
    $('got-payment').disabled = due <= 0;
    $('collect-upi').disabled = due <= 0;
    const over = person.limit > 0 && due > person.limit;
    $('customer-limit').textContent = person.limit
      ? [tr('limitOf', { limit: digits(person.limit) }), over ? tr('overLimit') : ''].filter(Boolean).join(' · ') : '';
    $('customer-limit').classList.toggle('over', over);

    const reminder = reminderText(person);
    $('remind-whatsapp').href = whatsappLink(person.phone, reminder);
    $('remind-sms').href = smsLink(person.phone, reminder);
    $('remind-label').hidden = due <= 0;
    $('remind-whatsapp').hidden = due <= 0;
    $('remind-sms').hidden = due <= 0;
    $('call-customer').hidden = !person.phone;
    $('call-customer').href = person.phone ? `tel:+91${person.phone}` : '';
    $('contact-row').hidden = due <= 0 && !person.phone;

    const items = [];
    let lastDay = null;
    for (const entry of ledger.entries(person.id)) {
      const label = day(entry.at);
      if (label !== lastDay) items.push(el('li', { className: 'day', textContent: label }));
      lastDay = label;
      items.push(entryRow(entry, { showName: false, onTap: () => onDeleteEntry(entry) }));
    }
    items.push(el('li', { className: 'opening' }, el('span', { textContent: tr('openingRow') }), el('span', { textContent: rupees(person.opening) })));
    $('customer-entries').replaceChildren(...items);
  }

  function renderManual(state) {
    if (!state.manual || state.manual.id === shownManual) return;
    shownManual = state.manual.id;
    const form = $('manual-form');
    const people = [...ledger.customers()].sort((a, b) => a.name.localeCompare(b.name));
    const options = people.map((c) => el('option', { value: c.id, textContent: c.name }));
    form.elements.customerId.replaceChildren(el('option', { value: '', textContent: tr('choose') }), ...options);
    for (const field of ['type', 'customerId', 'amount', 'item']) form.elements[field].value = state.manual[field];
    $('manual-reason').textContent = state.manual.reason;
  }

  function render(state) {
    const flow = getFlow();
    lang = state.language;
    if (lang !== shownLanguage) {
      shownLanguage = lang;
      translatePage();
      shownPrompt = null; // Rebuild the buttons of an open question in the new language.
      shownManual = null;
    }
    for (const screen of ['welcome', 'home', 'customers', 'customer', 'customerForm', 'manual', 'more']) {
      $(screen).hidden = state.screen !== screen;
    }
    $('tabs').hidden = state.screen === 'welcome';
    document.querySelectorAll('[data-tab]').forEach((tab) => {
      if (tab.dataset.tab === TAB_OF[state.screen]) tab.setAttribute('aria-current', 'page');
      else tab.removeAttribute('aria-current');
    });
    document.querySelectorAll('[data-lang]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.lang === lang));

    renderHome(state, flow);
    if (state.screen === 'customers') renderCustomers(flow);
    if (state.screen === 'customer') renderCustomer(state);
    if (state.screen === 'manual') renderManual(state);
  }

  return { render, tr: (key, params) => tr(key, params) };
}

// A yes/no question in a dialog. Resolves true only if the OK button was pressed.
export function confirmDialog(text, okLabel, cancelLabel, { danger = false } = {}) {
  const dialog = $('confirm');
  $('confirm-text').textContent = text;
  $('confirm-ok').textContent = okLabel;
  $('confirm-cancel').textContent = cancelLabel;
  $('confirm-ok').className = danger ? 'primary credit' : 'primary';
  dialog.returnValue = '';
  dialog.showModal();
  return new Promise((resolve) => {
    dialog.addEventListener('close', () => resolve(dialog.returnValue === 'ok'), { once: true });
  });
}

let toastTimer = null;
export function toast(text) {
  const node = $('toast');
  node.textContent = text;
  node.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { node.hidden = true; }, 2600);
}
