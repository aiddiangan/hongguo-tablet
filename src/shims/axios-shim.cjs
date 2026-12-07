// 纯 CJS axios 兼容层（esbuild 打包 CJS 调用方时 require('axios') 直接拿到函数）
const { Capacitor, CapacitorHttp } = require('@capacitor/core');
const isNative = Capacitor.isNativePlatform();

function buildUrl(url, params) {
  if (!params || !Object.keys(params).length) return url;
  const u = new URL(url, 'https://placeholder.local');
  for (const [k, v] of Object.entries(params)) if (v != null) u.searchParams.set(k, String(v));
  return u.toString();
}
function bytesToBase64(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

async function request(config) {
  const method = (config.method || 'get').toUpperCase();
  const url = buildUrl(config.url || '', config.params);
  const headers = Object.assign({}, config.headers || {});
  const rawData = config.data;
  const isBinary = rawData != null && (ArrayBuffer.isView(rawData) || rawData instanceof ArrayBuffer);

  let fetchBody;
  if (rawData == null) fetchBody = undefined;
  else if (typeof rawData === 'string') fetchBody = rawData;
  else if (isBinary) fetchBody = rawData instanceof Uint8Array ? rawData : new Uint8Array(rawData);
  else if (/application\/x-www-form-urlencoded/i.test(headers['Content-Type'] || headers['content-type'] || '')) {
    fetchBody = Object.entries(rawData).map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&');
  } else fetchBody = JSON.stringify(rawData);

  const nativeBody = isBinary ? bytesToBase64(fetchBody) : fetchBody;
  const dataType = isBinary ? 'binary' : undefined;
  const readTimeout = config.timeout || 30000;
  let status = 200, raw = '', respHeaders = {}, finalUrl = url;

  if (globalThis.__AXIOS_DEBUG__) console.log('[ax]', method, url.slice(0, 70), 'native', isNative);

  if (isNative && typeof CapacitorHttp.request === 'function') {
    const res = await CapacitorHttp.request({
      method, url, headers,
      ...(nativeBody !== undefined ? { data: nativeBody } : {}),
      ...(dataType ? { dataType } : {}),
      readTimeout, connectTimeout: readTimeout,
      responseType: 'text', shouldEncodeUrlParams: false,
    });
    status = res.status;
    respHeaders = res.headers || {};
    finalUrl = res.url || url;
    raw = typeof res.data === 'string' ? res.data : JSON.stringify(res.data ?? '');
  } else {
    const ctrl = new AbortController();
    if (config.signal) {
      if (config.signal.aborted) ctrl.abort();
      else config.signal.addEventListener('abort', () => ctrl.abort(), { once: true });
    }
    const timer = setTimeout(() => ctrl.abort(), readTimeout);
    try {
      const res = await fetch(url, {
        method, headers,
        ...(fetchBody !== undefined ? { body: fetchBody } : {}),
        signal: ctrl.signal, redirect: 'follow',
      });
      status = res.status;
      respHeaders = Object.fromEntries(res.headers.entries());
      finalUrl = res.url || url;
      raw = await res.text();
    } finally { clearTimeout(timer); }
  }

  const validate = config.validateStatus ? config.validateStatus(status) : (status >= 200 && status < 300);
  if (!validate) {
    const err = new Error('Request failed with status code ' + status);
    err.response = { status, data: raw, headers: respHeaders, config };
    err.config = config;
    throw err;
  }

  let data = raw;
  const rt = config.responseType || 'json';
  if (rt === 'arraybuffer') {
    const bytes = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i) & 255;
    data = bytes.buffer;
  } else if (rt === 'json' && !config.transformResponse) {
    try { data = JSON.parse(raw); } catch (_) { data = raw; }
  }
  if (Array.isArray(config.transformResponse)) {
    for (const fn of config.transformResponse) { try { data = fn(data); } catch (_) {} }
  }
  return { status, statusText: '', data, headers: respHeaders, config, request: {}, url: finalUrl };
}

function axios(config) { return request(config); }
axios.request = request;
axios.get = (url, config) => request(Object.assign({}, config || {}, { method: 'GET', url }));
axios.post = (url, data, config) => request(Object.assign({}, config || {}, { method: 'POST', url, data }));
axios.put = (url, data, config) => request(Object.assign({}, config || {}, { method: 'PUT', url, data }));
axios.defaults = { headers: {} };

module.exports = axios;
