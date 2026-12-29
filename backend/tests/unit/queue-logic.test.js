import { describe, it, expect } from 'vitest';
import {
  backoffSeconds,
  shouldDeadLetter,
  constantTimeEqual,
  parseMessage,
  MAX_ATTEMPTS,
} from '../../../supabase/functions/delete-files/queue-logic.ts';

describe('file-deletion queue logic', () => {
  it('backs off exponentially like the old BullMQ setup (5s, 10s, 20s)', () => {
    expect([1, 2, 3, 4].map(backoffSeconds)).toEqual([5, 10, 20, 40]);
    expect(backoffSeconds(0)).toBe(5);
  });
  it(`dead-letters from attempt ${MAX_ATTEMPTS}`, () => {
    expect([1, 2, 3, 4].map(shouldDeadLetter)).toEqual([false, false, true, true]);
  });
  it('compares secrets safely', () => {
    expect(constantTimeEqual('abc123', 'abc123')).toBe(true);
    expect(constantTimeEqual('abc123', 'abc124')).toBe(false);
    expect(constantTimeEqual('abc', 'abcd')).toBe(false);
    expect(constantTimeEqual('', '')).toBe(false); // an empty/missing secret never authenticates
    expect(constantTimeEqual(undefined, 'x')).toBe(false);
  });
  it('accepts exactly what the SQL job writes', () => {
    const msg = { bucket: 'item-photos', paths: ['uploads/3f2b1c6e-1111/aaaa-bbbb.jpg', 'uploads/u-1/c3d4.webp'] };
    expect(parseMessage(msg)).toEqual(msg);
    expect(parseMessage({ bucket: 'claim-evidence', paths: ['uploads/u/x-1.pdf'] }).bucket).toBe('claim-evidence');
  });
  it.each([
    ['unknown bucket', { bucket: 'public-assets', paths: ['uploads/u/a.jpg'] }],
    ['path traversal', { bucket: 'item-photos', paths: ['uploads/../secret.jpg'] }],
    ['not under uploads/', { bucket: 'item-photos', paths: ['other/u/a.jpg'] }],
    ['wildcard-looking path', { bucket: 'item-photos', paths: ['uploads/u/*.jpg'] }],
    ['empty list', { bucket: 'item-photos', paths: [] }],
    ['more than 1000 paths', { bucket: 'item-photos', paths: Array.from({ length: 1001 }, (_, i) => `uploads/u/${i}.jpg`) }],
    ['paths not a list', { bucket: 'item-photos', paths: 'uploads/u/a.jpg' }],
    ['a non-string path', { bucket: 'item-photos', paths: [42] }],
    ['not an object', 'delete everything'],
    ['null', null],
  ])('rejects %s', (_n, msg) => expect(() => parseMessage(msg)).toThrow());
});
