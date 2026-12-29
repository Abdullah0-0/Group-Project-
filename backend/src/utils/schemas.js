import { z } from 'zod';
import { toPlainText } from './sanitize.js';
import { findSensitive } from './sensitiveGuard.js';

export const CATEGORIES = [
  'WALLET',
  'MOBILE_PHONE',
  'LAPTOP',
  'BOOKS',
  'DOCUMENTS',
  'ID_CARD',
  'KEYS',
  'MONEY',
  'STATIONERY',
  'BAGS',
  'ACCESSORIES',
  'OTHER',
];
export const HANDOVER_PREFS = ['MEET', 'ADMIN_OFFICE', 'DROP_BOX'];
export const RECOVERY_METHODS = ['SELF', 'STRANGER', 'OTHER'];

// multipart/form-data sends everything as strings; optional fields arrive as ''.
const blank = (v) => (v === '' || v === null ? undefined : v);
const text = (min, max, label) =>
  z
    .string({ required_error: `${label} is required` })
    .transform(toPlainText)
    .pipe(z.string().min(min, `${label} must be at least ${min} characters`).max(max, `${label} must be at most ${max} characters`));
const optText = (max, label) => z.preprocess(blank, text(0, max, label).optional());
// A free-text field that must not carry ID/card numbers. params.sensitive lets validate() answer 422 (spec) instead of 400.
const safe = (schema) =>
  schema.superRefine((v, ctx) => {
    const hit = typeof v === 'string' && findSensitive(v);
    if (hit)
      ctx.addIssue({
        code: 'custom',
        message: `This looks like it contains ${hit}. Don't enter ID, passport or card numbers.`,
        params: { sensitive: true },
      });
  });

const colors = z.preprocess(
  (v) => {
    if (typeof v !== 'string') return v;
    try {
      return JSON.parse(v);
    } catch {
      return v;
    }
  },
  z
    .array(z.string().trim().min(1).max(30), {
      invalid_type_error: 'Colors must be a list',
    })
    .min(1, 'Choose at least one color')
    .max(3, 'Up to 3 colors'),
);

const dateStr = z.string({ required_error: 'Date is required' }).regex(/^\d{4}-\d{2}-\d{2}$/, 'Use a valid date');
const timeStr = z.preprocess(
  blank,
  z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use a valid time')
    .optional(),
);

/** date + optional time -> Date, interpreted in the campus UTC offset (default Pakistan, +05:00). */
export function toInstant(date, time) {
  const offset = process.env.CAMPUS_UTC_OFFSET || '+05:00';
  const d = new Date(`${date}T${time || '00:00'}:00${offset}`);
  return Number.isNaN(d.getTime()) ? null : d;
}
const notFuture = (v, ctx) => {
  const d = toInstant(v.date, v.time);
  if (!d)
    ctx.addIssue({
      code: 'custom',
      path: ['date'],
      message: 'Use a valid date',
    });
  else if (d.getTime() > Date.now() + 5 * 60_000)
    ctx.addIssue({
      code: 'custom',
      path: ['date'],
      message: 'Date cannot be in the future',
    });
};

const common = {
  name: safe(text(3, 100, 'Item name')),
  category: z.enum(CATEGORIES, {
    errorMap: () => ({ message: 'Choose a category' }),
  }),
  colors,
  brand: optText(60, 'Brand'),
  location_id: z.string({ required_error: 'Choose a location' }).min(1, 'Choose a location'),
  date: dateStr,
  time: timeStr,
};

export const lostSchema = z
  .object({
    ...common,
    description: safe(text(20, 1000, 'Description')),
    private_details: z.preprocess(blank, safe(text(1, 1000, 'Private detail')).optional()),
    confirm_duplicate: z.preprocess(blank, z.enum(['true', 'false']).optional()),
  })
  .superRefine(notFuture);

export const foundSchema = z
  .object({
    ...common,
    public_description: safe(text(20, 1000, 'Public description')),
    private_details: safe(text(10, 2000, 'Private identifying details')),
    in_possession: z.enum(['yes', 'no']).default('yes'),
    handover_preference: z.preprocess(blank, z.enum(HANDOVER_PREFS).optional()),
  })
  .superRefine(notFuture);

export const lostPatchSchema = z
  .object({
    status: z.enum(['CLOSED', 'RECOVERED']).optional(),
    recovery_method: z.enum(RECOVERY_METHODS).optional(),
    renew: z.boolean().optional(),
    name: common.name.optional(),
    colors: colors.optional(),
    brand: common.brand,
    description: safe(text(20, 1000, 'Description')).optional(),
    private_details: z.preprocess(blank, safe(text(1, 1000, 'Private detail')).optional()),
    location_id: common.location_id.optional(),
  })
  .strict();

export const foundPatchSchema = z
  .object({
    name: common.name.optional(),
    colors: colors.optional(),
    brand: common.brand,
    public_description: safe(text(20, 1000, 'Public description')).optional(),
    private_details: safe(text(10, 2000, 'Private identifying details')).optional(),
    handover_preference: z.enum(HANDOVER_PREFS).optional(),
  })
  .strict();

export const claimCreateSchema = z.object({
  found_item_id: z.string().min(1, 'found_item_id is required'),
});
export const claimSubmitSchema = z.object({
  answers: z.preprocess(
    (v) => {
      if (typeof v !== 'string') return v;
      try {
        return JSON.parse(v);
      } catch {
        return v;
      }
    },
    z
      .array(
        z
          .string()
          .transform(toPlainText)
          .pipe(z.string().min(1, 'Answer every question').max(500, 'Answers are limited to 500 characters')),
        { invalid_type_error: 'answers must be a list' },
      )
      .min(2)
      .max(4),
  ),
});
export const messageSchema = z.object({ body: safe(text(1, 500, 'Message')) });
export const reportSchema = z.object({
  reason: z.preprocess(blank, text(1, 300, 'Reason').optional()),
  message_id: z.string().min(1).optional(),
});
export const decisionSchema = z
  .object({
    decision: z.enum(['APPROVED', 'REJECTED', 'DISPUTED']),
    notes: optText(1000, 'Notes'),
    reason: optText(500, 'Reason'),
  })
  .superRefine((v, ctx) => {
    if (v.decision === 'REJECTED' && !v.reason)
      ctx.addIssue({
        code: 'custom',
        path: ['reason'],
        message: 'A reason is required when rejecting a claim',
      });
  });
export const userPatchSchema = z
  .object({
    roles: z
      .array(z.enum(['STUDENT_STAFF', 'FINDER', 'ADMIN']))
      .min(1)
      .optional(),
    is_active: z.boolean().optional(),
  })
  .strict();
export const notificationPatchSchema = z.object({ is_read: z.literal(true) });
