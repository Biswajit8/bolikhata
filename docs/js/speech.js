// Speech output: replies are read aloud with the browser's own voices.
// Input comes as text, dictated with Wispr Flow into the command box, so there is no microphone here.
export function createVoice(win = window) {
  let finishSpeaking = null;
  // Chrome loads its voices lazily: ask early so they are ready for the first reply.
  win.speechSynthesis?.getVoices?.();

  function stop() {
    if (finishSpeaking) {
      finishSpeaking();
      win.speechSynthesis.cancel();
    }
  }

  // A voice for the language, e.g. hi-IN, or any voice of that language (hi).
  function voiceFor(lang) {
    const voices = win.speechSynthesis.getVoices?.() ?? [];
    const base = lang.split('-')[0];
    const same = (v) => v.lang.replace('_', '-').toLowerCase();
    return voices.find((v) => same(v) === lang.toLowerCase())
      ?? voices.find((v) => same(v).startsWith(`${base}-`) || same(v) === base);
  }

  // Speak in the chosen language. A phone with no voice for it says the English version,
  // rather than reading Hindi letters with an English voice.
  function speak(text, { lang = 'en-IN', fallback = text } = {}) {
    stop();
    return new Promise((resolve) => {
      if (!win.speechSynthesis || !win.SpeechSynthesisUtterance) return resolve();
      const voice = voiceFor(lang);
      const english = !voice && !lang.startsWith('en');
      const utterance = new win.SpeechSynthesisUtterance(english ? fallback : text);
      utterance.lang = english ? 'en-IN' : lang;
      if (voice) utterance.voice = voice;
      // Some browsers never fire "end", so a timer guarantees the flow moves on.
      const safety = win.setTimeout(() => done(), 1500 + text.length * 90);
      const done = () => {
        win.clearTimeout(safety);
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

  return { speak, stop };
}
