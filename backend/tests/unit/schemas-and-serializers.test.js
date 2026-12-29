import { describe, it, expect } from 'vitest';
import { lostSchema, foundSchema, lostPatchSchema, decisionSchema, claimSubmitSchema, toInstant } from '../../src/utils/schemas.js';
import { publicFoundItem, ownFoundItem, ownLostItem, participantClaim } from '../../src/utils/serializers.js';
import { lostForm } from '../helpers/app.js';

// payload shape = exactly what ReportForm.jsx builds with FormData ('' for blanks, colors as a JSON string)
describe('request schemas accept what the frontend sends', () => {
  it('lost report', () => {
    const r = lostSchema.safeParse(lostForm({ confirm_duplicate: '' }));
    expect(r.success).toBe(true);
    expect(r.data.colors).toEqual(['Black']);
    expect(r.data.brand).toBeUndefined();
    expect(r.data.private_details).toBeUndefined();
  });
  it('found report', () => {
    const r = foundSchema.safeParse({
      ...lostForm(),
      public_description: 'Black wallet found at the library entrance',
      private_details: 'blue card inside',
      in_possession: 'no',
      handover_preference: '',
    });
    expect(r.success).toBe(true);
    expect(r.data.in_possession).toBe('no');
    expect(r.data.handover_preference).toBeUndefined();
  });
  it.each([
    ['name too short', { name: 'ab' }, 'Item name'],
    ['description too short', { description: 'short' }, 'Description'],
    ['4 colors', { colors: JSON.stringify(['a', 'b', 'c', 'd']) }, 'Up to 3'],
    ['no colors', { colors: '[]' }, 'at least one'],
    ['future date', { date: '2999-01-01' }, 'future'],
    ['bad category', { category: 'NOPE' }, 'category'],
  ])('rejects %s', (_n, over, msg) => {
    const r = lostSchema.safeParse(lostForm(over));
    expect(r.success).toBe(false);
    expect(r.error.issues.map((i) => i.message).join(' ')).toMatch(new RegExp(msg, 'i'));
  });
  it('flags NIC/card numbers with params.sensitive (-> 422)', () => {
    const r = lostSchema.safeParse(lostForm({ private_details: 'card 4111 1111 1111 1111' }));
    expect(r.error.issues.some((i) => i.params?.sensitive)).toBe(true);
  });
  it('strips HTML from text fields', () => expect(lostSchema.parse(lostForm({ name: '<b>Wallet</b> black' })).name).toBe('Wallet black'));
  it('time is combined with date in the campus timezone', () =>
    expect(toInstant('2026-12-01', '14:30').toISOString()).toBe('2026-12-01T09:30:00.000Z'));
  it('patch schema is strict and needs a reason to reject', () => {
    expect(
      lostPatchSchema.safeParse({
        status: 'RECOVERED',
        recovery_method: 'SELF',
      }).success,
    ).toBe(true);
    expect(lostPatchSchema.safeParse({ user_id: 'someone-else' }).success).toBe(false);
    expect(decisionSchema.safeParse({ decision: 'REJECTED' }).success).toBe(false);
    expect(
      decisionSchema.safeParse({
        decision: 'REJECTED',
        reason: 'Could not verify',
      }).success,
    ).toBe(true);
    expect(claimSubmitSchema.safeParse({ answers: JSON.stringify(['a', 'b']) }).success).toBe(true);
    expect(claimSubmitSchema.safeParse({ answers: JSON.stringify(['a']) }).success).toBe(false);
  });
});

describe('serialization layer is a whitelist (private fields cannot leak)', () => {
  const found = {
    id: 'f',
    name: 'n',
    category: 'WALLET',
    colors: ['Black'],
    brand: null,
    public_description: 'pub',
    private_details: 'v1:SECRET',
    photo_keys: ['uploads/u/k.jpg'],
    location: { name: 'Library' },
    found_at: new Date(),
    status: 'ACTIVE',
    created_at: new Date(),
    custody_deadline: new Date(),
    embedding: [1],
    user_id: 'u',
    is_flagged: true,
    flagged_reason: 'x',
    reference_code: 'r',
  };
  it('public item has no private/internal fields', () => {
    const out = JSON.stringify(publicFoundItem(found, { photoUrl: 'https://signed' }));
    for (const bad of ['private_details', 'SECRET', 'photo_keys', 'uploads/u', 'embedding', 'user_id', 'flagged', 'custody_deadline'])
      expect(out).not.toContain(bad);
    expect(out).toContain('"location":"Library"');
  });
  it("owner's view adds deadline/reference but still no private_details or storage keys", () => {
    const out = JSON.stringify(ownFoundItem(found));
    expect(out).toContain('custody_deadline');
    expect(out).not.toContain('private_details');
    expect(out).not.toContain('uploads/u');
  });
  it('lost report never returns the private detail', () => {
    const out = JSON.stringify(
      ownLostItem({
        id: 'l',
        name: 'n',
        category: 'WALLET',
        colors: [],
        description: 'd',
        location: { name: 'L' },
        private_details: 'v1:SECRET',
        photo_key: 'uploads/u/k',
        status: 'ACTIVE',
      }),
    );
    expect(out).not.toContain('SECRET');
    expect(out).not.toContain('uploads/u');
    expect(out).toContain('has_private_detail');
  });
  it('claim view hides the handover code until approval and never exposes answers', () => {
    const c = {
      id: 'c',
      status: 'UNDER_REVIEW',
      handover_code: 'HX-AAAAAA',
      verification_answers: { qa: [{ answer: 'v1:x' }] },
      evidence_keys: ['k'],
      admin_notes: 'n',
      claimant_id: 'a',
      found_item: { name: 'W', user_id: 'b' },
    };
    expect(participantClaim(c, 'a').handover_code).toBeNull();
    expect(participantClaim({ ...c, status: 'APPROVED' }, 'a').handover_code).toBe('HX-AAAAAA');
    const out = JSON.stringify(participantClaim({ ...c, status: 'APPROVED' }, 'a'));
    for (const bad of ['verification_answers', 'evidence_keys', 'admin_notes', 'v1:x']) expect(out).not.toContain(bad);
  });
});
