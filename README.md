# BoliKhata

**Say the udhaar while you pack it.** A voice-first credit ledger for small neighbourhood grocery shops, in Bengali, Hindi and Indian English.

## Run it

```bash
docker compose up --build
```

Open **http://localhost:3000** in Google Chrome. No API keys, accounts or `.env` file are needed (the app reads no environment variables).

## Try it in two minutes

Tap the mic, or open **Test input** and type. Use **Reset demo data** first.

| Say or type | What happens |
|---|---|
| `Ramesh Das rice 2 kilo 120 udhaar`, then `yes` | Saved, balance 460 |
| `Ramesh 50 udhaar` | Asks which Ramesh |
| `Mita 100 jama` | Rejects overpayment (only 60 due) |
| `Sunita udhaar` | Asks the amount |
| `অবদুল কত` | Abdul Karim owes 1250 |
| `Mita 20 udhaar`, then `no` | Nothing changes |

## How it works

| File | Job |
|---|---|
| `docs/js/lexicon.js` | Keywords in three scripts and demo customers |
| `docs/js/parser.js` | Rule-based parsing of name, intent, amount and item |
| `docs/js/ledger.js` | Balances, entries, duplicates, local storage |
| `docs/js/flow.js` | Conversation steps, confirmations and error handling |
| `docs/js/speech.js` | Browser speech recognition and speech output |
| `docs/js/ui.js`, `app.js` | Screens and event wiring |

Plain HTML, CSS and JavaScript served by nginx. No build step and no third-party packages.

## Safety rules

- Nothing is saved without an explicit YES (or Save on the form).
- A spoken yes counts only if nothing else was said.
- Amounts over Rs 2000 need a second tap. Repeats within 60 seconds are questioned.
- Undo is available for 10 seconds.

## Tests

```bash
npm test   # Node 22, no install needed
```

## Limits of this prototype

- Speech recognition needs Chrome and an internet connection. Chrome sends the audio to an online recognition service.
- The microphone works on `localhost` or HTTPS only, not on a plain `http://` network address.
- Replies are in English. SMS is only previewed, never sent.
- Data stays in one browser. There is no login or backup.
- Voice accuracy depends on the browser's recogniser. The transcript is shown on screen so mistakes are visible.
- Number words ("one hundred twenty") are not parsed as amounts; the app asks on a keypad.
- Very short names allow only a one-letter spelling difference, to avoid reading grocery words as names.

## Live link (optional)

On GitHub: **Settings → Pages → Deploy from a branch → `main`, folder `/docs`**.
