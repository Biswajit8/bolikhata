// The conversation: what the product says, asks and saves at each step.
// It knows nothing about the page or the microphone, so it can be tested on its own.
import { parseCommand, parseReply, pickCandidate, parseAmountReply, isValidAmount, tokenize, findIntent } from './parser.js';
import { t } from './i18n.js';

export const LIMITS = {
  listenMs: 6000, answerMs: 10000, graceMs: 20000, undoMs: 10000, largeAmount: 2000, minConfidence: 0.6,
  handsFreeIdleMs: 60000,
};

// Questions that must be answered by a tap, even in hands-free mode: a large amount (a
// misheard number must not slip through) and picking or typing a customer's name.
// Sending a reminder is always a tap: it opens WhatsApp, which phones only allow from a tap.
const TAP_ONLY = ['large', 'unknown', 'newName', 'remind', 'remindAll'];

// Keys into i18n.js. Each reply is shown and spoken in the shopkeeper's chosen language.
const MIC_PROBLEMS = {
  unsupported: 'mic.unsupported',
  offline: 'mic.offline',
  network: 'mic.offline',
  'not-allowed': 'mic.notAllowed',
  'service-not-allowed': 'mic.blocked',
  'audio-capture': 'mic.noMic',
  'language-not-supported': 'mic.language',
};

const YES_NO_STEPS = ['confirm', 'duplicate', 'newConfirm'];

const english = (language, key, params) => t('en', key, params);

export function createFlow({
  ledger, voice, onChange = () => {}, timers = globalThis, isOnline = () => true,
  translate = english, shopName = () => 'BoliKhata',
}) {
  const state = {
    screen: 'home', status: 'Ready', language: 'bn-IN', transcript: '', reply: '',
    prompt: null, saved: null, manual: null, customerId: null, failures: 0,
    handsFree: false, idleMs: 0,
  };
  let turn = 0; // Bumped to make late microphone and speech callbacks harmless.
  let promptTimers = [];
  let undoTimer = null;
  let promptId = 0;

  const emit = () => onChange(state);
  const nameOf = (id) => ledger.customer(id).name;

  function clearPromptTimers() {
    promptTimers.forEach((t) => timers.clearTimeout(t));
    promptTimers = [];
  }

  function interrupt() {
    turn += 1;
    voice.stop();
  }

  function closePrompt() {
    clearPromptTimers();
    state.prompt = null;
  }

  // Show a reply, speak it, and run "after" only once speech has finished.
  // English goes along too, for phones that have no voice for the chosen language.
  // In hands-free mode, a finished turn goes straight back to listening for the next entry.
  async function say(key, params = {}, after = null) {
    const mine = turn;
    const text = translate(state.language, key, params);
    state.reply = text;
    emit();
    await voice.speak(text, { lang: state.language, fallback: t('en', key, params) });
    if (mine !== turn) return undefined;
    if (after) return after();
    if (state.handsFree && !state.prompt && state.screen === 'home') return hear(LIMITS.listenMs);
    return undefined;
  }

  function ask(step, draft, key, params = {}, { listen = false, source } = {}) {
    closePrompt();
    state.prompt = { id: ++promptId, step, draft };
    state.screen = 'home';
    state.status = 'Check';
    if (['confirm', 'duplicate', 'large', 'newConfirm'].includes(step)) {
      // Listening itself stops after answerMs; the buttons stay for graceMs more.
      const total = LIMITS.answerMs + LIMITS.graceMs;
      promptTimers.push(timers.setTimeout(() => cancel('timeout'), total));
    }
    const hearAnswer = (listen && source === 'voice') || (state.handsFree && !TAP_ONLY.includes(step));
    return say(key, params, hearAnswer ? () => hear(LIMITS.answerMs) : null);
  }

  function cancel(key = 'notSaved') {
    interrupt();
    closePrompt();
    state.status = 'Ready';
    return say(key);
  }

  // Opened by a tap, the form appears silently. Opened because voice failed, it says why.
  function openManual(reasonKey = '', draft = {}, params = {}) {
    interrupt();
    state.handsFree = false;
    closePrompt();
    state.failures = 0;
    state.status = 'Ready';
    state.screen = 'manual';
    state.customerId = null;
    state.manual = {
      id: ++promptId, reason: reasonKey ? translate(state.language, reasonKey, params) : '',
      type: draft.type === 'payment' ? 'payment' : 'credit',
      customerId: draft.customerId ?? (draft.matches?.length === 1 ? draft.matches[0] : ''),
      amount: draft.amount ?? '',
      item: draft.item ?? '',
    };
    if (reasonKey) return say(reasonKey, params);
    state.reply = '';
    emit();
    return undefined;
  }

  // Two failed attempts in a row open the form, keeping whatever was understood.
  function fail(key, draft = {}, step = undefined) {
    state.failures += 1;
    if (state.failures >= 2) return openManual('toForm', draft, { message: { key } });
    if (step) return ask(step, draft, key);
    closePrompt();
    state.status = 'Ready';
    return say(key);
  }

  function advance(draft) {
    if (!draft.type) {
      return ask('intent', draft, draft.both ? 'creditOrPayment' : 'intent', {},
        { listen: true, source: draft.source });
    }
    // "Sabko yaad dilao", or "yaad dilao" with no name: everyone due today.
    if (draft.type === 'remind' && !draft.customerId && !draft.matches.length && (draft.all || !draft.guess)) {
      return remindAll();
    }
    if (!draft.customerId) {
      if (draft.matches.length > 1) {
        const names = draft.matches.map(nameOf);
        return ask('who', draft, 'whichOne', { names }, { listen: true, source: draft.source });
      }
      if (draft.matches.length === 0) return ask('unknown', draft, 'unknown');
      draft.customerId = draft.matches[0];
    }
    state.failures = 0;
    if (draft.type === 'remind') return remindOne(draft.customerId);
    const name = nameOf(draft.customerId);
    const due = ledger.balance(draft.customerId);
    if (draft.type === 'balance') {
      closePrompt();
      state.status = 'Ready';
      state.customerId = draft.customerId;
      return say('owes', { name, amount: due });
    }
    if (draft.amount == null) {
      // Same goods as before ("rice 3 kilo" after "rice 2 kilo" for 120): offer last time's price.
      const price = draft.type === 'credit' ? ledger.priceFor(draft.item) : null;
      if (price) {
        return ask('amount', { ...draft, suggested: price.total }, 'amountSuggest',
          { item: draft.item, amount: price.total }, { listen: true, source: draft.source });
      }
      return ask('amount', draft, 'amount');
    }
    if (draft.type === 'payment' && draft.amount > due) {
      return ask('amount', { ...draft, amount: null }, 'onlyDue', { due });
    }
    const { limit } = ledger.customer(draft.customerId);
    const overLimit = draft.type === 'credit' && limit > 0 && due + draft.amount > limit;
    const question = draft.type === 'credit' ? (overLimit ? 'confirmOverLimit' : 'confirmCredit') : 'confirmPayment';
    return ask('confirm', draft, question, { name, amount: draft.amount, limit }, { listen: true, source: draft.source });
  }

  // Large and duplicate checks run after the first YES (or after Save on the form).
  function commit(draft) {
    interrupt();
    if (draft.type === 'payment' && draft.amount > ledger.balance(draft.customerId)) {
      return advance(draft);
    }
    if (draft.amount > LIMITS.largeAmount && !draft.largeOk) return ask('large', draft, 'large');
    if (!draft.duplicateOk && ledger.findDuplicate(draft)) {
      return ask('duplicate', draft, 'duplicate', {}, { listen: true, source: draft.source });
    }
    const entry = ledger.add({
      customerId: draft.customerId, type: draft.type, amount: draft.amount, item: draft.item,
    });
    closePrompt();
    timers.clearTimeout(undoTimer);
    const due = ledger.balance(draft.customerId);
    const receipt = draft.type === 'credit' ? 'receiptCredit' : 'receiptPayment';
    state.saved = {
      entryId: entry.id,
      customerId: entry.customerId,
      receipt: translate(state.language, receipt, {
        shop: shopName(), amount: entry.amount, name: nameOf(entry.customerId), due,
      }),
    };
    undoTimer = timers.setTimeout(() => {
      state.saved = null;
      if (state.status === 'Saved') state.status = 'Ready';
      emit();
    }, LIMITS.undoMs);
    state.status = 'Saved';
    state.screen = 'home';
    state.customerId = draft.customerId;
    state.failures = 0;
    return say('saved', { name: nameOf(draft.customerId), due });
  }

  function startCommand(text, source) {
    state.customerId = null;
    const parsed = parseCommand(text, ledger.customers());
    const draft = {
      type: parsed.intent === 'both' ? null : parsed.intent,
      both: parsed.intent === 'both',
      matches: parsed.matches, amount: parsed.amount, item: parsed.item, guess: parsed.guess, all: parsed.all, source,
    };
    if (parsed.intent === null) {
      if (parsed.matches.length === 1) draft.customerId = parsed.matches[0];
      return fail('intent', draft, 'intent');
    }
    state.failures = 0;
    closePrompt();
    if (parsed.intent === 'summary') return summary();
    return advance(draft);
  }

  // Reminders. The shopkeeper's tap on Send opens WhatsApp with the message ready;
  // reminderSent() then records it and, for "everyone", moves on to the next customer.
  function remindOne(customerId) {
    state.customerId = customerId;
    const due = ledger.balance(customerId);
    if (due <= 0) {
      closePrompt();
      state.status = 'Ready';
      return say('nothingDue', { name: nameOf(customerId) });
    }
    return ask('remind', { customerId }, 'remindOne', { name: nameOf(customerId), due });
  }

  function remindAll() {
    const queue = ledger.toRemind(20).map((c) => c.id);
    if (!queue.length) {
      closePrompt();
      state.status = 'Ready';
      return say('nobodyToRemind');
    }
    return nextReminder({ queue, index: 0, sent: 0 });
  }

  function nextReminder(draft) {
    if (draft.index >= draft.queue.length) {
      closePrompt();
      state.status = 'Ready';
      return say('remindDone', { count: draft.sent });
    }
    const id = draft.queue[draft.index];
    state.customerId = id;
    const next = {
      key: 'remindNext',
      params: { index: draft.index + 1, count: draft.queue.length, name: nameOf(id), due: ledger.balance(id) },
    };
    return draft.index === 0 && !draft.sent
      ? ask('remindAll', draft, 'remindFirst', { count: draft.queue.length, next })
      : ask('remindAll', draft, 'remindNext', next.params);
  }

  function stopReminders() {
    const sent = state.prompt?.draft.sent ?? 0;
    interrupt();
    closePrompt();
    state.status = 'Ready';
    return say('remindStopped', { count: sent });
  }

  // "Aaj ka hisaab": today's credit and collections, the total due, and who to ask first.
  function summary() {
    state.status = 'Ready';
    const { creditToday, paidToday, due } = ledger.totals();
    const first = ledger.toRemind(3).map((c) => nameOf(c.id));
    const remind = first.length ? { key: 'summaryRemind', params: { names: first.join(', ') } } : '';
    return say('summary', { credit: creditToday, paid: paidToday, due, remind });
  }

  function answerYesNo(text) {
    const { step, draft } = state.prompt;
    const reply = parseReply(text);
    if (reply.answer === 'yes') return answer(true);
    if (reply.answer === 'no') {
      if (step === 'confirm' && reply.amount != null) {
        interrupt();
        return advance({ ...draft, amount: reply.amount, largeOk: false, duplicateOk: false });
      }
      return answer(false);
    }
    return misheard();
  }

  // Not understood: stop listening and leave the buttons up for 20 more seconds.
  function misheard() {
    interrupt();
    clearPromptTimers();
    promptTimers.push(timers.setTimeout(() => cancel('timeout'), LIMITS.graceMs));
    state.status = 'Check';
    return say('tapAnswer');
  }

  function answer(yes) {
    if (!state.prompt) return undefined;
    const { step, draft } = state.prompt;
    if (!yes) return cancel();
    if (step === 'confirm') return commit(draft);
    if (step === 'duplicate') return commit({ ...draft, duplicateOk: true });
    if (step === 'large') return commit({ ...draft, largeOk: true });
    if (step === 'newConfirm') {
      interrupt();
      const added = ledger.addCustomer(draft.newName);
      return advance({ ...withoutGuess(draft), customerId: added.id, matches: [added.id] });
    }
    return undefined;
  }

  function chooseType(type) {
    if (state.prompt?.step !== 'intent') return undefined;
    interrupt();
    return advance({ ...state.prompt.draft, type, both: false });
  }

  // An unknown name was left in the item ("gopal sen 80 udhaar" gives item "gopal sen").
  // Once the shopkeeper says who it is, those words are the name, not the item.
  function withoutGuess(draft) {
    const { item = '', guess = '' } = draft;
    if (!guess || !item.startsWith(guess)) return draft;
    return { ...draft, item: item.slice(guess.length).trim() };
  }

  function chooseCustomer(customerId) {
    const step = state.prompt?.step;
    if (!['who', 'unknown'].includes(step)) return undefined;
    interrupt();
    const draft = step === 'unknown' ? withoutGuess(state.prompt.draft) : state.prompt.draft;
    return advance({ ...draft, customerId, matches: [customerId] });
  }

  function enterAmount(value) {
    if (state.prompt?.step !== 'amount') return undefined;
    const amount = Number(value);
    if (!isValidAmount(amount)) return say('amount');
    interrupt();
    return advance({ ...state.prompt.draft, amount });
  }

  function startNewCustomer() {
    if (state.prompt?.step !== 'unknown') return undefined;
    return ask('newName', state.prompt.draft, 'typeName');
  }

  function proposeCustomer(name) {
    if (state.prompt?.step !== 'newName') return undefined;
    const newName = String(name).trim();
    if (!newName) return say('typeName');
    return ask('newConfirm', { ...state.prompt.draft, newName }, 'addNewQ', { name: newName });
  }

  // Every transcript, spoken or typed, comes through here.
  function handleText(text, { confidence = 0, source = 'test' } = {}) {
    interrupt();
    state.transcript = text;
    state.screen = 'home';
    const step = state.prompt?.step;
    // Confidence 0 means the browser did not report it, so we carry on and rely on YES.
    const doubtful = confidence > 0 && confidence < LIMITS.minConfidence;
    const empty = !tokenize(text).length;
    if (empty || doubtful) {
      if (YES_NO_STEPS.includes(step)) return misheard();
      return fail(empty ? 'silence' : 'unclear', state.prompt?.draft, step);
    }
    // A typed full command replaces a pending question. Spoken answers never do.
    const isCommand = findIntent(tokenize(text)) !== null
      && parseCommand(text, ledger.customers()).matches.length > 0;
    const replaces = isCommand && (source === 'test' || !YES_NO_STEPS.includes(step));
    if (!step || replaces) return startCommand(text, source);

    const { draft } = state.prompt;
    if (YES_NO_STEPS.includes(step)) return answerYesNo(text);
    if (step === 'large') return parseReply(text).answer === 'no' ? cancel() : say('large');
    if (step === 'remind' || step === 'remindAll') {
      if (parseReply(text).answer === 'no') return step === 'remind' ? cancel('remindCancelled') : stopReminders();
      return say('tapSend');
    }
    if (step === 'intent') {
      const type = findIntent(tokenize(text));
      return type && type !== 'both' ? chooseType(type) : fail('intent', draft, 'intent');
    }
    if (step === 'who') {
      const id = pickCandidate(text, draft.matches.map((m) => ledger.customer(m)));
      return id ? chooseCustomer(id) : fail('tapRightName', draft, 'who');
    }
    if (step === 'amount') {
      const amount = parseAmountReply(text);
      if (amount == null && draft.suggested && parseReply(text).answer === 'yes') return enterAmount(draft.suggested);
      return amount != null ? enterAmount(amount) : fail('amount', draft, 'amount');
    }
    return startCommand(text, source);
  }

  // For a new command, use the first guess that has both an action and a known customer.
  // Answers to a question (such as YES) always use the top guess only.
  function bestGuess({ text, alternatives = [] }) {
    if (state.prompt) return text;
    const understood = (guess) => {
      const { intent, matches } = parseCommand(guess, ledger.customers());
      return intent !== null && matches.length > 0;
    };
    return [text, ...alternatives].find(understood) ?? text;
  }

  async function hear(duration) {
    const mine = ++turn;
    state.status = 'Listening';
    state.transcript = '';
    emit();
    try {
      const heard = await voice.listen(state.language, duration, (partial) => {
        if (mine !== turn) return;
        state.transcript = partial;
        emit();
      });
      if (mine !== turn) return undefined;
      state.idleMs = 0;
      return handleText(bestGuess(heard), { confidence: heard.confidence, source: 'voice' });
    } catch (error) {
      if (mine !== turn || error.code === 'aborted') return undefined;
      const draft = state.prompt?.draft;
      if (MIC_PROBLEMS[error.code]) {
        state.handsFree = false;
        return openManual(MIC_PROBLEMS[error.code], draft);
      }
      // Hands-free and nobody speaking: keep listening quietly, and pause after a minute.
      if (state.handsFree && !state.prompt && error.code === 'no-speech') {
        state.idleMs += duration;
        if (state.idleMs < LIMITS.handsFreeIdleMs) return hear(duration);
        state.handsFree = false;
        state.status = 'Ready';
        return say('handsFreeOff');
      }
      if (YES_NO_STEPS.includes(state.prompt?.step)) return misheard();
      state.status = state.prompt ? 'Check' : 'Ready';
      return fail('silence', draft, state.prompt?.step);
    }
  }

  return {
    state,
    answer, chooseType, chooseCustomer, enterAmount, startNewCustomer, proposeCustomer,
    handleText, openManual, cancel,

    // Hands-free: the microphone reopens after every reply until switched off,
    // or until a minute passes with nobody speaking.
    setHandsFree(on) {
      interrupt();
      closePrompt();
      state.handsFree = Boolean(on) && voice.supported && isOnline();
      state.idleMs = 0;
      state.status = 'Ready';
      if (!on) return say('handsFreeOff');
      if (!voice.supported) return openManual('mic.unsupported');
      if (!isOnline()) return openManual('mic.offline');
      voice.beep();
      return say('handsFreeOn');
    },

    remindAll() {
      interrupt();
      closePrompt();
      state.screen = 'home';
      return remindAll();
    },

    // Called when Send was tapped and WhatsApp (or SMS) opened with the reminder.
    reminderSent() {
      const step = state.prompt?.step;
      if (step !== 'remind' && step !== 'remindAll') return undefined;
      const { draft } = state.prompt;
      const id = step === 'remind' ? draft.customerId : draft.queue[draft.index];
      ledger.markReminded(id);
      interrupt();
      if (step === 'remindAll') return nextReminder({ ...draft, index: draft.index + 1, sent: draft.sent + 1 });
      closePrompt();
      state.status = 'Ready';
      return say('reminderOpened', { name: nameOf(id) });
    },

    skipReminder() {
      if (state.prompt?.step !== 'remindAll') return undefined;
      interrupt();
      const { draft } = state.prompt;
      return nextReminder({ ...draft, index: draft.index + 1 });
    },

    stopReminders() {
      if (state.prompt?.step !== 'remindAll') return undefined;
      return stopReminders();
    },

    summary() {
      interrupt();
      closePrompt();
      state.screen = 'home';
      return summary();
    },

    tapMic() {
      // "Tap to stop" means "I have finished": the pending listen then handles the words.
      if (state.status === 'Listening') return voice.finish();
      interrupt();
      const draft = state.prompt?.draft;
      if (!voice.supported) return openManual(MIC_PROBLEMS.unsupported, draft);
      if (!isOnline()) return openManual(MIC_PROBLEMS.offline, draft);
      voice.beep();
      return hear(state.prompt ? LIMITS.answerMs : LIMITS.listenMs);
    },

    saveManual({ type, customerId, amount, item }) {
      const value = Number(amount);
      const due = ledger.balance(customerId);
      const invalid = !ledger.customer(customerId) ? 'chooseCustomer'
        : !isValidAmount(value) ? 'wholeAmount'
          : type === 'payment' && value > due ? 'onlyDue' : '';
      if (invalid) {
        state.manual = { id: ++promptId, reason: translate(state.language, invalid, { due }), type, customerId, amount, item };
        return say(invalid, { due });
      }
      return commit({ type, customerId, amount: value, item: String(item).trim(), source: 'form' });
    },

    undo() {
      if (!state.saved) return undefined;
      interrupt();
      closePrompt();
      timers.clearTimeout(undoTimer);
      const removed = ledger.remove(state.saved.entryId);
      state.saved = null;
      state.status = 'Ready';
      return say(removed ? 'undone' : 'cannotUndo');
    },

    // customerId: undefined keeps the current one, null clears it.
    show(screen, customerId) {
      interrupt();
      if (state.prompt) state.reply = translate(state.language, 'notSaved');
      else if (state.screen === 'manual') state.reply = '';
      closePrompt();
      if (screen !== 'home') state.handsFree = false;
      state.screen = screen;
      if (customerId !== undefined) state.customerId = customerId;
      state.status = 'Ready';
      emit();
    },

    setLanguage(language) {
      interrupt();
      state.language = language;
      state.status = state.prompt ? 'Check' : 'Ready';
      emit();
    },

    // Load the sample customers (or an empty book) and go back to a clean home screen.
    reset(samples = true) {
      interrupt();
      closePrompt();
      timers.clearTimeout(undoTimer);
      ledger.reset(samples);
      Object.assign(state, {
        screen: 'home', status: 'Ready', transcript: '', reply: translate(state.language, samples ? 'samplesLoaded' : 'erased'),
        saved: null, manual: null, customerId: null, failures: 0,
      });
      emit();
    },

    // Clear the reply and anything pending, e.g. after a backup is restored.
    clear() {
      interrupt();
      closePrompt();
      timers.clearTimeout(undoTimer);
      Object.assign(state, { status: 'Ready', transcript: '', reply: '', saved: null, manual: null, failures: 0 });
      emit();
    },
  };
}
