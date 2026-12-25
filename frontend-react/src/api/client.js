/**
 * Single centralized API helper for SmartSchool React frontend.
 * - Reads API base URL strictly from VITE_API_URL (defaults to http://127.0.0.1:5000/api).
 * - Always sends credentials: 'include' so HTTP-only JWT cookies work cleanly.
 */
const API_BASE_URL = (import.meta.env.VITE_API_URL || 'http://127.0.0.1:5000/api')
  .trim()
  .replace(/\/+$/, '');

export async function apiRequest(path, options = {}) {
  const { body, headers = {}, method = 'GET', ...rest } = options;
  const isFormData = typeof FormData !== 'undefined' && body instanceof FormData;

  const finalHeaders = {
    Accept: 'application/json',
    ...(!isFormData && body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    ...headers,
  };

  let res;
  try {
    res = await fetch(`${API_BASE_URL}${path}`, {
      method,
      credentials: 'include',
      headers: finalHeaders,
      body: isFormData ? body : body !== undefined ? JSON.stringify(body) : undefined,
      ...rest,
    });
  } catch {
    return {
      ok: false,
      status: 0,
      data: {
        success: false,
        message: `Could not reach the backend API (${API_BASE_URL}). Ensure the Express server is running on port 5000.`,
      },
    };
  }

  const data = await res.json().catch(() => ({}));
  return {
    ok: res.ok && data.success !== false,
    status: res.status,
    data,
  };
}

export { API_BASE_URL };
