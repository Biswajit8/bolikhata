// Words the rule-based parser understands, in Latin and Devanagari script.
const words = (text) => new Set(text.normalize('NFC').split(/\s+/).filter(Boolean));

export const BALANCE = words('kitna kitni kitne balance कितना कितनी कितने बैलेंस');
export const CREDIT = words('udhaar udhar credit baki baaki उधार उधर बाकी बाक़ी क्रेडिट');
export const PAYMENT = words('paid payment jama जमा दिए पेड पेमेंट');

// "Today's account": a request for the day's summary when no customer is named.
// With a name ("Ramesh ka hisaab") it is a balance question instead.
export const SUMMARY = words(`hisaab hisab summary report today aaj
  हिसाब हिसाब-किताब आज`);

// "Remind Abdul" / "remind everyone": open reminders to send on WhatsApp.
export const REMIND = words(`remind reminder yaad yad tagada tagaada takaza
  याद तगादा तक़ाज़ा रिमाइंड`);
export const ALL = words(`all everyone everybody sab sabko sabhi sabke
  सब सबको सभी सबके`);

// A number directly before one of these is a quantity, not money.
export const UNITS = words(`kilo kilos kg g gm gram grams litre litres liter liters l ml
  packet packets piece pieces pc pcs dozen केजी
  किलो ग्राम लीटर पैकेट पीस दर्जन`);

// Unit words grouped by what they measure, so "2 kilo" and "२ किलो" are the same unit
// when remembering prices.
export const UNIT_GROUPS = {
  kg: 'kilo kilos kg केजी किलो',
  g: 'g gm gram grams ग्राम',
  l: 'litre litres liter liters l लीटर',
  ml: 'ml',
  packet: 'packet packets पैकेट',
  piece: 'piece pieces pc pcs पीस',
  dozen: 'dozen दर्जन',
};

export const CURRENCY = words('rupee rupees rs inr रुपये रुपया रुपए');

// Joining words that carry no meaning for the ledger.
export const FILLERS = words(`ko ka ke ki ne se hai hain the of for to has is
  please ji को का के की ने से है हैं
  dilao dila do dena bhejo दिलाओ दिला दो भेजो`);

export const YES = words('yes haan han ha हाँ हां हा यस');
export const NO = words('no na nah nahi nahin nope नहीं नही ना नो');
export const POLITE = words('ji please save karo ok okay सेव करो जी');

// Every way a name can be heard: the full name, the first word alone, and the last word
// (which settles which of two people with the same first name is meant).
const simplify = (text) => String(text).normalize('NFC').toLowerCase()
  .replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim();

export function aliasesFor(name, spellings = []) {
  const variants = [...new Set([name, ...spellings].map(simplify).filter(Boolean))];
  const full = [];
  const first = [];
  const last = [];
  for (const variant of variants) {
    const parts = variant.split(' ');
    if (!first.includes(parts[0])) first.push(parts[0]);
    if (parts.length > 1) {
      full.push(variant);
      if (!last.includes(parts.at(-1))) last.push(parts.at(-1));
    }
  }
  return { full, first, last };
}

// daysOld: how long ago the opening balance was run up, so the demo has debts of different ages.
const sample = (id, name, opening, spellings, { daysOld = 0, limit = 0 } = {}) => ({
  id, name, opening, phone: '', spellings, daysOld, limit, ...aliasesFor(name, spellings),
});

// Sample customers for demos, with the spellings speech recognition tends to produce.
export const SEED_CUSTOMERS = [
  sample('ramesh-das', 'Ramesh Das', 340, ['ramesh dass', 'रमेश दास'], { daysOld: 12, limit: 500 }),
  sample('ramesh-roy', 'Ramesh Roy', 90, ['ramesh ray', 'रमेश रॉय', 'रमेश राय'], { daysOld: 48 }),
  sample('sunita-sharma', 'Sunita Sharma', 0, ['sunita sarma', 'सुनीता शर्मा']),
  sample('abdul-karim', 'Abdul Karim', 1250, ['abdul kareem', 'अब्दुल करीम'], { daysOld: 34, limit: 1500 }),
  sample('mita-ghosh', 'Mita Ghosh', 60, ['mita gosh', 'meeta ghosh', 'मीता घोष', 'मिता घोष'], { daysOld: 5 }),
];
