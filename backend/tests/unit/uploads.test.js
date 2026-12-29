import { describe, it, expect } from 'vitest';
import sharp from 'sharp';
import { detectFileTypes } from '../../src/middleware/upload.js';
import { cleanImage, processAndStore, keyFromFileId, fileIdFor } from '../../src/services/uploads.service.js';
import { jpeg, png, fakePdf } from '../helpers/app.js';

const file = (buffer, name = 'a.jpg', mimetype = 'image/jpeg') => ({
  buffer,
  originalname: name,
  mimetype,
});

describe('magic-byte validation ignores the client-supplied MIME type', () => {
  it('accepts real JPEG and PNG', async () => {
    const fs = [file(await jpeg()), file(await png(), 'b.png', 'image/png')];
    await detectFileTypes(fs);
    expect(fs.map((f) => f.detectedMime)).toEqual(['image/jpeg', 'image/png']);
  });
  it('rejects text renamed to .jpg and labelled image/jpeg', async () => {
    await expect(detectFileTypes([file(Buffer.from('<?php system($_GET[1]); ?>'), 'shell.jpg')])).rejects.toMatchObject({ status: 400 });
  });
  it('rejects a ZIP/executable disguised as an image', async () => {
    await expect(detectFileTypes([file(Buffer.concat([Buffer.from([0x50, 0x4b, 3, 4]), Buffer.alloc(64)]))])).rejects.toMatchObject({
      status: 400,
    });
    await expect(detectFileTypes([file(Buffer.concat([Buffer.from('MZ'), Buffer.alloc(64)]))])).rejects.toMatchObject({ status: 400 });
  });
  it('PDF only for claim evidence', async () => {
    await expect(detectFileTypes([file(fakePdf(), 'x.pdf', 'application/pdf')])).rejects.toMatchObject({ status: 400 });
    const ok = [file(fakePdf(), 'x.pdf', 'application/pdf')];
    await detectFileTypes(ok, { allowPdf: true });
    expect(ok[0].detectedMime).toBe('application/pdf');
  });
});

describe('image cleaning (EXIF/GPS stripped, orientation applied, size capped)', () => {
  it('removes EXIF metadata', async () => {
    const withExif = await jpeg({
      exif: {
        IFD0: { Copyright: 'secret-owner', ImageDescription: 'home address' },
      },
    });
    expect((await sharp(withExif).metadata()).exif).toBeTruthy(); // precondition: the input really has EXIF
    const out = await cleanImage(withExif, 'image/jpeg');
    expect((await sharp(out).metadata()).exif).toBeUndefined();
    expect(out.toString('latin1')).not.toContain('secret-owner');
  });
  it('applies EXIF orientation before stripping it', async () => {
    const rotated = await sharp({
      create: { width: 80, height: 40, channels: 3, background: '#0a0' },
    })
      .jpeg()
      .withMetadata({ orientation: 6 })
      .toBuffer();
    const out = await sharp(await cleanImage(rotated, 'image/jpeg')).metadata();
    expect([out.width, out.height]).toEqual([40, 80]); // 90deg rotation applied
    expect(out.orientation).toBeUndefined();
  });
  it('downsizes anything wider than 1920px but never enlarges', async () => {
    const big = await sharp({
      create: { width: 3000, height: 100, channels: 3, background: '#000' },
    })
      .jpeg()
      .toBuffer();
    expect((await sharp(await cleanImage(big, 'image/jpeg')).metadata()).width).toBe(1920);
    expect((await sharp(await cleanImage(await jpeg(), 'image/jpeg')).metadata()).width).toBe(64);
  });
  it('keeps PNG as PNG', async () => expect((await sharp(await cleanImage(await png(), 'image/png')).metadata()).format).toBe('png'));
});

describe('store step', () => {
  it('uses uploads/{userId}/{uuid}.{ext} keys and stores the cleaned bytes', async () => {
    const original = await jpeg({ exif: { IFD0: { Copyright: 'leak' } } });
    const [key] = await processAndStore([file(original)], 'user-1');
    expect(key).toMatch(/^uploads\/user-1\/[0-9a-f-]{36}\.jpg$/);
    const stored = globalThis.__objects.get(key);
    expect(stored.type).toBe('image/jpeg');
    expect((await sharp(stored.body).metadata()).exif).toBeUndefined();
  });
  it('rolls back earlier uploads when a later file is invalid', async () => {
    await expect(processAndStore([file(await jpeg()), file(Buffer.from('not an image'), 'bad.jpg')], 'user-1')).rejects.toMatchObject({
      status: 400,
    });
    expect(globalThis.__objects.size).toBe(0);
  });
  it('file ids are opaque but reversible, and refuse anything that is not an upload key', () => {
    const key = 'uploads/u-1/3f2b1c6e-1111-4222-8333-444455556666.jpg';
    expect(keyFromFileId(fileIdFor(key))).toBe(key);
    expect(keyFromFileId(Buffer.from('../../etc/passwd').toString('base64url'))).toBeNull();
    expect(keyFromFileId(Buffer.from('uploads/../x.jpg').toString('base64url'))).toBeNull();
  });
});
