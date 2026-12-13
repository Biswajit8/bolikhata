// Words the rule-based parser understands, in Latin, Bengali, Devanagari and Kannada script.
const words = (text) => new Set(text.normalize('NFC').split(/\s+/).filter(Boolean));

export const BALANCE = words(`koto kitna kitni kitne balance কত কতো ব্যালেন্স ব্যালান্স कितना कितनी कितने बैलेंस
  eshtu estu ಎಷ್ಟು ಬ್ಯಾಲೆನ್ಸ್`);
export const CREDIT = words(`udhaar udhar credit baki baaki dhar উধার ধার বাকি বাকী ক্রেডিট उधार उधर बाकी बाक़ी क्रेडिट
  udri saala sala ಉದ್ರಿ ಸಾಲ ಬಾಕಿ ಕ್ರೆಡಿಟ್`);
export const PAYMENT = words(`paid payment jama diye dilo জমা দিল দিলো দিলেন जमा दिए পেইড পেমেন্ট पेड पेमेंट
  kottaru kotru pavati ಜಮಾ ಕೊಟ್ಟರು ಕೊಟ್ರು ಕೊಟ್ಟ ಪಾವತಿ ಪೇಮೆಂಟ್ ಪೇಡ್`);

// A number directly before one of these is a quantity, not money.
export const UNITS = words(`kilo kilos kg g gm gram grams litre litres liter liters l ml
  packet packets piece pieces pc pcs dozen केजी কেজি কিলো গ্রাম লিটার প্যাকেট পিস টা টি ডজন
  किलो ग्राम लीटर पैकेट पीस दर्जन ಕೆಜಿ ಕಿಲೋ ಗ್ರಾಂ ಲೀಟರ್ ಪ್ಯಾಕೆಟ್ ಪೀಸ್ ಡಜನ್`);

export const CURRENCY = words('rupee rupees rs inr taka takar টাকা টাকার रुपये रुपया रुपए rupayi ರೂಪಾಯಿ ರೂ');

// Joining words that carry no meaning for the ledger.
export const FILLERS = words(`ko ka ke ki ne se er hai hain ache the of for to has is
  please ji কে এর হয় আছে को का के की ने से है हैं avaru avara avarige ಅವರು ಅವರ ಅವರಿಗೆ ಇದೆ`);

export const YES = words('yes haan han ha hyan hya হ্যাঁ হ্যা হাঁ ইয়েস हाँ हां हा यस houdu haudu ಹೌದು ಹೂಂ ಹೂ');
export const NO = words('no na nah nahi nahin nope না নাহ নো नहीं नही ना नो illa beda ಇಲ್ಲ ಬೇಡ');
export const POLITE = words('ji please save karo koro ok okay সেভ করো सेव करो जी sari ಸರಿ ಉಳಿಸಿ');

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

const sample = (id, name, opening, spellings) => ({
  id, name, opening, phone: '', spellings, ...aliasesFor(name, spellings),
});

// Sample customers for demos, with the spellings speech recognition tends to produce.
export const SEED_CUSTOMERS = [
  sample('ramesh-das', 'Ramesh Das', 340, ['ramesh dass', 'রমেশ দাস', 'রমেশ দাশ', 'रमेश दास', 'ರಮೇಶ್ ದಾಸ್']),
  sample('ramesh-roy', 'Ramesh Roy', 90, ['ramesh ray', 'রমেশ রায়', 'रमेश रॉय', 'रमेश राय', 'ರಮೇಶ್ ರಾಯ್']),
  sample('sunita-sharma', 'Sunita Sharma', 0, ['sunita sarma', 'সুনীতা শর্মা', 'সুনিতা শর্মা', 'सुनीता शर्मा', 'ಸುನೀತಾ ಶರ್ಮಾ', 'ಸುನಿತಾ ಶರ್ಮಾ']),
  sample('abdul-karim', 'Abdul Karim', 1250, ['abdul kareem', 'আব্দুল করিম', 'আবদুল করিম', 'অবদুল করিম', 'अब्दुल करीम', 'ಅಬ್ದುಲ್ ಕರೀಮ್']),
  sample('mita-ghosh', 'Mita Ghosh', 60, ['mita gosh', 'meeta ghosh', 'মিতা ঘোষ', 'मीता घोष', 'मिता घोष', 'ಮೀತಾ ಘೋಷ್', 'ಮಿತಾ ಘೋಷ್']),
];
