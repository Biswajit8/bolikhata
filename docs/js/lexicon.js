// Words the rule-based parser understands, in Latin, Bengali and Devanagari script.
const words = (text) => new Set(text.normalize('NFC').split(/\s+/).filter(Boolean));

export const BALANCE = words('koto kitna kitni kitne balance কত কতো ব্যালেন্স ব্যালান্স कितना कितनी कितने बैलेंस');
export const CREDIT = words('udhaar udhar credit baki baaki dhar উধার ধার বাকি বাকী ক্রেডিট उधार उधर बाकी बाक़ी क्रेडिट');
export const PAYMENT = words('paid payment jama diye dilo জমা দিল দিলো দিলেন जमा दिए পেইড পেমেন্ট पेड पेमेंट');

// A number directly before one of these is a quantity, not money.
export const UNITS = words(`kilo kilos kg g gm gram grams litre litres liter liters l ml
  packet packets piece pieces pc pcs dozen केजी কেজি কিলো গ্রাম লিটার প্যাকেট পিস টা টি ডজন
  किलो ग्राम लीटर पैकेट पीस दर्जन`);

export const CURRENCY = words('rupee rupees rs inr taka takar টাকা টাকার रुपये रुपया रुपए');

// Joining words that carry no meaning for the ledger.
export const FILLERS = words(`ko ka ke ki ne se er hai hain ache the of for to has is
  please ji কে এর হয় আছে को का के की ने से है हैं`);

export const YES = words('yes haan han ha hyan hya হ্যাঁ হ্যা হাঁ ইয়েস हाँ हां हा यस');
export const NO = words('no na nah nahi nahin nope না নাহ নো नहीं नही ना नो');
export const POLITE = words('ji please save karo koro ok okay সেভ করো सेव करो जी');

// Demo data. "full" matches one person; "first" can match several; "last" settles which one.
export const SEED_CUSTOMERS = [
  {
    id: 'ramesh-das', name: 'Ramesh Das', opening: 340,
    full: ['ramesh das', 'ramesh dass', 'রমেশ দাস', 'রমেশ দাশ', 'रमेश दास'],
    first: ['ramesh', 'রমেশ', 'रमेश'],
    last: ['das', 'dass', 'দাস', 'দাশ', 'दास'],
  },
  {
    id: 'ramesh-roy', name: 'Ramesh Roy', opening: 90,
    full: ['ramesh roy', 'ramesh ray', 'রমেশ রায়', 'रमेश रॉय', 'रमेश राय'],
    first: ['ramesh', 'রমেশ', 'रमेश'],
    last: ['roy', 'ray', 'রায়', 'रॉय', 'राय'],
  },
  {
    id: 'sunita-sharma', name: 'Sunita Sharma', opening: 0,
    full: ['sunita sharma', 'sunita sarma', 'সুনীতা শর্মা', 'सुनीता शर्मा'],
    first: ['sunita', 'সুনীতা', 'সুনিতা', 'सुनीता'],
    last: ['sharma', 'sarma', 'শর্মা', 'शर्मा'],
  },
  {
    id: 'abdul-karim', name: 'Abdul Karim', opening: 1250,
    full: ['abdul karim', 'আব্দুল করিম', 'আবদুল করিম', 'अब्दुल करीम'],
    first: ['abdul', 'অবদুল', 'আবদুল', 'আব্দুল', 'अब्दुल'],
    last: ['karim', 'kareem', 'করিম', 'करीम'],
  },
  {
    id: 'mita-ghosh', name: 'Mita Ghosh', opening: 60,
    full: ['mita ghosh', 'mita gosh', 'মিতা ঘোষ', 'मीता घोष'],
    first: ['mita', 'meeta', 'মিতা', 'मीता', 'मिता'],
    last: ['ghosh', 'gosh', 'ঘোষ', 'घोष'],
  },
];
