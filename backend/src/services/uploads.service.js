import sharp from 'sharp';
import { randomUUID } from 'node:crypto';
import { uploadObject, removeObjects, createSignedUrl } from '../lib/supabaseStorage.js';
import { detectFileTypes } from '../middleware/upload.js';
import { httpError } from '../middleware/errorHandler.js';

export const ITEM_PHOTOS_BUCKET = 'item-photos';
export const CLAIM_EVIDENCE_BUCKET = 'claim-evidence';

export async function cleanImage(buffer, mime) {
  const img = sharp(buffer, { limitInputPixels: 40_000_000 }).rotate().resize({ width: 1920, withoutEnlargement: true });
  if (mime === 'image/png') return img.png().toBuffer();
  if (mime === 'image/webp') return img.webp().toBuffer();
  return img.jpeg({ quality: 85 }).toBuffer();
}

export async function processAndStore(files, userId, { allowPdf = false } = {}) {
  if (!files?.length) return [];
  await detectFileTypes(files, { allowPdf });
  const bucket = allowPdf ? CLAIM_EVIDENCE_BUCKET : ITEM_PHOTOS_BUCKET;
  const keys = [];
  try {
    for (const file of files) {
      const isPdf = file.detectedMime === 'application/pdf';
      let body = file.buffer;
      if (!isPdf) {
        try {
          body = await cleanImage(file.buffer, file.detectedMime);
        } catch {
          throw httpError(400, `"${file.originalname}" could not be processed as an image`);
        }
      }
      const path = `uploads/${userId}/${randomUUID()}.${file.detectedExt}`;
      await uploadObject(bucket, path, body, file.detectedMime);
      keys.push(path);
    }
  } catch (error) {
    await deleteFiles(keys, bucket);
    throw error;
  }
  return keys;
}

export async function deleteFiles(keys = [], bucket = ITEM_PHOTOS_BUCKET) {
  const paths = keys.filter(Boolean);
  if (!paths.length) return;
  try {
    await removeObjects(bucket, paths);
  } catch (error) {
    console.error('[uploads] Supabase Storage delete failed:', error.message);
    // The retention worker is the durable deletion path; transient immediate cleanup errors are logged.
  }
}

export const fileIdFor = (path) => Buffer.from(path, 'utf8').toString('base64url');
export const keyFromFileId = (id) => {
  try {
    const path = Buffer.from(id, 'base64url').toString('utf8');
    return /^uploads\/[\w-]+\/[\w-]+\.\w+$/.test(path) ? path : null;
  } catch {
    return null;
  }
};

export async function signedUrlOrNull(path, bucket = ITEM_PHOTOS_BUCKET) {
  if (!path) return null;
  try {
    return await createSignedUrl(bucket, path, 900);
  } catch (error) {
    console.error('[uploads] signed URL failed:', error.message);
    return null;
  }
}
export async function presignGetSafe(path, bucket = ITEM_PHOTOS_BUCKET) {
  if (!path) throw httpError(404, 'File not found');
  try {
    return await createSignedUrl(bucket, path, 900);
  } catch (error) {
    if (error.status) throw error;
    throw httpError(503, 'Supabase Storage could not create a signed URL');
  }
}
