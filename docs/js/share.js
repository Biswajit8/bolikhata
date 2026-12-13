// Links that leave the phone: messages, UPI payment requests and customer statements.

// Open WhatsApp or the SMS app with the message filled in. Nothing is sent until the
// shopkeeper presses send there. Without a number, the app asks who to send it to.
export const whatsappLink = (phone, text) => `https://wa.me/${phone ? `91${phone}` : ''}?text=${encodeURIComponent(text)}`;
export const smsLink = (phone, text) => `sms:${phone ? `+91${phone}` : ''}?body=${encodeURIComponent(text)}`;

// name@bank, as UPI apps accept it.
export const isUpiId = (id) => /^[a-zA-Z0-9._-]{2,256}@[a-zA-Z][a-zA-Z0-9.-]{1,63}$/.test(String(id ?? ''));

// A UPI payment request for an exact amount. Any UPI app (GPay, PhonePe, Paytm, BHIM)
// opens it from a scanned QR code; the payer still confirms with their own PIN.
export function upiLink({ upiId, payee, amount, note }) {
  const params = [
    `pa=${upiId}`,
    `pn=${encodeURIComponent(payee)}`,
    `am=${Number(amount).toFixed(2)}`,
    'cu=INR',
    `tn=${encodeURIComponent(note)}`,
  ];
  return `upi://pay?${params.join('&')}`;
}

// A customer's statement travels inside the link, after "#", which browsers never send to
// a server: the page decodes it on the customer's own phone. It is compressed so it fits in
// a QR code; when it is still too long, the oldest entries are folded into "earlier balance".
const MAX_LINK = 1100;

const toBase64Url = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromBase64Url = (text) => Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

async function squeeze(bytes, stream) {
  return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
}

const encode = async (data) => toBase64Url(await squeeze(new TextEncoder().encode(JSON.stringify(data)), new CompressionStream('deflate-raw')));

export async function decodeStatement(code) {
  try {
    const data = JSON.parse(new TextDecoder().decode(await squeeze(fromBase64Url(code), new DecompressionStream('deflate-raw'))));
    const valid = data?.v === 1 && typeof data.n === 'string' && Number.isFinite(data.b) && Array.isArray(data.e)
      && data.e.every((e) => Array.isArray(e) && Number.isFinite(e[0]) && ['c', 'p'].includes(e[1]) && Number.isInteger(e[2]));
    return valid ? data : null;
  } catch {
    return null;
  }
}

// entries: oldest first. Returns the code to put after "#".
export async function encodeStatement({ shop, name, language, opening, entries, balance, upiId, now }) {
  const rows = entries.map((e) => [Math.round(e.at / 60000), e.type === 'credit' ? 'c' : 'p', e.amount, String(e.item ?? '').slice(0, 24)]);
  let earlier = opening;
  for (;;) {
    const code = await encode({ v: 1, s: shop, n: name, l: language, t: now, o: earlier, e: rows, b: balance, u: upiId || undefined });
    if (code.length <= MAX_LINK || !rows.length) return code;
    const [, type, amount] = rows.shift();
    earlier += type === 'c' ? amount : -amount;
  }
}
