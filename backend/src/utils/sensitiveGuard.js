// Spec section 10: block NIC, passport and card numbers in free-text fields.
const PATTERNS = [
  { label: 'a national ID (NIC) number', re: /\d{5}-\d{7}-\d/ },
  { label: 'a national ID (NIC) number', re: /(?<!\d)\d{13}(?!\d)/ },
  { label: 'a passport number', re: /[A-Z]{2}\d{7}/i },
  { label: 'a card number', re: /\d{4}[- ]?\d{4}[- ]?\d{4}[- ]?\d{4}/ },
];

export function findSensitive(text = '') {
  for (const { label, re } of PATTERNS) if (re.test(text)) return label;
  return null;
}

/** Returns an error message, or null when every field is clean. */
export function assertNoSensitive(fields = {}) {
  for (const [name, value] of Object.entries(fields)) {
    if (typeof value !== 'string') continue;
    const hit = findSensitive(value);
    if (hit) return `"${name}" looks like it contains ${hit}. Don't enter ID, passport or card numbers; describe the item instead.`;
  }
  return null;
}
