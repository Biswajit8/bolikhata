# BoliKhata demo script (about 6 minutes)

## The day before

1. **Publish over HTTPS** (GitHub Pages; see README). The phone microphone does not work on a plain `http://` address.
2. On the demo phone (Android, Chrome), open the link, then use **⋮ → Install app**. Launch it from the home screen icon so it runs full screen.
3. **Install the speech voices:** Android Settings → *Text-to-speech output* → Google → *Install voice data* → Bengali (India), Hindi (India) and Kannada (India). Without them, replies are spoken in English.
4. Tap the mic once and **allow the microphone**.
5. On the welcome screen, enter a believable shop name (e.g. *Maa Tara Stores*) and choose **Try with sample customers**.
6. Rehearse the whole script twice. Then go to **More → Demo tools → Load sample customers** so the numbers start clean.
7. Turn on Do Not Disturb, and set screen timeout to 10 minutes.

**On the day:** check the venue Wi-Fi or use mobile data, because voice recognition needs internet. If the network fails, use **More → Demo tools**: tapping a sentence runs it exactly as if it was spoken. You can also show **Type an entry**, which works offline.

## The script

**1. The problem (30 s).** Most neighbourhood shops still run credit in a paper *khata*. The shopkeeper's hands are full while the customer waits, so entries are written later, from memory, or not at all. Disputes follow.

**2. One sentence, while packing (1 min).** Speak in Bengali, Hindi or English, whichever suits the room:

> “Ramesh Das rice 2 kilo 120 udhaar”

BoliKhata reads it back: *“Ramesh Das, 120 rupees credit. Save?”* Say **“yes”**. The entry is saved and the balance is now 460.
Point out the receipt card, then tap **WhatsApp**: the message is ready to send in the shopkeeper's language.

**3. It asks instead of guessing (1.5 min).**
- “Ramesh 50 udhaar” → *“Ramesh Das or Ramesh Roy?”* Say “Roy”, or tap the name.
- “Mita 100 jama” → *“Only 60 rupees due.”* It refuses an overpayment.
- “Mita 2500 udhaar”, then “yes” → a large amount needs a second tap, so a misheard number can't slip through.
- Say “yes” in the middle of other talk → nothing is saved; a YES counts only if nothing else was said.

**4. Four languages, one book (1 min).** Tap **বাংলা** and say *“অবদুল কত”* → *“Abdul Karim-এর বাকি 1250 টাকা।”*. Tap **हिन्दी** and say *“मीता ने 50 रुपये जमा”*. Tap **ಕನ್ನಡ** and say *“ಅಬ್ದುಲ್ ಎಷ್ಟು ಬಾಕಿ”*. The whole app, including spoken replies and the digits of every amount, switches language.

**5. The shop at a glance (1 min).** Go back to **Khata**: total due, credit given today, collected today. Open **Customers**: sorted by who owes most. Open **Abdul Karim** → **Remind: WhatsApp**: a polite reminder, ready to send.

**6. Trust and privacy (30 s).** Go to **More**. The book stays on the phone: no login and no server. It can be backed up to a file and exported to Excel (CSV). It installs like an app and works offline for typed entries.

**7. Close (30 s).** Built for the shopkeeper who will never fill in a form: one sentence, one YES.

## Likely questions

- **How accurate is the voice?** It uses Chrome's speech recognition. The transcript is always shown, and nothing saves without a YES, so a mistake is visible and costs one “no”.
- **Why no AI model?** Parsing is rule-based on purpose. It is free, instant, predictable and private, and it understands four scripts and mixed speech. An AI fallback for messy sentences is a possible next step.
- **What if the phone is lost?** Today: the backup file. Next step: optional cloud sync with a login.
- **Can customers see their balance?** They get a WhatsApp or SMS receipt with every entry. A customer-facing view is a possible next step.
- **What does it cost to run?** Nothing per shop today. It is static files on free hosting with no server.
