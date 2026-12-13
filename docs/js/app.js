// Wires the page, the ledger, the voice engine and the conversation together.
import { createLedger, cleanName, cleanPhone } from './ledger.js';
import { createFlow } from './flow.js';
import { createVoice } from './speech.js';
import { createView, confirmDialog, toast } from './ui.js';
import { qrSvg } from './qr.js';
import { isUpiId, upiLink, encodeStatement, whatsappLink } from './share.js';
import { t, LANGUAGES, amount } from './i18n.js';
import { monthReport } from './report.js';

const $ = (id) => document.getElementById(id);
const SETTINGS_KEY = 'bolikhata.settings';
const OLD_LANGUAGE_KEY = 'bolikhata.language';

function safeStorage() {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

const storage = safeStorage();

function loadSettings() {
  const defaults = { shopName: '', language: 'hi-IN', onboarded: false, upiId: '' };
  try {
    const saved = JSON.parse(storage?.getItem(SETTINGS_KEY));
    if (saved && typeof saved === 'object') return { ...defaults, ...saved };
    // First visit since settings existed: keep the old language, and skip the welcome
    // screen for anyone who already has a book on this phone.
    return {
      ...defaults,
      language: storage?.getItem(OLD_LANGUAGE_KEY) || defaults.language,
      onboarded: Boolean(storage?.getItem('bolikhata.v1')),
    };
  } catch {
    return defaults;
  }
}

const settings = loadSettings();
if (!LANGUAGES[settings.language]) settings.language = 'hi-IN';
const saveSettings = () => {
  try {
    storage?.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Not remembered between visits.
  }
};

const ledger = createLedger(storage);
const voice = createVoice(window);
const shop = () => settings.shopName || t(settings.language, 'defaultShop');
let flow = null;
const view = createView({ ledger, getFlow: () => flow, getShop: () => settings.shopName, onDeleteEntry: deleteEntry });
const render = (state) => view.render(state);
const tr = (key, params) => t(flow.state.language, key, params);
flow = createFlow({
  ledger, voice, onChange: render, translate: t, shopName: shop,
});
flow.state.language = settings.language;
if (!settings.onboarded) flow.state.screen = 'welcome';

const rerender = () => render(flow.state);
const ask = (key, params, okKey, danger = false) => confirmDialog(tr(key, params), tr(okKey), tr('cancel'), { danger });

// Navigation
document.querySelectorAll('[data-tab], [data-go]').forEach((b) => {
  b.addEventListener('click', () => {
    const screen = b.dataset.tab ?? b.dataset.go;
    if (screen === 'more') {
      $('shop-name').value = settings.shopName;
      $('upi-id').value = settings.upiId;
    }
    flow.show(screen);
  });
});
document.querySelectorAll('[data-lang]').forEach((b) => {
  b.addEventListener('click', () => {
    settings.language = b.dataset.lang;
    saveSettings();
    flow.setLanguage(b.dataset.lang);
  });
});

// Khata
// Wispr Flow types the dictated command into this box; Enter or the button sends it.
$('command-form').onsubmit = (event) => {
  event.preventDefault();
  const input = $('command');
  if (input.value.trim()) flow.handleText(input.value);
  input.value = '';
};
$('undo').onclick = () => flow.undo();
$('open-manual').onclick = () => flow.openManual();
$('view-customer').onclick = () => flow.show('customer');
$('today-summary').onclick = () => flow.summary();
// A reminder sent from a customer's page counts too: they are not suggested again for two days.
for (const id of ['remind-whatsapp', 'remind-sms']) {
  $(id).addEventListener('click', () => setTimeout(() => { ledger.markReminded(flow.state.customerId); rerender(); }, 300));
}
$('remind-all').onclick = () => {
  flow.remindAll();
  window.scrollTo({ top: 0, behavior: 'smooth' });
};

$('manual-form').onsubmit = (event) => {
  event.preventDefault();
  flow.saveManual(Object.fromEntries(new FormData(event.target)));
};

// Customers
$('search').addEventListener('input', rerender);
$('add-customer').onclick = () => openCustomerForm(null);
$('edit-customer').onclick = () => openCustomerForm(flow.state.customerId);
$('give-credit').onclick = () => flow.openManual('', { type: 'credit', customerId: flow.state.customerId });
$('got-payment').onclick = () => flow.openManual('', { type: 'payment', customerId: flow.state.customerId });

let editing = null;
function openCustomerForm(id) {
  editing = id;
  const person = id ? ledger.customer(id) : null;
  const form = $('customer-form');
  form.reset();
  form.elements.name.value = person?.name ?? '';
  form.elements.phone.value = person?.phone ?? '';
  form.elements.spellings.value = person?.spellings.join(', ') ?? '';
  form.elements.limit.value = person?.limit || '';
  $('opening-field').hidden = Boolean(person);
  $('delete-customer').hidden = !person;
  $('customer-form-error').textContent = '';
  $('customer-form-title').textContent = tr(person ? 'editCustomer' : 'newCustomer');
  flow.show('customerForm', id);
  form.elements.name.focus();
}

$('customer-form-back').onclick = () => (editing ? flow.show('customer', editing) : flow.show('customers'));

$('customer-form').onsubmit = (event) => {
  event.preventDefault();
  const fields = Object.fromEntries(new FormData(event.target));
  const name = cleanName(fields.name);
  const phone = cleanPhone(fields.phone);
  const opening = fields.opening === '' || fields.opening === undefined ? 0 : Number(fields.opening);
  const limit = fields.limit === '' ? 0 : Number(fields.limit);
  const clash = ledger.findByName(name);
  const problem = !name ? 'nameRequired'
    : phone === null ? 'phoneInvalid'
      : !editing && !(Number.isInteger(opening) && opening >= 0 && opening <= 1000000) ? 'openingInvalid'
        : !(Number.isInteger(limit) && limit >= 0 && limit <= 10000000) ? 'limitInvalid'
          : clash && clash.id !== editing ? 'nameExists' : '';
  if (problem) {
    $('customer-form-error').textContent = tr(problem);
    return;
  }
  const saved = editing
    ? ledger.updateCustomer(editing, { name, phone, spellings: fields.spellings, limit })
    : ledger.addCustomer({ name, phone, opening, spellings: fields.spellings, limit });
  toast(tr('customerSaved'));
  flow.show('customer', saved.id);
};

$('delete-customer').onclick = async () => {
  const person = ledger.customer(editing);
  if (!person) return;
  if (ledger.balance(person.id) !== 0) {
    toast(tr('cannotDeleteCustomer'));
    return;
  }
  if (!(await ask('deleteCustomerQ', { name: person.name }, 'delete', true))) return;
  ledger.removeCustomer(person.id);
  toast(tr('customerDeleted'));
  flow.show('customers', null);
};

async function deleteEntry(entry) {
  if (!(await ask('deleteEntryQ', { amount: amount(entry.amount, flow.state.language) }, 'delete', true))) return;
  if (!ledger.remove(entry.id)) {
    toast(tr('cannotDelete'));
    return;
  }
  if (flow.state.saved?.entryId === entry.id) flow.state.saved = null;
  toast(tr('entryDeleted'));
  rerender();
}

// QR sheets: collect a payment by UPI, or hand the customer their statement.
const sheet = $('sheet');
$('sheet-close').onclick = () => sheet.close();
const drawQr = (text, label) => $('sheet-qr').replaceChildren(qrSvg(text, { label }));

function showSheet({ title, text, primary = '', onPrimary = null, link = null, amount = false, upi = false }) {
  $('sheet-upi-field').hidden = !upi;
  $('sheet-error').textContent = '';
  $('sheet-qr').hidden = upi;
  $('sheet-title').textContent = title;
  $('sheet-text').textContent = text;
  $('sheet-primary').textContent = primary;
  $('sheet-primary').hidden = !primary;
  $('sheet-primary').disabled = false;
  $('sheet-primary').onclick = onPrimary;
  $('sheet-link').hidden = !link;
  if (link) Object.assign($('sheet-link'), { textContent: link.label, href: link.href });
  $('sheet-amount-field').hidden = !amount;
  if (!sheet.open) sheet.showModal();
}

$('collect-upi').onclick = () => {
  const person = ledger.customer(flow.state.customerId);
  const due = ledger.balance(person.id);
  // First time: ask for the shop's UPI ID right here, then show the payment QR.
  if (!settings.upiId) {
    $('sheet-upi').value = '';
    showSheet({
      title: tr('collectUpi'), text: '', primary: tr('save'), upi: true,
      onPrimary: () => {
        const value = $('sheet-upi').value.trim();
        if (!isUpiId(value)) {
          $('sheet-error').textContent = tr('upiInvalid');
          return;
        }
        settings.upiId = value;
        saveSettings();
        toast(tr('upiSaved'));
        $('collect-upi').onclick();
      },
    });
    $('sheet-upi').focus();
    return;
  }
  const input = $('sheet-amount');
  input.value = due;
  input.max = due;
  const title = tr('upiScan', { shop: shop() });
  showSheet({
    title, text: tr('upiCheck'), primary: tr('paymentReceived'), amount: true,
    onPrimary: () => {
      sheet.close();
      flow.saveManual({ type: 'payment', customerId: person.id, amount: input.value, item: 'UPI' });
    },
  });
  // The QR follows the amount, so a part payment can be collected too.
  const draw = () => {
    const amount = Number(input.value);
    const valid = Number.isInteger(amount) && amount > 0 && amount <= due;
    $('sheet-primary').disabled = !valid;
    $('sheet-qr').hidden = !valid;
    if (valid) drawQr(upiLink({ upiId: settings.upiId, payee: shop(), amount, note: `BoliKhata ${person.name}` }), title);
  };
  input.oninput = draw;
  draw();
};

$('show-statement').onclick = async () => {
  const person = ledger.customer(flow.state.customerId);
  const code = await encodeStatement({
    shop: shop(), name: person.name, language: flow.state.language, opening: person.opening,
    entries: ledger.entries(person.id).reverse(), balance: ledger.balance(person.id), upiId: settings.upiId, now: Date.now(),
  });
  const url = new URL(`statement.html#${code}`, location.href).href;
  $('sheet-qr').hidden = false;
  drawQr(url, tr('statement'));
  showSheet({
    title: person.name,
    text: tr('statementScan', { name: person.name }),
    link: { label: tr('shareStatement'), href: whatsappLink(person.phone, tr('statementMessage', { shop: shop(), name: person.name, link: url })) },
  });
};

// More: shop, data, demo tools
$('sheet-upi').addEventListener('keydown', (event) => {
  if (event.key === 'Enter') $('sheet-primary').click();
});
// Saved as soon as a valid ID is typed, so leaving the screen straight away does not lose it.
$('upi-id').addEventListener('input', (event) => {
  const value = event.target.value.trim();
  if (isUpiId(value)) {
    settings.upiId = value;
    saveSettings();
  }
});
$('upi-id').addEventListener('change', (event) => {
  const value = event.target.value.trim();
  if (value && !isUpiId(value)) {
    toast(tr('upiInvalid'));
    return;
  }
  settings.upiId = value;
  saveSettings();
  if (value) toast(tr('upiSaved'));
});

$('shop-name').addEventListener('change', (event) => {
  settings.shopName = cleanName(event.target.value);
  event.target.value = settings.shopName;
  saveSettings();
  rerender();
});

// content: text or a Blob.
function download(filename, type, content) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = Object.assign(document.createElement('a'), { href: url, download: filename });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

const stamp = () => new Date().toISOString().slice(0, 10);

// Spreadsheet apps run cells that start with = + - @ as formulas, so text is escaped.
function csvCell(value) {
  let text = String(value);
  if (typeof value === 'string' && /^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

$('export-csv').onclick = () => {
  const running = new Map(ledger.customers().map((c) => [c.id, c.opening]));
  const rows = [['Date', 'Time', 'Customer', 'Phone', 'Type', 'Amount (Rs)', 'Item', 'Balance after (Rs)']];
  for (const e of ledger.allEntries()) {
    const person = ledger.customer(e.customerId);
    const balance = running.get(e.customerId) + (e.type === 'credit' ? e.amount : -e.amount);
    running.set(e.customerId, balance);
    const at = new Date(e.at);
    rows.push([
      at.toLocaleDateString('en-CA'), at.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }),
      person.name, person.phone, e.type === 'credit' ? 'Credit' : 'Payment', e.amount, e.item, balance,
    ]);
  }
  const csv = rows.map((r) => r.map(csvCell).join(',')).join('\r\n');
  download(`bolikhata-entries-${stamp()}.csv`, 'text/csv;charset=utf-8', `﻿${csv}`);
};

// Monthly Excel report, made by Claude on the BoliKhata server. A static host (such as
// GitHub Pages) has no server, so the section stays hidden there.
fetch('api/report').then((r) => (r.ok ? r.json() : null)).then((info) => {
  if (!info?.reports) return;
  $('report-month').value = new Date().toISOString().slice(0, 7);
  $('report-section').hidden = false;
}).catch(() => {});

$('report-form').onsubmit = async (event) => {
  event.preventDefault();
  const month = $('report-month').value;
  if (!month) return;
  const status = $('report-status');
  const button = $('report-make');
  const say = (key, params) => { status.textContent = t(settings.language, key, params); };
  button.disabled = true;
  say('reportWorking');
  try {
    const body = monthReport(ledger, month, { shop: shop(), language: settings.language });
    const reply = await fetch('api/report', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
    });
    if (!reply.ok) {
      const { error } = await reply.json().catch(() => ({}));
      throw new Error(error || `HTTP ${reply.status}`);
    }
    const file = `bolikhata-report-${month}.xlsx`;
    download(file, reply.headers.get('content-type'), await reply.blob());
    say('reportDone', { file });
  } catch (error) {
    say('reportFailed', { reason: navigator.onLine ? error.message : 'offline' });
  } finally {
    button.disabled = false;
  }
};

$('backup').onclick = () => {
  const data = { ...ledger.exportData(), shopName: settings.shopName };
  download(`bolikhata-backup-${stamp()}.json`, 'application/json', JSON.stringify(data, null, 2));
};

$('restore-file').onchange = async (event) => {
  const file = event.target.files[0];
  event.target.value = '';
  if (!file) return;
  let data = null;
  try {
    data = JSON.parse(await file.text());
  } catch {
    // Not JSON: reported below.
  }
  if (!data?.customers || !data?.entries) {
    toast(tr('restoreFailed'));
    return;
  }
  if (!(await ask('restoreQ', {}, 'restore', true))) return;
  if (!ledger.importData(data)) {
    toast(tr('restoreFailed'));
    return;
  }
  if (typeof data.shopName === 'string' && data.shopName) {
    settings.shopName = cleanName(data.shopName);
    saveSettings();
  }
  flow.clear();
  toast(tr('restored'));
  flow.show('home', null);
};

// Sentences for showing the product without dictating. Each runs as if it had been dictated,
// then the Khata screen shows the question; answer it there with the buttons.
const DEMO_SENTENCES = [
  'Ramesh Das rice 2 kilo 120 udhaar', 'Ramesh 50 udhaar', 'Mita 100 jama', 'Sunita udhaar',
  'अब्दुल का कितना बाकी', 'रमेश दास १२० रुपये उधार', 'मीता ने ५० रुपये जमा', 'Abdul ka kitna baaki',
  'Mita 2500 udhaar', 'Gopal Sen 80 udhaar', 'aaj ka hisaab', 'Ramesh Das 200 udhaar', 'Sunita rice 3 kilo udhaar',
  'Abdul ko yaad dilao', 'sabko yaad dilao', 'अब्दुल को याद दिलाओ', 'remind everyone',
];
const runSentence = (text) => {
  flow.handleText(text);
  window.scrollTo({ top: 0, behavior: 'smooth' });
};
$('demo-chips').replaceChildren(...DEMO_SENTENCES.map((text) => Object.assign(document.createElement('button'), {
  type: 'button', textContent: text, onclick: () => runSentence(text),
})));
$('load-samples').onclick = async () => {
  if (await ask('loadSamplesQ', {}, 'loadSamples')) flow.reset(true);
};
$('erase-all').onclick = async () => {
  if (await ask('eraseAllQ', {}, 'eraseAll', true)) flow.reset(false);
};

// Welcome
function start(samples) {
  settings.shopName = cleanName($('welcome-shop').value);
  settings.onboarded = true;
  saveSettings();
  flow.reset(samples);
  flow.clear();
}
$('start-samples').onclick = () => start(true);
$('start-empty').onclick = () => start(false);

// Install as an app, and keep working without a network.
let installPrompt = null;
window.addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault();
  installPrompt = event;
  $('install').hidden = false;
});
$('install').onclick = async () => {
  if (!installPrompt) return;
  installPrompt.prompt();
  await installPrompt.userChoice;
  installPrompt = null;
  $('install').hidden = true;
};
window.addEventListener('appinstalled', () => { $('install').hidden = true; });
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('sw.js').catch(() => {
    // Without the service worker the app still works online.
  });
}

render(flow.state);
