import { httpError } from '../middleware/errorHandler.js';

const base = () => String(process.env.SUPABASE_URL || '').replace(/\/$/, '');
const key = () => process.env.SUPABASE_SERVICE_ROLE_KEY;

function assertConfigured() {
  if (!base() || !key()) throw httpError(503, 'Supabase Storage is not configured on this server');
}

function headers(extra = {}) {
  return {
    apikey: key(),
    Authorization: `Bearer ${key()}`,
    ...extra,
  };
}

export async function uploadObject(bucket, path, body, contentType) {
  assertConfigured();
  const response = await fetch(`${base()}/storage/v1/object/${encodeURIComponent(bucket)}/${path.split('/').map(encodeURIComponent).join('/')}`, {
    method: 'POST',
    headers: headers({
      'Content-Type': contentType,
      'x-upsert': 'false',
      'Cache-Control': 'private, max-age=0, no-store',
    }),
    body,
  });
  if (!response.ok) {
    const detail = await response.text();
    throw new Error(`Supabase Storage upload failed (${response.status}): ${detail.slice(0, 300)}`);
  }
}

export async function removeObjects(bucket, paths) {
  if (!paths?.length) return;
  assertConfigured();
  const response = await fetch(`${base()}/storage/v1/object/${encodeURIComponent(bucket)}`, {
    method: 'DELETE',
    headers: headers({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ prefixes: paths }),
  });
  if (!response.ok) {
    const detail = await response.text();
    throw new Error(`Supabase Storage delete failed (${response.status}): ${detail.slice(0, 300)}`);
  }
}

export async function createSignedUrl(bucket, path, expiresIn = 900) {
  assertConfigured();
  const response = await fetch(`${base()}/storage/v1/object/sign/${encodeURIComponent(bucket)}/${path.split('/').map(encodeURIComponent).join('/')}`, {
    method: 'POST',
    headers: headers({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ expiresIn }),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.message || `Supabase Storage signing failed (${response.status})`);
  const signed = payload.signedURL || payload.signedUrl;
  if (!signed) throw new Error('Supabase Storage did not return a signed URL');
  return signed.startsWith('http') ? signed : `${base()}/storage/v1${signed.startsWith('/') ? '' : '/'}${signed}`;
}
