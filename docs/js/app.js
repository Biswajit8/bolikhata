// Wires the page, the ledger, the voice engine and the conversation together.
import { createLedger } from './ledger.js';
import { createFlow } from './flow.js';
import { createVoice } from './speech.js';
import { createView } from './ui.js';

const $ = (id) => document.getElementById(id);
const LANGUAGE_KEY = 'bolikhata.language';

function safeStorage() {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

const storage = safeStorage();
const ledger = createLedger(storage);
const voice = createVoice(window);
let flow = null;
const render = createView(ledger, () => flow);
flow = createFlow({ ledger, voice, onChange: render, isOnline: () => navigator.onLine });

try {
  flow.state.language = storage?.getItem(LANGUAGE_KEY) || flow.state.language;
} catch {
  // Keep the default language.
}

$('mic').onclick = () => flow.tapMic();
$('undo').onclick = () => flow.undo();
$('reset').onclick = () => flow.reset();
$('open-manual').onclick = () => flow.openManual();
$('view-customer').onclick = () => flow.show('customer');
document.querySelectorAll('[data-home]').forEach((b) => { b.onclick = () => flow.show('home'); });
document.querySelectorAll('[data-lang]').forEach((b) => {
  b.onclick = () => {
    flow.setLanguage(b.dataset.lang);
    try {
      storage?.setItem(LANGUAGE_KEY, b.dataset.lang);
    } catch {
      // Not remembered between visits.
    }
  };
});

$('test-form').onsubmit = (event) => {
  event.preventDefault();
  const input = $('test-input');
  const confidence = $('test-noisy').checked ? 0.4 : 1;
  flow.handleText(input.value, { confidence, source: 'test' });
  input.value = '';
};

$('manual-form').onsubmit = (event) => {
  event.preventDefault();
  flow.saveManual(Object.fromEntries(new FormData(event.target)));
};

if (!voice.supported) {
  $('notice').hidden = false;
  $('notice').textContent = 'Voice needs Chrome. You can still use the form or Test input.';
}

render(flow.state);
