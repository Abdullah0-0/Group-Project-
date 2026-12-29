import multer from 'multer';
import { fileTypeFromBuffer } from 'file-type';
import { httpError } from './errorHandler.js';

export const IMAGE_MIMES = ['image/jpeg', 'image/png', 'image/webp'];
export const DOC_MIMES = [...IMAGE_MIMES, 'application/pdf'];

// memoryStorage: nothing is ever written to local disk. The MIME filter here is only a first pass.
const make = ({ maxBytes, maxFiles, mimes }) =>
  multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: maxBytes, files: maxFiles },
    fileFilter: (_req, file, cb) => (mimes.includes(file.mimetype) ? cb(null, true) : cb(httpError(400, 'Unsupported file type'))),
  });
export const imageUpload = (field, maxFiles) => make({ maxBytes: 5 * 1024 * 1024, maxFiles, mimes: IMAGE_MIMES }).array(field, maxFiles);
export const evidenceUpload = (field = 'evidence') => make({ maxBytes: 10 * 1024 * 1024, maxFiles: 3, mimes: DOC_MIMES }).array(field, 3);

/** Step 2 of the pipeline: trust the bytes, never the client-supplied MIME type. */
export async function detectFileTypes(files, { allowPdf = false } = {}) {
  const allowed = allowPdf ? DOC_MIMES : IMAGE_MIMES;
  for (const f of files) {
    const t = await fileTypeFromBuffer(f.buffer);
    if (!t || !allowed.includes(t.mime))
      throw httpError(400, `"${f.originalname}" is not a valid ${allowPdf ? 'image or PDF' : 'JPEG, PNG or WebP image'}`);
    f.detectedMime = t.mime;
    f.detectedExt = t.ext;
  }
  return files;
}
