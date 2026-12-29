import { createHash } from 'node:crypto';
import { expandTerms } from './text.js';

export const DIMS = 768;

/**
 * Deterministic OFFLINE stand-in for a real embedding (feature hashing of words + bigrams, L2-normalised).
 * Similar wording gives a higher cosine similarity, which is enough for demo/seed data to produce sensible matches
 * with no external embedding API. It is NOT semantically aware and is not comparable with real model vectors:
 * after enabling Gemini, run `npm run embeddings:regenerate`.
 */
export function placeholderEmbedding(text) {
  const tokens = expandTerms(text).split(' ').filter(Boolean);
  const feats = [...tokens, ...tokens.slice(1).map((t, i) => `${tokens[i]}_${t}`)];
  const v = new Float64Array(DIMS);
  for (const f of feats) {
    const h = createHash('sha1').update(f).digest();
    v[h.readUInt16BE(0) % DIMS] += h[2] & 1 ? 1 : -1;
  }
  const norm = Math.hypot(...v) || 1;
  return Array.from(v, (x) => Number((x / norm).toFixed(6)));
}
