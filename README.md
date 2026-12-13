# BoliKhata

**Say the udhaar while you pack it.** A voice-first credit book (*udhaar khata*) for neighbourhood grocery shops, in Bengali, Hindi, Kannada and Indian English.

The shopkeeper taps the mic and says *“Ramesh Das rice 2 kilo 120 udhaar”*. BoliKhata reads the name, the amount and whether it is credit or payment, reads it back, and saves only after a clear **YES**. The customer can then get a receipt on WhatsApp or SMS.

## Features

- **Voice entries in four languages.** Words are understood in Latin, Bengali, Devanagari or Kannada script, with local digits, and in mixed speech (*“Abdul ka kitna baaki”*). Replies are shown and spoken in the shopkeeper's language, and amounts are written in its digits (₹১,২৫০, ₹१,२५०, ₹೧,೨೫೦).
- **Safe by design.** Nothing is saved without an explicit YES. A YES counts only if nothing else was said. Amounts over ₹2,000 need a tap. Repeats within 60 seconds are questioned. Overpayments are refused. Every entry can be undone for 10 seconds.
- **Asks instead of guessing.** It asks *“Ramesh Das or Ramesh Roy?”* when two people share a name, asks *“How much?”* on a keypad, offers to add a customer it doesn't know, and switches to a form after two failed tries.
- **Shop dashboard.** Shows the total due, credit given today and payments collected today.
- **Hands-free mode.** The mic reopens after every reply, so a shopkeeper serving a queue never touches the phone. A large amount still needs a tap, and the mic pauses after a quiet minute.
- **Spoken day summary.** Say *“aaj ka hisaab”* / *“আজকের হিসাব”* / *“ಇಂದಿನ ಲೆಕ್ಕ”* to hear today's credit, today's collections, the total due and who to remind first. With a name (*“Ramesh ka hisaab”*), it gives that customer's balance instead.
- **Smart collections.** *Remind today* ranks customers by how much they owe and for how long; payments clear the oldest debt first. Customers shows money owed by age (up to 15 days, 16–30, over 30). Per-customer credit limits are read out before a sale that would cross them.
- **Voice reminders.** Say *“Abdul ko yaad dilao”* / *“আব্দুলকে তাগাদা দাও”* / *“remind Abdul”* for one customer, or *“sabko yaad dilao”* / *“ಎಲ್ಲರಿಗೂ ನೆನಪಿಸಿ”* to step through everyone due. Each reminder opens WhatsApp ready to send, with Skip and Stop. Customers reminded in the last two days are left alone.
- **Price memory.** After *“rice 2 kilo 120”*, a later *“rice 3 kilo udhaar”* is offered at ₹180, and one tap or a “yes” accepts it.
- **Collect by UPI.** Shows a QR code for the exact amount due (or part of it). The customer scans it with GPay, PhonePe, Paytm or BHIM; the shopkeeper taps *Payment received* once the money arrives.
- **Customer statement by QR.** The customer scans a code and sees their own khata on their phone, in any of the four languages, with a button to pay the balance by UPI. The statement travels inside the link (after `#`, which is never sent to any server), so nothing is uploaded.
- **Customers.** Search, sort by amount due, a page for each customer with their history by day, a phone number, and other spellings so voice finds the name in any script.
- **Receipts and reminders** on WhatsApp or SMS, written in the shopkeeper's language. These open WhatsApp or the SMS app with the message filled in; the shopkeeper presses send.
- **Installable phone app that works offline.** Only voice recognition needs the internet; typed entries always work.
- **Your data stays on the phone.** It can be backed up to a file, restored, and exported to CSV for Excel. There is no server, no account and no tracking.

## Run it

```bash
docker compose up --build
```

Open **http://localhost:3000** in Google Chrome. No API keys, accounts or `.env` file are needed.

Without Docker, any static file server works:

```bash
python3 -m http.server 3000 --directory docs
```

The microphone works only on `localhost` or over HTTPS. To use the app on a phone, publish it over HTTPS (see below).

## Publish it (HTTPS, for phones)

On GitHub: **Settings → Pages → Deploy from a branch → `main`, folder `/docs`**. The app is then live at `https://<user>.github.io/<repo>/` and can be installed from Chrome's menu (*Install app* / *Add to Home screen*).

## Try it

Use **More → Demo tools** to run these without speaking, or say them:

| Say or type | What happens |
|---|---|
| `Ramesh Das rice 2 kilo 120 udhaar`, then YES | Saved; balance 460; receipt ready to send |
| `Ramesh 50 udhaar` | Asks which Ramesh |
| `Mita 100 jama` | Refused: only 60 due |
| `Sunita udhaar` | Asks the amount on a keypad |
| `অবদুল কত` | Abdul Karim owes 1250 |
| `ರಮೇಶ್ ದಾಸ್ ಅಕ್ಕಿ ೨ ಕೆಜಿ ೧೨೦ ಉದ್ರಿ` | Kannada credit entry (*udri* = credit) |
| `Gopal Sen 80 udhaar` | Offers to add Gopal Sen as a new customer |
| `Mita 2500 udhaar`, then YES | Asks for a second tap for a large amount |
| `aaj ka hisaab` | Speaks today's summary and who to remind first |
| `sabko yaad dilao` | Steps through everyone due, a WhatsApp reminder for each |
| `Ramesh Das 200 udhaar` | Warns that the ₹500 credit limit will be crossed |
| `Sunita rice 3 kilo udhaar` (after the first row) | Offers ₹180, last time's rice price |

## How it works

Plain HTML, CSS and JavaScript modules, served as static files. There is no build step. The only third-party code is a small QR code generator ([qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator), MIT licence) in `docs/vendor/`.

| File | Job |
|---|---|
| `docs/js/parser.js` | Rule-based parsing of name, intent, amount and item. No AI model and no network. |
| `docs/js/lexicon.js` | Keywords in four scripts; name aliases; sample customers |
| `docs/js/flow.js` | The conversation: questions, confirmations, safety checks, undo. Independent of the page, so it is fully testable. |
| `docs/js/ledger.js` | Customers, entries, balances, totals, backup and restore (localStorage) |
| `docs/js/i18n.js` | Every message in English, Bengali, Hindi and Kannada |
| `docs/js/speech.js` | Chrome speech recognition and speech output, with an English fallback voice |
| `docs/js/share.js`, `qr.js` | UPI payment links, statement links, QR drawing |
| `docs/statement.html`, `js/statement.js` | The customer's read-only statement page |
| `docs/js/ui.js`, `app.js` | Screens and event wiring |
| `docs/sw.js`, `manifest.webmanifest` | Offline support and installation |

## Tests

```bash
npm test   # Node 22+, no install needed
```

## Known limits

- Voice recognition uses Chrome's online speech service, which needs internet and sends the audio to Google. Typed entries work offline.
- Spoken replies need a Bengali, Hindi or Kannada voice on the phone (Android: *Settings → Text-to-speech → Google → Install voice data*). Without one, the app speaks the English version.
- Number words (*“one hundred twenty”*) are not read as amounts; the app asks for the amount on a keypad.
- Reminders need one tap each on *Send*: phones only let a tap open WhatsApp, and WhatsApp never sends a message without the user pressing send. Fully automatic reminders would need a server and the paid WhatsApp Business API (or a DLT-registered SMS sender).
- UPI collection does not confirm payment by itself: the shopkeeper checks their UPI app and taps *Payment received*. Some UPI apps limit how much can be paid from a personal (non-merchant) UPI ID by QR.
- A statement QR shows the khata as it was when the code was made; it does not update afterwards.
- Data lives in one browser on one phone. Use backups. There is no multi-device sync.
- The Bengali, Hindi and Kannada wording should be reviewed by native speakers before release to shops.
