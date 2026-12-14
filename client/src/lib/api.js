// API client: JSON requests with the session token, bilingual errors, file uploads and protected file downloads.
let token = null;
try { token = localStorage.getItem('gs_token'); } catch (_) { /* storage unavailable */ }
const listeners = new Set();

export const getToken = () => token;
export function setToken(t) {
  token = t;
  try { t ? localStorage.setItem('gs_token', t) : localStorage.removeItem('gs_token'); } catch (_) { /* ignore */ }
}
export const onUnauthorized = fn => { listeners.add(fn); return () => listeners.delete(fn); };

export class ApiError extends Error {
  constructor(status, body) {
    super(body && body.error ? body.error : 'Request failed');
    this.status = status; this.bn = (body && body.error_bn) || this.message; this.body = body;
  }
  text(lang) { return lang === 'bn' ? this.bn : this.message; }
}

export async function api(path, { method = 'GET', body, form, signal } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  let payload;
  if (form) payload = form;
  else if (body !== undefined) { headers['Content-Type'] = 'application/json'; payload = JSON.stringify(body); }
  let res;
  try { res = await fetch('/api' + path, { method, headers, body: payload, signal }); }
  catch (e) {
    if (e.name === 'AbortError') throw e;
    throw new ApiError(0, { error: 'Cannot reach the GramSheba server. Check your connection.', error_bn: 'গ্রামসেবা সার্ভারে সংযোগ করা যাচ্ছে না। সংযোগ পরীক্ষা করুন।' });
  }
  const data = res.status === 204 ? null : await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && token) listeners.forEach(fn => fn());
    throw new ApiError(res.status, data);
  }
  return data;
}

// Files behind authentication (documents, photos) are fetched with the token and shown as blob URLs.
export async function fetchBlobUrl(path) {
  const res = await fetch('/api' + path, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  if (!res.ok) { const b = await res.json().catch(() => ({})); throw new ApiError(res.status, b); }
  return URL.createObjectURL(await res.blob());
}
export async function downloadFile(path, filename) {
  const url = await fetchBlobUrl(path);
  const a = document.createElement('a'); a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
