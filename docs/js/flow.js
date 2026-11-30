// The conversation: what the product says, asks and saves at each step.
// It knows nothing about the page or the microphone, so it can be tested on its own.
import { parseCommand, parseReply, pickCandidate, parseAmountReply, isValidAmount, tokenize, findIntent } from './parser.js';

export const LIMITS = {
  listenMs: 6000, answerMs: 10000, graceMs: 20000, undoMs: 10000, largeAmount: 2000, minConfidence: 0.6,
};

export const MESSAGES = {
  silence: 'I heard nothing. Tap and try again.',
  unclear: 'Too unclear. Hold the phone closer and repeat.',
  intent: 'Say credit, payment or balance.',
  unknown: 'Customer not found.',
  amount: 'How much?',
  notSaved: 'Not saved. Say it again.',
  timeout: 'Not saved. Time ran out.',
  duplicate: 'Possible duplicate. Add again?',
  large: 'Confirm large amount.',
  tapAnswer: 'Tap YES or NO.',
};

const MIC_PROBLEMS = {
  unsupported: 'Voice is not supported in this browser. Use Chrome, or fill in the form.',
  offline: 'Voice needs internet. Use the form.',
  network: 'Voice needs internet. Use the form.',
  'not-allowed': 'Microphone permission is off. Allow it, or use the form.',
  'service-not-allowed': 'Speech recognition is blocked on this device. Use the form.',
  'audio-capture': 'No microphone found. Use the form.',
  'language-not-supported': 'This language is not available here. Pick another, or use the form.',
};

const YES_NO_STEPS = ['confirm', 'duplicate', 'newConfirm'];

export function createFlow({ ledger, voice, onChange = () => {}, timers = globalThis, isOnline = () => true }) {
  const state = {
    screen: 'home', status: 'Ready', language: 'bn-IN', transcript: '', reply: '',
    prompt: null, saved: null, manual: null, customerId: null, failures: 0,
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
  async function say(text, after) {
    const mine = turn;
    state.reply = text;
    emit();
    await voice.speak(text);
    if (mine === turn && after) after();
  }

  function ask(step, draft, text, { listen = false, source } = {}) {
    closePrompt();
    state.prompt = { id: ++promptId, step, draft };
    state.screen = 'home';
    state.status = 'Check';
    if (['confirm', 'duplicate', 'large', 'newConfirm'].includes(step)) {
      // Listening itself stops after answerMs; the buttons stay for graceMs more.
      const total = LIMITS.answerMs + LIMITS.graceMs;
      promptTimers.push(timers.setTimeout(() => cancel(MESSAGES.timeout), total));
    }
    const hearAnswer = listen && source === 'voice';
    return say(text, hearAnswer ? () => hear(LIMITS.answerMs) : null);
  }

  function cancel(message = MESSAGES.notSaved) {
    interrupt();
    closePrompt();
    state.status = 'Ready';
    return say(message);
  }

  function openManual(reason = '', draft = {}) {
    interrupt();
    closePrompt();
    state.failures = 0;
    state.status = 'Ready';
    state.screen = 'manual';
    state.customerId = null;
    state.manual = {
      id: ++promptId, reason,
      type: draft.type === 'payment' ? 'payment' : 'credit',
      customerId: draft.customerId ?? (draft.matches?.length === 1 ? draft.matches[0] : ''),
      amount: draft.amount ?? '',
      item: draft.item ?? '',
    };
    return say(reason || 'Fill in the form.');
  }

  // Two failed attempts in a row open the form, keeping whatever was understood.
  function fail(message, draft = {}, step = undefined) {
    state.failures += 1;
    if (state.failures >= 2) return openManual(`${message} Please use the form.`, draft);
    if (step) return ask(step, draft, message);
    closePrompt();
    state.status = 'Ready';
    return say(message);
  }

  function advance(draft) {
    if (!draft.type) {
      return ask('intent', draft, draft.both ? 'Credit or payment?' : MESSAGES.intent,
        { listen: true, source: draft.source });
    }
    if (!draft.customerId) {
      if (draft.matches.length > 1) {
        const names = draft.matches.map(nameOf).join(' or ');
        return ask('who', draft, `${names}?`, { listen: true, source: draft.source });
      }
      if (draft.matches.length === 0) return ask('unknown', draft, MESSAGES.unknown);
      draft.customerId = draft.matches[0];
    }
    state.failures = 0;
    const name = nameOf(draft.customerId);
    const due = ledger.balance(draft.customerId);
    if (draft.type === 'balance') {
      closePrompt();
      state.status = 'Ready';
      state.customerId = draft.customerId;
      return say(`${name} owes ${due} rupees.`);
    }
    if (draft.amount == null) return ask('amount', draft, MESSAGES.amount);
    if (draft.type === 'payment' && draft.amount > due) {
      return ask('amount', { ...draft, amount: null }, `Only ${due} rupees due.`);
    }
    const question = draft.type === 'credit'
      ? `${name}, ${draft.amount} rupees credit. Save?`
      : `${name} paid ${draft.amount} rupees. Save?`;
    return ask('confirm', draft, question, { listen: true, source: draft.source });
  }

  // Large and duplicate checks run after the first YES (or after Save on the form).
  function commit(draft) {
    interrupt();
    if (draft.type === 'payment' && draft.amount > ledger.balance(draft.customerId)) {
      return advance(draft);
    }
    if (draft.amount > LIMITS.largeAmount && !draft.largeOk) return ask('large', draft, MESSAGES.large);
    if (!draft.duplicateOk && ledger.findDuplicate(draft)) {
      return ask('duplicate', draft, MESSAGES.duplicate, { listen: true, source: draft.source });
    }
    const entry = ledger.add({
      customerId: draft.customerId, type: draft.type, amount: draft.amount, item: draft.item,
    });
    closePrompt();
    timers.clearTimeout(undoTimer);
    const due = ledger.balance(draft.customerId);
    const verb = draft.type === 'credit' ? 'Credit' : 'Payment';
    state.saved = {
      entryId: entry.id,
      sms: `BoliKhata: ${verb} of Rs ${entry.amount} recorded for ${nameOf(entry.customerId)}. Total due Rs ${due}.`,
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
    return say(`Saved. ${nameOf(draft.customerId)} total due ${due} rupees.`);
  }

  function startCommand(text, source) {
    state.customerId = null;
    const parsed = parseCommand(text, ledger.customers());
    const draft = {
      type: parsed.intent === 'both' ? null : parsed.intent,
      both: parsed.intent === 'both',
      matches: parsed.matches, amount: parsed.amount, item: parsed.item, guess: parsed.guess, source,
    };
    if (parsed.intent === null) {
      if (parsed.matches.length === 1) draft.customerId = parsed.matches[0];
      return fail(MESSAGES.intent, draft, 'intent');
    }
    state.failures = 0;
    closePrompt();
    return advance(draft);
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
    promptTimers.push(timers.setTimeout(() => cancel(MESSAGES.timeout), LIMITS.graceMs));
    state.status = 'Check';
    return say(MESSAGES.tapAnswer);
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
      return advance({ ...draft, customerId: added.id, matches: [added.id] });
    }
    return undefined;
  }

  function chooseType(type) {
    if (state.prompt?.step !== 'intent') return undefined;
    interrupt();
    return advance({ ...state.prompt.draft, type, both: false });
  }

  function chooseCustomer(customerId) {
    if (!['who', 'unknown'].includes(state.prompt?.step)) return undefined;
    interrupt();
    return advance({ ...state.prompt.draft, customerId, matches: [customerId] });
  }

  function enterAmount(value) {
    if (state.prompt?.step !== 'amount') return undefined;
    const amount = Number(value);
    if (!isValidAmount(amount)) return say(MESSAGES.amount);
    interrupt();
    return advance({ ...state.prompt.draft, amount });
  }

  function startNewCustomer() {
    if (state.prompt?.step !== 'unknown') return undefined;
    return ask('newName', state.prompt.draft, 'Type the customer name.');
  }

  function proposeCustomer(name) {
    if (state.prompt?.step !== 'newName') return undefined;
    const newName = String(name).trim();
    if (!newName) return say('Type the customer name.');
    return ask('newConfirm', { ...state.prompt.draft, newName }, `Add new customer ${newName}?`);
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
      return fail(empty ? MESSAGES.silence : MESSAGES.unclear, state.prompt?.draft, step);
    }
    // A typed full command replaces a pending question. Spoken answers never do.
    const isCommand = findIntent(tokenize(text)) !== null
      && parseCommand(text, ledger.customers()).matches.length > 0;
    const replaces = isCommand && (source === 'test' || !YES_NO_STEPS.includes(step));
    if (!step || replaces) return startCommand(text, source);

    const { draft } = state.prompt;
    if (YES_NO_STEPS.includes(step)) return answerYesNo(text);
    if (step === 'large') return parseReply(text).answer === 'no' ? cancel() : say(MESSAGES.large);
    if (step === 'intent') {
      const type = findIntent(tokenize(text));
      return type && type !== 'both' ? chooseType(type) : fail(MESSAGES.intent, draft, 'intent');
    }
    if (step === 'who') {
      const id = pickCandidate(text, draft.matches.map((m) => ledger.customer(m)));
      return id ? chooseCustomer(id) : fail('Tap the right name.', draft, 'who');
    }
    if (step === 'amount') {
      const amount = parseAmountReply(text);
      return amount != null ? enterAmount(amount) : fail(MESSAGES.amount, draft, 'amount');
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
      return handleText(bestGuess(heard), { confidence: heard.confidence, source: 'voice' });
    } catch (error) {
      if (mine !== turn || error.code === 'aborted') return undefined;
      const draft = state.prompt?.draft;
      if (MIC_PROBLEMS[error.code]) return openManual(MIC_PROBLEMS[error.code], draft);
      if (YES_NO_STEPS.includes(state.prompt?.step)) return misheard();
      state.status = state.prompt ? 'Check' : 'Ready';
      return fail(MESSAGES.silence, draft, state.prompt?.step);
    }
  }

  return {
    state,
    answer, chooseType, chooseCustomer, enterAmount, startNewCustomer, proposeCustomer,
    handleText, openManual, cancel,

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
      const invalid = !ledger.customer(customerId) ? 'Choose a customer.'
        : !isValidAmount(value) ? 'Enter a whole amount in rupees.'
          : type === 'payment' && value > ledger.balance(customerId)
            ? `Only ${ledger.balance(customerId)} rupees due.` : '';
      if (invalid) {
        state.manual = { id: ++promptId, reason: invalid, type, customerId, amount, item };
        return say(invalid);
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
      return say(removed ? 'Undone. Entry removed.' : 'Cannot undo. A payment depends on this entry.');
    },

    show(screen, customerId = null) {
      interrupt();
      if (state.prompt) state.reply = MESSAGES.notSaved;
      else if (state.screen === 'manual') state.reply = '';
      closePrompt();
      state.screen = screen;
      state.customerId = customerId ?? state.customerId;
      state.status = 'Ready';
      emit();
    },

    setLanguage(language) {
      interrupt();
      state.language = language;
      state.status = state.prompt ? 'Check' : 'Ready';
      emit();
    },

    reset() {
      interrupt();
      closePrompt();
      timers.clearTimeout(undoTimer);
      ledger.reset();
      Object.assign(state, {
        screen: 'home', status: 'Ready', transcript: '', reply: 'Demo data reset.',
        saved: null, manual: null, customerId: null, failures: 0,
      });
      emit();
    },
  };
}
