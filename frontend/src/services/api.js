import { API_URL, USE_MOCKS } from '../utils/constants';
import { mockRoutes } from './mock';
export class ApiError extends Error { constructor(status, data) { super(data?.message || 'Something went wrong'); this.status = status; this.data = data; } }
async function request(method, path, body) {
  if (USE_MOCKS) { await new Promise((r) => setTimeout(r, 250)); return mockRoutes(method, path.split('?')[0] === '/search' ? path : path, body); }
  const isForm = body instanceof FormData;
  const res = await fetch(`${API_URL}/api/v1${path}`, {
    method, credentials: 'include',
    headers: body && !isForm ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? (isForm ? body : JSON.stringify(body)) : undefined,
  });
  const data = res.status === 204 ? null : await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(res.status, data);
  return data;
}
export const api = { get: (p) => request('GET', p), post: (p, b) => request('POST', p, b), patch: (p, b) => request('PATCH', p, b), del: (p) => request('DELETE', p) };
export const loginWithGoogle = () => { window.location.href = `${API_URL}/auth/google`; };
