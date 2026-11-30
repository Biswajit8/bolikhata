// Draws the screens from the flow's state. All text is set with textContent, never as HTML.
const $ = (id) => document.getElementById(id);

function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children.filter((c) => c != null));
  return node;
}

const button = (label, onclick, className = '') => el('button', { type: 'button', textContent: label, onclick, className });

const time = (at) => new Date(at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });

function keypad(flow) {
  let digits = '';
  const display = el('output', { className: 'amount', textContent: '₹ 0' });
  const press = (key) => {
    digits = key === '⌫' ? digits.slice(0, -1) : (digits + key).replace(/^0+/, '').slice(0, 6);
    display.textContent = `₹ ${digits || 0}`;
  };
  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '⌫', '0'].map((k) => button(k, () => press(k), 'key'));
  keys.push(button('OK', () => flow.enterAmount(digits), 'key primary'));
  return el('div', {}, display, el('div', { className: 'keypad' }, ...keys));
}

function promptBody(flow, ledger, { step, draft }) {
  const row = (...children) => el('div', { className: 'row' }, ...children);
  const cancel = button('Cancel', () => flow.cancel());
  const pick = (id) => button(ledger.customer(id).name, () => flow.chooseCustomer(id), 'primary');

  if (['confirm', 'duplicate', 'newConfirm'].includes(step)) {
    return [row(button('YES', () => flow.answer(true), 'primary big'), button('NO', () => flow.answer(false), 'big'))];
  }
  if (step === 'large') {
    return [row(button(`Confirm ₹${draft.amount}`, () => flow.answer(true), 'primary big'), cancel)];
  }
  if (step === 'intent') {
    const types = draft.both ? ['credit', 'payment'] : ['credit', 'payment', 'balance'];
    const label = (t) => t[0].toUpperCase() + t.slice(1);
    return [row(...types.map((t) => button(label(t), () => flow.chooseType(t), 'primary'))), cancel];
  }
  if (step === 'who') return [row(...draft.matches.map(pick)), cancel];
  if (step === 'amount') return [keypad(flow), cancel];
  if (step === 'unknown') {
    return [
      el('div', { className: 'list' }, ...ledger.customers().map((c) => pick(c.id))),
      row(button('Add new customer', () => flow.startNewCustomer()), cancel),
    ];
  }
  // step === 'newName'
  const input = el('input', { value: draft.guess ?? '', maxLength: 40, ariaLabel: 'Customer name' });
  const form = el('form', {}, input, row(el('button', { textContent: 'Continue', className: 'primary' }), cancel));
  form.onsubmit = (event) => { event.preventDefault(); flow.proposeCustomer(input.value); };
  return [form];
}

function entryRow(entry, ledger, onOpen) {
  const sign = entry.type === 'credit' ? '+' : '−';
  const who = onOpen ? ledger.customer(entry.customerId).name : entry.type;
  const row = button('', onOpen ?? null, `entry ${entry.type}`);
  row.append(
    el('span', {}, el('strong', { textContent: who }), el('small', { textContent: [entry.item, time(entry.at)].filter(Boolean).join(' · ') })),
    el('b', { textContent: `${sign}₹${entry.amount}` }),
  );
  row.disabled = !onOpen;
  return el('li', {}, row);
}

export function createView(ledger, getFlow) {
  let shownPrompt = null;
  let shownManual = null;

  function renderHome(state, flow) {
    $('status').textContent = state.status;
    $('status').dataset.status = state.status;
    $('mic').classList.toggle('listening', state.status === 'Listening');
    $('mic-label').textContent = state.status === 'Listening' ? 'Tap to stop' : 'Tap to speak';
    document.querySelectorAll('[data-lang]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.lang === state.language));
    $('transcript').textContent = state.transcript ? `“${state.transcript}”` : '';
    $('reply-card').hidden = !state.reply;
    $('reply').textContent = state.reply;

    // Rebuild the question only when it changes, so half-typed input is not lost.
    const id = state.prompt?.id ?? null;
    if (id !== shownPrompt) {
      shownPrompt = id;
      $('prompt').replaceChildren(...(state.prompt ? promptBody(flow, ledger, state.prompt) : []));
    }
    $('saved').hidden = !state.saved;
    $('sms').textContent = state.saved?.sms ?? '';
    $('view-customer').hidden = !state.customerId || Boolean(state.prompt);

    const recent = ledger.recent(5);
    $('recent').replaceChildren(...(recent.length
      ? recent.map((e) => entryRow(e, ledger, () => flow.show('customer', e.customerId)))
      : [el('li', { className: 'empty', textContent: 'No entries yet.' })]));
    $('customers').replaceChildren(...ledger.customers().map((c) => button(
      `${c.name} · ₹${ledger.balance(c.id)}`, () => flow.show('customer', c.id),
    )));
  }

  function renderCustomer(state) {
    const person = ledger.customer(state.customerId);
    if (!person) return;
    $('customer-name').textContent = person.name;
    $('customer-balance').textContent = `₹${ledger.balance(person.id)}`;
    const entries = ledger.entries(person.id).map((e) => entryRow(e, ledger));
    entries.push(el('li', { className: 'empty', textContent: `Opening balance ₹${person.opening}` }));
    $('customer-entries').replaceChildren(...entries);
  }

  function renderManual(state) {
    if (!state.manual || state.manual.id === shownManual) return;
    shownManual = state.manual.id;
    const form = $('manual-form');
    const options = ledger.customers().map((c) => el('option', { value: c.id, textContent: c.name }));
    form.elements.customerId.replaceChildren(el('option', { value: '', textContent: 'Choose…' }), ...options);
    for (const field of ['type', 'customerId', 'amount', 'item']) form.elements[field].value = state.manual[field];
    $('manual-reason').textContent = state.manual.reason;
  }

  return function render(state) {
    const flow = getFlow();
    for (const screen of ['home', 'customer', 'manual']) $(screen).hidden = state.screen !== screen;
    renderHome(state, flow);
    if (state.screen === 'customer') renderCustomer(state);
    if (state.screen === 'manual') renderManual(state);
  };
}
