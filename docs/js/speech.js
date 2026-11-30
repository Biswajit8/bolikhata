// Thin wrapper around the browser's Web Speech API (recognition and speech output).
const SILENCE_MS = 2000;

export function createVoice(win = window) {
  const Recognition = win.SpeechRecognition || win.webkitSpeechRecognition;
  let active = null;
  let finishSpeaking = null;
  let audio = null;

  function stop() {
    if (active) {
      const recognition = active;
      active = null;
      recognition.abort();
    }
    if (finishSpeaking) {
      finishSpeaking();
      win.speechSynthesis.cancel();
    }
  }

  function listen(language, duration, onPartial) {
    return new Promise((resolve, reject) => {
      const failure = (code) => Object.assign(new Error(code), { code });
      if (!Recognition) return reject(failure('unsupported'));
      const recognition = new Recognition();
      recognition.lang = language;
      // Desktop Chrome stops at the first short pause unless "continuous" is on.
      // Android Chrome repeats words in continuous mode, so it stays off there.
      recognition.continuous = !/android/i.test(win.navigator?.userAgent ?? '');
      recognition.interimResults = true;
      recognition.maxAlternatives = 5;
      let text = '';
      let confidence = 0;
      let alternatives = [];
      let problem = null;
      let quiet = null;
      const limit = win.setTimeout(() => recognition.stop(), duration);
      const clear = () => {
        win.clearTimeout(limit);
        win.clearTimeout(quiet);
      };

      recognition.onresult = (event) => {
        const results = Array.from(event.results);
        // The n-th guess for the whole sentence; parts with fewer guesses keep their first.
        const guess = (n) => results.map((r) => (r[n] ?? r[0]).transcript.trim()).join(' ').trim();
        const count = Math.max(...results.map((r) => r.length));
        alternatives = Array.from({ length: count }, (_, n) => guess(n));
        text = alternatives[0];
        const last = results[results.length - 1];
        confidence = last.isFinal ? last[0].confidence || 0 : 0;
        onPartial?.(text);
        // Finish after a pause long enough to think between words.
        win.clearTimeout(quiet);
        quiet = win.setTimeout(() => recognition.stop(), SILENCE_MS);
      };
      recognition.onerror = (event) => { problem = event.error; };
      recognition.onend = () => {
        clear();
        if (active === recognition) active = null;
        if (problem && !(problem === 'no-speech' && text)) reject(failure(problem));
        else if (text) resolve({ text, confidence, alternatives });
        else reject(failure('no-speech'));
      };

      active = recognition;
      try {
        recognition.start();
      } catch {
        clear();
        active = null;
        reject(failure('aborted'));
      }
      return undefined;
    });
  }

  function speak(text) {
    stop();
    return new Promise((resolve) => {
      if (!win.speechSynthesis || !win.SpeechSynthesisUtterance) return resolve();
      const utterance = new win.SpeechSynthesisUtterance(text);
      utterance.lang = 'en-IN';
      // Some browsers never fire "end", so a timer guarantees the flow moves on.
      const fallback = win.setTimeout(() => done(), 1500 + text.length * 90);
      const done = () => {
        win.clearTimeout(fallback);
        if (finishSpeaking === done) finishSpeaking = null;
        resolve();
      };
      finishSpeaking = done;
      utterance.onend = done;
      utterance.onerror = done;
      win.speechSynthesis.speak(utterance);
      return undefined;
    });
  }

  function beep() {
    const Context = win.AudioContext || win.webkitAudioContext;
    if (!Context) return;
    audio ??= new Context();
    const tone = audio.createOscillator();
    const volume = audio.createGain();
    tone.frequency.value = 880;
    volume.gain.value = 0.08;
    tone.connect(volume).connect(audio.destination);
    tone.start();
    tone.stop(audio.currentTime + 0.12);
  }

  // Stop listening but keep what was heard (stop() throws it away).
  const finish = () => active?.stop();

  return { supported: Boolean(Recognition), listen, speak, stop, finish, beep };
}
