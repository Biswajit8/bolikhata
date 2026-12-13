// A customer's read-only statement, decoded from the link on the customer's own phone.
import { t, rupees, locale, LANGUAGES } from './i18n.js';
import { decodeStatement, upiLink } from './share.js';

const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children.filter((c) => c != null));
  return node;
};

let data = null;
let lang = 'en-IN';

function render() {
  const tr = (key, params) => t(lang, key, params);
  const money = (n) => rupees(n, lang);
  document.documentElement.lang = lang.split('-')[0];
  document.querySelectorAll('[data-lang]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.lang === lang));
  $('stmt-title').textContent = tr('stmtTitle');
  if (!data) {
    $('stmt-broken').textContent = tr('stmtBroken');
    $('stmt-broken').hidden = false;
    return;
  }
  const when = (minutes, options) => new Date(minutes * 60000).toLocaleString(locale(lang), options);
  $('stmt-at').textContent = tr('stmtAt', { shop: data.s, date: new Date(data.t).toLocaleString(locale(lang), { dateStyle: 'medium', timeStyle: 'short' }) });
  $('stmt-name').textContent = data.n;
  $('stmt-due-label').textContent = tr('balanceDue');
  $('stmt-balance').textContent = data.b > 0 ? money(data.b) : tr('settled');
  $('stmt-balance').parentElement.classList.toggle('clear', data.b <= 0);
  $('stmt-note').textContent = tr('stmtNote', { shop: data.s });

  // The shop's UPI ID came with the statement: pay the exact amount from this phone.
  const canPay = data.u && data.b > 0;
  $('stmt-pay').hidden = !canPay;
  if (canPay) {
    $('stmt-pay').textContent = tr('stmtPay', { amount: money(data.b).slice(1) });
    $('stmt-pay').href = upiLink({ upiId: data.u, payee: data.s, amount: data.b, note: `BoliKhata ${data.n}` });
  }

  const rows = [...data.e].reverse().map(([minutes, type, amount, item]) => {
    const sign = type === 'c' ? '+' : '−';
    const kind = tr(type === 'c' ? 'intent.credit' : 'intent.payment');
    return el('li', {}, el('div', { className: `entry ${type === 'c' ? 'credit' : 'payment'}` },
      el('span', { className: 'badge', textContent: sign }),
      el('span', { className: 'what' },
        el('strong', { textContent: item || kind }),
        el('small', { textContent: [item ? kind : '', when(minutes, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })].filter(Boolean).join(' · ') })),
      el('b', { textContent: `${sign}${money(amount)}` })));
  });
  rows.push(el('li', { className: 'opening' }, el('span', { textContent: tr('stmtEarlier') }), el('span', { textContent: money(data.o) })));
  $('stmt-entries').replaceChildren(...rows);
  $('stmt-body').hidden = false;
}

document.querySelectorAll('[data-lang]').forEach((b) => {
  b.addEventListener('click', () => { lang = b.dataset.lang; render(); });
});

// Opening another statement link in the same tab only changes the "#" part: load it afresh.
window.addEventListener('hashchange', () => location.reload());

data = await decodeStatement(location.hash.slice(1));
lang = LANGUAGES[data?.l] ? data.l : 'en-IN';
render();
