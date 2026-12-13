# BoliKhata

**Say the udhaar while you pack it.** A voice-first credit book (*udhaar khata*) for neighbourhood grocery shops, in Hindi and Indian English.

The shopkeeper taps the command box and dictates *“Ramesh Das rice 2 kilo 120 udhaar”* with [Wispr Flow](https://wisprflow.ai). BoliKhata reads the name, the amount and whether it is credit or payment, reads it back, and saves only after a clear **YES**. The customer can then get a receipt on WhatsApp or SMS.

## Features

- **Voice entries in Hindi or English, through Wispr Flow.** The shopkeeper dictates into the command box with Wispr Flow (or types). Nobody picks a language before talking: Wispr Flow writes Hindi in Devanagari and English in Latin letters, and replies follow that script. Words are understood in Latin or Devanagari script, with Hindi digits, and in mixed speech (*“Abdul ka kitna baaki”*). The language buttons set the on-screen text. Amounts are written in the language's digits (₹१,२५०, ₹1,250).
- **Safe by design.** Nothing is saved without an explicit YES. A YES counts only if nothing else was said. Amounts over ₹2,000 need a tap. Repeats within 60 seconds are questioned. Overpayments are refused. Every entry can be undone for 10 seconds.
- **Asks instead of guessing.** It asks *“Ramesh Das or Ramesh Roy?”* when two people share a name, asks *“How much?”* on a keypad, offers to add a customer it doesn't know, and switches to a form after two failed tries.
- **Shop dashboard.** Shows the total due, credit given today and payments collected today.
- **Spoken day summary.** Say *“aaj ka hisaab”* / *“आज का हिसाब”* to hear today's credit, today's collections, the total due and who to remind first. With a name (*“Ramesh ka hisaab”*), it gives that customer's balance instead.
- **Smart collections.** *Remind today* ranks customers by how much they owe and for how long; payments clear the oldest debt first. Customers shows money owed by age (up to 15 days, 16–30, over 30). Per-customer credit limits are read out before a sale that would cross them.
- **Voice reminders.** Say *“Abdul ko yaad dilao”* / *“अब्दुल को याद दिलाओ”* / *“remind Abdul”* for one customer, or *“sabko yaad dilao”* / *“remind everyone”* to step through everyone due. Each reminder opens WhatsApp ready to send, with Skip and Stop. Customers reminded in the last two days are left alone.
- **Price memory.** After *“rice 2 kilo 120”*, a later *“rice 3 kilo udhaar”* is offered at ₹180, and one tap or a “yes” accepts it.
- **Collect by UPI.** Shows a QR code for the exact amount due (or part of it). The customer scans it with GPay, PhonePe, Paytm or BHIM; the shopkeeper taps *Payment received* once the money arrives.
- **Customer statement by QR.** The customer scans a code and sees their own khata on their phone, in Hindi or English, with a button to pay the balance by UPI. The statement travels inside the link (after `#`, which is never sent to any server), so nothing is uploaded.
- **Customers.** Search, sort by amount due, a page for each customer with their history by day, a phone number, and other spellings so voice finds the name in any script.
- **Receipts and reminders** on WhatsApp or SMS, written in the shopkeeper's language. These open WhatsApp or the SMS app with the message filled in; the shopkeeper presses send.
- **Installable phone app that works offline.** Only voice recognition needs the internet; typed entries always work.
- **Monthly report in Excel, made by Claude.** On **More → Monthly report**, pick a month. Claude builds a workbook with Anthropic's `xlsx` Agent Skill: a summary with the month's totals and a chart of who owes most, a sheet per customer with limits flagged, and every entry. Headings follow the app's language. This needs the BoliKhata server (below) and an Anthropic API key.
- **Your data stays on the phone.** It can be backed up to a file, restored, and exported to CSV for Excel. No account and no tracking. Only a monthly report sends anything out: that month's names and amounts go to Claude (phone numbers do not).

## Run it

For the monthly report, put an Anthropic API key (from the [Claude Console](https://console.anthropic.com)) in `.env`:

```
ANTHROPIC_API_KEY=sk-ant-...
```

Then either:

```bash
npm install && npm start          # http://localhost:3000
docker compose up --build         # http://localhost:3000 (nginx + the report server)
```

Everything except the monthly report also works from any static file server, with no key:

```bash
python3 -m http.server 3000 --directory docs
```

To install the app on a phone, publish it over HTTPS (see below).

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
| `अब्दुल कितना` | Abdul Karim owes 1250 |
| `Gopal Sen 80 udhaar` | Offers to add Gopal Sen as a new customer |
| `Mita 2500 udhaar`, then YES | Asks for a second tap for a large amount |
| `aaj ka hisaab` | Speaks today's summary and who to remind first |
| `sabko yaad dilao` | Steps through everyone due, a WhatsApp reminder for each |
| `Ramesh Das 200 udhaar` | Warns that the ₹500 credit limit will be crossed |
| `Sunita rice 3 kilo udhaar` (after the first row) | Offers ₹180, last time's rice price |

## How it works

Plain HTML, CSS and JavaScript modules, served as static files, plus a small Node server for the monthly report (its only dependency is the Anthropic SDK). There is no build step. The only third-party code is a small QR code generator ([qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator), MIT licence) in `docs/vendor/`.

| File | Job |
|---|---|
| `docs/js/parser.js` | Rule-based parsing of name, intent, amount and item. No AI model and no network. |
| `docs/js/lexicon.js` | Keywords in Latin and Devanagari script; name aliases; sample customers |
| `docs/js/flow.js` | The conversation: questions, confirmations, safety checks, undo. Independent of the page, so it is fully testable. |
| `docs/js/ledger.js` | Customers, entries, balances, totals, backup and restore (localStorage) |
| `docs/js/i18n.js` | Every message in English and Hindi |
| `docs/js/speech.js` | Speech output for replies, with an English fallback voice |
| `docs/js/report.js` | The month's numbers for the Excel report (opening and closing balances, entries) |
| `server/index.js`, `server/report.js` | Serves the app and makes the monthly report: Claude (`claude-opus-5-5`) with the `xlsx` Agent Skill in its code-execution sandbox; the workbook comes back through the Files API |
| `docs/js/share.js`, `qr.js` | UPI payment links, statement links, QR drawing |
| `docs/statement.html`, `js/statement.js` | The customer's read-only statement page |
| `docs/js/ui.js`, `app.js` | Screens and event wiring |
| `docs/sw.js`, `manifest.webmanifest` | Offline support and installation |

## Tests

```bash
npm test   # Node 22+, no install needed
```

## Known limits

- Voice needs [Wispr Flow](https://wisprflow.ai) installed on the phone or computer; the app itself has no microphone. Dictation needs internet; the app and typed entries work offline.
- The monthly report needs internet, the BoliKhata server and an Anthropic API key, and each report is a paid Claude API call. It takes a minute or two. Claude writes the workbook, so check its figures against the app before relying on them; the app's own numbers are the record.
- Only Hindi and English: Wispr Flow cannot detect Bengali from speech alone, and its docs do not mention Kannada, so those languages were removed.
- Hindi that Wispr Flow writes in Latin letters (Hinglish, *“Abdul ka kitna baaki”*) is understood, but the reply comes in English, because the reply language follows the script.
- Spoken replies need a Hindi voice on the phone (Android: *Settings → Text-to-speech → Google → Install voice data*). Without one, the app speaks the English version.
- Number words (*“one hundred twenty”*) are not read as amounts; the app asks for the amount on a keypad.
- Reminders need one tap each on *Send*: phones only let a tap open WhatsApp, and WhatsApp never sends a message without the user pressing send. Fully automatic reminders would need a server and the paid WhatsApp Business API (or a DLT-registered SMS sender).
- UPI collection does not confirm payment by itself: the shopkeeper checks their UPI app and taps *Payment received*. Some UPI apps limit how much can be paid from a personal (non-merchant) UPI ID by QR.
- A statement QR shows the khata as it was when the code was made; it does not update afterwards.
- Data lives in one browser on one phone. Use backups. There is no multi-device sync.
- The Hindi wording should be reviewed by native speakers before release to shops.
