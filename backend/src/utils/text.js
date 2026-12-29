import { readFileSync } from 'node:fs';

const RAW = JSON.parse(readFileSync(new URL('./synonyms.json', import.meta.url), 'utf8'));

/** lowercase, strip punctuation, collapse whitespace */
export function normalize(text = '') {
  return String(text)
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// token -> Set of related words (every group is symmetric)
const INDEX = new Map();
for (const [key, vals] of Object.entries(RAW)) {
  const group = [key, ...vals].map(normalize);
  for (const member of group) {
    const token = member.split(' ').length === 1 ? member : null;
    if (!token) continue;
    if (!INDEX.has(token)) INDEX.set(token, new Set());
    group.forEach((g) => INDEX.get(token).add(g));
  }
}

/** Normalise, then append synonyms/abbreviation expansions ("mobile" -> "mobile phone cell ..."). */
export function expandTerms(text = '') {
  const tokens = normalize(text).split(' ').filter(Boolean);
  const out = new Set(tokens);
  for (const t of tokens) INDEX.get(t)?.forEach((s) => out.add(s));
  return [...out].join(' ');
}

/** pg_trgm-compatible trigram set (lowercase, words padded with 2 leading + 1 trailing space). */
export function trigrams(text = '') {
  const set = new Set();
  for (const word of normalize(text).split(' ').filter(Boolean)) {
    const padded = `  ${word} `;
    for (let i = 0; i < padded.length - 2; i++) set.add(padded.slice(i, i + 3));
  }
  return set;
}

/** Same definition as pg_trgm similarity(): shared / (|A| + |B| - shared). */
export function trigramSimilarity(a, b) {
  const A = trigrams(a),
    B = trigrams(b);
  if (!A.size || !B.size) return 0;
  let shared = 0;
  for (const t of A) if (B.has(t)) shared++;
  return shared / (A.size + B.size - shared);
}
