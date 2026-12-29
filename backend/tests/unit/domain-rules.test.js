import { describe, it, expect } from 'vitest';
import {
  colorIOU,
  dateProximity,
  locationScore,
  passesLayer1,
  composite,
  explain,
  WEIGHTS,
  THRESHOLD,
} from '../../src/services/matching.service.js';
import { canTransition, TRANSITIONS, newHandoverCode } from '../../src/services/claims.service.js';
import { deadlineAction } from '../../src/services/custody.service.js';
import { generateQuestions } from '../../src/services/verification.service.js';
import { monthlyRecovery } from '../../src/controllers/dashboard.controller.js';

const DAY = 86_400_000;
describe('matching: score components', () => {
  it('weights sum to 1 and match spec section 7', () => {
    expect(Object.values(WEIGHTS).reduce((a, b) => a + b, 0)).toBeCloseTo(1);
    expect(WEIGHTS).toEqual({
      category: 0.25,
      semantic: 0.25,
      name: 0.2,
      location: 0.15,
      date: 0.1,
      color: 0.05,
    });
    expect(THRESHOLD).toBe(0.3);
  });
  it('color = intersection over union, case-insensitive', () => {
    expect(colorIOU(['Black', 'Brown'], ['black', 'brown'])).toBe(1);
    expect(colorIOU(['Black', 'Red'], ['Black', 'Blue'])).toBeCloseTo(1 / 3);
    expect(colorIOU(['Red'], ['Blue'])).toBe(0);
    expect(colorIOU([], [])).toBe(0);
  });
  it('date proximity decays linearly to 0 at 30 days', () => {
    const d = new Date('2026-06-01');
    expect(dateProximity(d, d)).toBe(1);
    expect(dateProximity(d, new Date(+d + 15 * DAY))).toBeCloseTo(0.5);
    expect(dateProximity(d, new Date(+d + 30 * DAY))).toBe(0);
    expect(dateProximity(d, new Date(+d + 45 * DAY))).toBe(0);
    expect(dateProximity(new Date(+d + 6 * DAY), d)).toBeCloseTo(0.8);
  });
  it('location: exact 1, same zone 0.5, different 0', () => {
    const L = { location_id: 'a', location: { zone: 'Academic' } };
    expect(locationScore(L, { location_id: 'a', location: { zone: 'Academic' } })).toBe(1);
    expect(locationScore(L, { location_id: 'b', location: { zone: 'Academic' } })).toBe(0.5);
    expect(locationScore(L, { location_id: 'c', location: { zone: 'Common' } })).toBe(0);
  });
  it('Layer 1 hard filters: category, ACTIVE status, 30-day window', () => {
    const lost = { category: 'WALLET', lost_at: new Date('2026-06-10') };
    const ok = {
      category: 'WALLET',
      status: 'ACTIVE',
      found_at: new Date('2026-06-12'),
    };
    expect(passesLayer1(lost, ok)).toBe(true);
    expect(passesLayer1(lost, { ...ok, category: 'LAPTOP' })).toBe(false);
    expect(passesLayer1(lost, { ...ok, status: 'PENDING_CLAIM' })).toBe(false);
    expect(passesLayer1(lost, { ...ok, found_at: new Date('2026-08-01') })).toBe(false);
    expect(passesLayer1(lost, { ...ok, found_at: new Date('2026-07-10') })).toBe(true);
  });
  it('composite is a weighted sum; a perfect match is 1.0', () => {
    expect(
      composite({
        category: 1,
        semantic: 1,
        name: 1,
        location: 1,
        date: 1,
        color: 1,
      }),
    ).toBeCloseTo(1);
    expect(
      composite({
        category: 1,
        semantic: 0,
        name: 0,
        location: 0,
        date: 0,
        color: 0,
      }),
    ).toBeCloseTo(0.25);
  });
  it('explanations are human readable and only use public signals', () => {
    const e = explain({
      category: 1,
      semantic: 0.9,
      name: 0.6,
      location: 1,
      date: 0.9,
      color: 1,
    });
    expect(e).toEqual(
      expect.arrayContaining(['Category matches exactly', 'Description is very similar', 'Found at the same location', 'Colors match']),
    );
    expect(
      explain({
        category: 1,
        semantic: 0.1,
        name: 0.1,
        location: 0.5,
        date: 0.1,
        color: 0,
      }),
    ).toContain('Found in the same campus zone');
  });
});

describe('claim state machine (spec section 8)', () => {
  it('allows exactly the documented transitions', () => {
    const allowed = [
      ['PENDING', 'UNDER_REVIEW'],
      ['UNDER_REVIEW', 'APPROVED'],
      ['UNDER_REVIEW', 'REJECTED'],
      ['UNDER_REVIEW', 'DISPUTED'],
      ['DISPUTED', 'APPROVED'],
      ['DISPUTED', 'REJECTED'],
      ['APPROVED', 'COMPLETED'],
    ];
    const states = Object.keys(TRANSITIONS);
    for (const a of states)
      for (const b of states) expect(canTransition(a, b), `${a}->${b}`).toBe(allowed.some(([x, y]) => x === a && y === b));
  });
  it('status only moves forward: terminal states have no exits', () => {
    expect(TRANSITIONS.REJECTED).toEqual([]);
    expect(TRANSITIONS.COMPLETED).toEqual([]);
  });
  it('handover codes are unambiguous and unique-looking', () => {
    const codes = new Set(Array.from({ length: 500 }, newHandoverCode));
    expect(codes.size).toBe(500);
    for (const c of codes) expect(c).toMatch(/^HX-[A-HJ-NP-Z2-9]{6}$/);
  });
});

describe('7-day deadline decision table (spec section 9)', () => {
  it.each([
    ['ACTIVE', [], 'TRANSFER'],
    ['ACTIVE', ['REJECTED'], 'TRANSFER'],
    ['PENDING_CLAIM', ['UNDER_REVIEW'], 'FLAG_FOR_ADMIN'],
    ['PENDING_CLAIM', ['PENDING'], 'FLAG_FOR_ADMIN'],
    ['PENDING_CLAIM', ['DISPUTED'], 'FLAG_FOR_ADMIN'],
    ['PENDING_CLAIM', ['APPROVED'], 'EXTEND_AND_ALERT'],
    ['PENDING_CLAIM', ['UNDER_REVIEW', 'APPROVED'], 'EXTEND_AND_ALERT'],
    ['RETURNED', ['COMPLETED'], 'NONE'],
  ])('%s with claims %j -> %s', (status, claims, action) => expect(deadlineAction(status, claims)).toBe(action));
});

describe('verification questions', () => {
  it('2-4 questions, deterministic, and never echo the private note', () => {
    const note = 'blue Meezan card, scratch on the back, sticker with initials ZK';
    const qs = generateQuestions({ category: 'WALLET', privateDetails: note });
    expect(qs.length).toBeGreaterThanOrEqual(2);
    expect(qs.length).toBeLessThanOrEqual(4);
    expect(generateQuestions({ category: 'WALLET', privateDetails: note })).toEqual(qs);
    const joined = qs.join(' ').toLowerCase();
    for (const secret of ['meezan', 'blue', 'zk', 'initials zk']) expect(joined).not.toContain(secret);
  });
  it('always returns at least 2 even with no private note', () =>
    expect(generateQuestions({ category: 'OTHER', privateDetails: '' }).length).toBe(2));
  it('different notes yield different follow-ups', () =>
    expect(
      generateQuestions({
        category: 'KEYS',
        privateDetails: 'toyota keychain attached',
      }),
    ).not.toEqual(generateQuestions({ category: 'KEYS', privateDetails: 'dent' })));
});

describe('admin dashboard recovery chart', () => {
  it('12 buckets, oldest first, percent returned', () => {
    const now = new Date(2026, 11, 10);
    const rows = [
      { created_at: new Date(2026, 11, 1), status: 'RETURNED' },
      { created_at: new Date(2026, 11, 2), status: 'ACTIVE' },
      { created_at: new Date(2026, 0, 5), status: 'RETURNED' },
      { created_at: new Date(2025, 0, 5), status: 'RETURNED' },
    ];
    const r = monthlyRecovery(rows, now);
    expect(r).toHaveLength(12);
    expect(r[11]).toBe(50);
    expect(r[0]).toBe(100); // Jan 2026 is the oldest bucket; Jan 2025 is outside the window
    expect(r[1]).toBe(0);
  });
});
