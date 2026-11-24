// Wraps fetch to count requests and downloaded bytes.
export const stats = { requests: 0, bytes: 0, byMethod: {} };
const real = globalThis.fetch;
globalThis.fetch = async (url, init = {}) => {
  const res = await real(url, init);
  stats.requests++;
  const m = init.method || "GET";
  stats.byMethod[m] = (stats.byMethod[m] || 0) + 1;
  const buf = await res.arrayBuffer();
  stats.bytes += buf.byteLength;
  return new Response(res.status === 204 || res.status === 304 || (res.status >= 300 && res.status < 400 && !buf.byteLength) ? null : buf, { status: res.status, headers: res.headers });
};
