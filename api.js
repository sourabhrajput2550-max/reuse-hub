/* Thin wrapper around fetch that attaches the JWT and parses JSON errors */
const API = {
  token: localStorage.getItem('reuse_token'),

  setToken(token) {
    this.token = token;
    if (token) localStorage.setItem('reuse_token', token);
    else localStorage.removeItem('reuse_token');
  },

  async request(method, url, body) {
    const headers = { 'Content-Type': 'application/json' };
    if (this.token) headers.Authorization = `Bearer ${this.token}`;

    const res = await fetch(`/api${url}`, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Something went wrong. Please try again.');
    return data;
  },

  get: (url) => API.request('GET', url),
  post: (url, body) => API.request('POST', url, body),
  put: (url, body) => API.request('PUT', url, body),
  patch: (url, body) => API.request('PATCH', url, body),
};
