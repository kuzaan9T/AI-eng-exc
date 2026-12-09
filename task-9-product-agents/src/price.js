// "$1,299.99" -> 1299.99, "£499" -> 499 (+ currency)

const SYMBOLS = { $: "USD", "£": "GBP", "€": "EUR", "₹": "INR", "¥": "JPY" };

export function parsePrice(text) {
  if (text == null) return null;
  if (typeof text === "number") return { amount: text, currency: "USD" };

  const str = String(text).trim();
  const match = str.match(/(\d{1,3}(?:[,\s]\d{3})+|\d+)(?:[.,](\d{1,2}))?/);
  if (!match) return null;

  const whole = match[1].replace(/[,\s]/g, "");
  const amount = Number(match[2] ? `${whole}.${match[2]}` : whole);
  if (!Number.isFinite(amount) || amount <= 0) return null;

  const symbol = Object.keys(SYMBOLS).find((s) => str.includes(s));
  const code = str.match(/\b(USD|GBP|EUR|CAD|AUD|INR|AED)\b/i)?.[1]?.toUpperCase();
  return { amount, currency: code || (symbol ? SYMBOLS[symbol] : "USD") };
}

export function formatPrice(amount, currency = "USD") {
  try {
    return new Intl.NumberFormat("en-US", { style: "currency", currency }).format(amount);
  } catch {
    return `${amount} ${currency}`;
  }
}
