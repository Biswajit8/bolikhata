# BoliKhata demo script (about 7 minutes)

## The day before

1. On the demo phone (Android, Chrome), open **https://biswajit8.github.io/bolikhata/**, then use **⋮ → Install app**. Launch it from the home screen icon so it runs full screen.
2. **Install the speech voices:** Android Settings → *Text-to-speech output* → Google → *Install voice data* → Bengali (India), Hindi (India) and Kannada (India). Without them, replies are spoken in English.
3. Tap the mic once and **allow the microphone**.
4. On the welcome screen, enter a believable shop name (e.g. *Maa Tara Stores*) and choose **Try with sample customers**.
5. In **More**, enter a **UPI ID**. Use your own if you want to show a real ₹1 payment.
6. Rehearse the whole script twice. Then go to **More → Demo tools → Load sample customers** so the numbers start clean. The UPI ID stays.
7. Turn on Do Not Disturb, and set screen timeout to 10 minutes.

**On the day:** check the venue Wi-Fi or use mobile data, because voice recognition needs internet. If the network fails, use **More → Demo tools**: tapping a sentence runs it exactly as if it was spoken. You can also show **Type an entry**, which works offline.

## The script

**1. The problem (30 s).** Most neighbourhood shops still run credit in a paper *khata*. The shopkeeper's hands are full while the customer waits, so entries are written later, from memory, or not at all. Disputes follow, and money owed for months is quietly forgotten.

**2. One sentence, while packing (45 s).**

> “Ramesh Das rice 2 kilo 120 udhaar”

BoliKhata reads it back: *“Ramesh Das, 120 rupees credit. Save?”* Say **“yes”**. The entry is saved, the balance is now 460, and a WhatsApp receipt is ready to send.

**3. Hands-free, like a real queue (1 min).** Tap **Hands-free**. Now don't touch the phone:
- “Ramesh Das 200 udhaar” → *“…This crosses the 500 rupee limit. Save?”* Say “no”. **Credit limits are spoken before the mistake happens.**
- “Sunita rice 3 kilo udhaar” → *“rice 3 kilo: 180 rupees, like last time?”* Say “yes”, then “yes”. **It remembered the price of rice.**
- “aaj ka hisaab” → it speaks the day's credit, collections, total due, and who to remind first.

Tap **Hands-free** again to stop.

**4. It asks instead of guessing (45 s).**
- “Ramesh 50 udhaar” → *“Ramesh Das or Ramesh Roy?”*
- “Mita 100 jama” → *“Only 60 rupees due.”*
- “Mita 2500 udhaar”, “yes” → a large amount needs a tap, even in hands-free mode.

**5. Four languages, one book (45 s).** Tap **বাংলা** and say *“অবদুল কত”*. Tap **हिन्दी** and say *“मीता ने 50 रुपये जमा”*. Tap **ಕನ್ನಡ** and say *“ಅಬ್ದುಲ್ ಎಷ್ಟು ಬಾಕಿ”*. Screens, spoken replies and even the digits switch language.

**6. Getting paid (1.5 min).** This is where the money is.
- On **Khata**, show **Remind today**: Abdul Karim, ₹1,250, owed for 34 days.
- Say **“sabko yaad dilao”**: *“3 customers to remind. 1 of 3: Abdul Karim…”*. Tap **Send on WhatsApp**: WhatsApp opens with a polite reminder in the shopkeeper's language. Come back and the next customer is ready. Tap **Stop** after one or two. The ones reminded drop off the list for two days, so nobody is nagged twice.
- Open **Customers**: the bar shows how much money is more than 30 days old.
- Open **Abdul Karim** → **Collect by UPI**. A judge can scan the QR with any UPI app and see the exact amount filled in. Change the amount to show a part payment. Tap **Payment received**: it's recorded.

**7. The customer's side, on a judge's phone (1 min).** On Abdul's page tap **Statement QR** and ask a judge to scan it with their own phone camera. Their phone shows Abdul's khata, in the language they choose, with a **Pay by UPI** button. Then explain: there is no server and no login. The whole statement is inside the link, and nothing was uploaded.

**8. Trust and privacy (30 s).** The book stays on the phone. It can be backed up and exported to Excel, it installs like an app, and typed entries work offline.

**9. Close (15 s).** One sentence to record a sale, one scan to get paid. Built for the shopkeeper who will never fill in a form.

## Likely questions

- **How accurate is the voice?** It uses Chrome's speech recognition. The transcript is always shown, and nothing saves without a YES, so a mistake is visible and costs one “no”.
- **Why no AI model?** Parsing is rule-based on purpose. It is free, instant, predictable and private, and it understands four scripts and mixed speech. An AI fallback for messy sentences is a possible next step.
- **Can reminders go out automatically, with no tap?** Not from a phone app alone: WhatsApp and SMS always need the user to press send. Fully automatic reminders are the paid next step: a small server with the WhatsApp Business API (Meta-approved message templates) or a DLT-registered SMS sender, with customer consent.
- **Does UPI payment update the book automatically?** Not yet. The shopkeeper confirms with one tap after checking their UPI app. Automatic confirmation needs a payment gateway or bank partnership, which is the next step.
- **How can a statement work without a server?** The statement is compressed into the link, after the `#`, and browsers never send that part to a server. The customer's phone decodes it. It is a snapshot, so a new QR shows the latest balance.
- **What if the phone is lost?** Today: the backup file. Next step: optional cloud sync with a login.
- **What does it cost to run?** Nothing per shop today. It is static files on free hosting with no server.
