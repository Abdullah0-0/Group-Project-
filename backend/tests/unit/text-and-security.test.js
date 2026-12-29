import { describe, it, expect } from 'vitest';
import { trigramSimilarity, expandTerms, normalize } from '../../src/utils/text.js';
import { encrypt, decrypt, loadKey, tryDecrypt } from '../../src/utils/crypto.js';
import { toPlainText } from '../../src/utils/sanitize.js';
import { assertNoSensitive, findSensitive } from '../../src/utils/sensitiveGuard.js';
import { toCsv } from '../../src/utils/csv.js';

describe('text matching helpers', () => {
  it('trigram similarity equals the documented pg_trgm value', () => {
    expect(trigramSimilarity('word', 'two words')).toBeCloseTo(0.363636, 5);
    expect(trigramSimilarity('wallet', 'wallet')).toBe(1);
    expect(trigramSimilarity('wallet', 'zzzz')).toBe(0);
  });
  it('normalises case, punctuation and whitespace', () => expect(normalize('  HP,  Laptop!! ')).toBe('hp laptop'));
  it('synonyms: searching "mobile" matches "phone"', () => {
    expect(expandTerms('mobile')).toContain('phone');
    expect(trigramSimilarity(expandTerms('mobile'), expandTerms('phone'))).toBe(1);
  });
  it('abbreviation expansion: HP -> hewlett packard', () => expect(expandTerms('HP laptop')).toContain('hewlett packard'));
  it('unrelated words are not conflated', () =>
    expect(trigramSimilarity(expandTerms('umbrella'), expandTerms('laptop'))).toBeLessThan(0.2));
});

describe('encryption (AES-256-GCM)', () => {
  it('round-trips unicode text and never repeats a ciphertext', () => {
    const a = encrypt('سکریچ on the back, blue case'),
      b = encrypt('سکریچ on the back, blue case');
    expect(decrypt(a)).toBe('سکریچ on the back, blue case');
    expect(a).not.toBe(b);
    expect(a.startsWith('v1:')).toBe(true);
  });
  it('rejects tampered ciphertext', () => {
    const c = encrypt('secret');
    const raw = Buffer.from(c.slice(3), 'base64');
    raw[raw.length - 1] ^= 1;
    expect(() => decrypt('v1:' + raw.toString('base64'))).toThrow();
    expect(tryDecrypt('v1:' + raw.toString('base64'))).toBeNull();
  });
  it('empty values are not encrypted; bad keys fail loudly', () => {
    expect(encrypt('')).toBeNull();
    expect(encrypt(null)).toBeNull();
    expect(() => loadKey('too-short')).toThrow(/32 bytes/);
    expect(() => loadKey('')).toThrow(/not set/);
    expect(loadKey('a'.repeat(64)).length).toBe(32);
  });
});

describe('sanitising and the sensitive-data guard', () => {
  it('strips HTML and keeps plain text readable', () => {
    expect(toPlainText('Tom & Jerry <script>alert(1)</script><b>hi</b>')).toBe('Tom & Jerry hi');
    expect(toPlainText('<img src=x onerror=alert(1)>ok')).toBe('ok');
    expect(toPlainText('a\u0000b')).toBe('ab');
  });
  it.each([
    ['NIC with dashes', 'id 17301-1234567-1'],
    ['NIC without dashes', 'cnic 1730112345671'],
    ['passport', 'passport AB1234567'],
    ['card with spaces', 'card 4111 1111 1111 1111'],
    ['card with dashes', '4111-1111-1111-1111'],
  ])('blocks %s', (_n, text) => expect(findSensitive(text)).toBeTruthy());
  it('allows ordinary descriptions', () =>
    expect(
      assertNoSensitive({
        a: 'Black wallet with 3 cards and Rs 500',
        b: 'Room 204, 2nd floor',
      }),
    ).toBeNull());
  it('names the offending field', () => expect(assertNoSensitive({ private_details: 'NIC 17301-1234567-1' })).toMatch(/private_details/));
});

describe('CSV export', () => {
  it('quotes commas/newlines and defuses spreadsheet formulas', () => {
    const csv = toCsv([
      {
        a: 'x,y',
        b: '=HYPERLINK("http://evil")',
        c: 'line\nbreak',
        d: null,
        e: new Date('2026-01-01T00:00:00Z'),
      },
    ]);
    expect(csv).toContain('"x,y"');
    expect(csv).toContain("'=HYPERLINK");
    expect(csv).toContain('"line\nbreak"');
    expect(csv).toContain('2026-01-01T00:00:00.000Z');
  });
});

