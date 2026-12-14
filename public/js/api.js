// Pembungkus fetch: JSON, upload, dan penanganan sesi berakhir.
export class ApiError extends Error {
  constructor(message, status, data) { super(message); this.status = status; this.data = data || {}; }
}

async function request(method, url, { body, form } = {}) {
  const opt = { method, headers: {}, credentials: 'same-origin' };
  if (form) opt.body = form;
  else if (body !== undefined) { opt.headers['Content-Type'] = 'application/json'; opt.body = JSON.stringify(body); }
  let res;
  try { res = await fetch(url, opt); } catch { throw new ApiError('Tidak dapat terhubung ke server.', 0); }
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && !url.startsWith('/api/auth/')) { location.href = '/login'; throw new ApiError(data.error || 'Sesi berakhir.', 401, data); }
  if (!res.ok) throw new ApiError(data.error || 'Terjadi kesalahan.', res.status, data);
  return data;
}

export const api = {
  get: url => request('GET', url),
  post: (url, body = {}) => request('POST', url, { body }),
  put: (url, body = {}) => request('PUT', url, { body }),
  del: url => request('DELETE', url),
  upload: (url, form) => request('POST', url, { form })
};
