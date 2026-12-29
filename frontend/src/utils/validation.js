import { z } from 'zod';
// Mirrors the server-side Zod schemas and sensitive-content guard from the spec (server stays the authority).
export const SENSITIVE = [/\d{5}-\d{7}-\d/, /[A-Z]{2}\d{7}/, /\d{4}[- ]?\d{4}[- ]?\d{4}[- ]?\d{4}/];
export const hasSensitive = (s = '') => SENSITIVE.some((r) => r.test(s));
const noSensitive = (s) => !hasSensitive(s);
const SENS_MSG = 'Do not enter ID, passport or card numbers. Describe the item instead.';
const notFuture = (d) => !d || new Date(d) <= new Date();
const base = {
  name: z.string().trim().min(3, 'At least 3 characters').max(100, 'At most 100 characters'),
  category: z.string().min(1, 'Choose a category'),
  colors: z.array(z.string()).min(1, 'Choose at least one color').max(3, 'Up to 3 colors'),
  brand: z.string().max(60).optional(),
  location_id: z.string().min(1, 'Choose a location'),
  location_detail: z.string().max(160, 'At most 160 characters').optional(),
  date: z.string().min(1, 'Choose a date').refine(notFuture, 'Date cannot be in the future'),
  time: z.string().optional(),
};
export const lostSchema = z.object({
  ...base,
  description: z.string().trim().min(20, 'At least 20 characters').max(1000, 'At most 1000 characters').refine(noSensitive, SENS_MSG),
  private_details: z.string().max(1000).optional().refine((v) => noSensitive(v), SENS_MSG),
});
export const foundSchema = z.object({
  ...base,
  public_description: z.string().trim().min(20, 'At least 20 characters').max(1000).refine(noSensitive, SENS_MSG),
  private_details: z.string().trim().min(10, 'Add at least one detail only the owner would know').refine(noSensitive, SENS_MSG),
  in_possession: z.enum(['yes', 'no']),
  handover_preference: z.string().optional(),
});
export const validateImages = (files, { max = 5, maxMB = 5 } = {}) => {
  if (files.length > max) return `Up to ${max} photos`;
  for (const f of files) {
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(f.type)) return 'Only JPEG, PNG or WebP images';
    if (f.size > maxMB * 1024 * 1024) return `Each photo must be under ${maxMB} MB`;
  }
  return null;
};
