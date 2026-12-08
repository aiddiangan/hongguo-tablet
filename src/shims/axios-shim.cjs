// 纯 CJS axios 兼容层（esbuild 打包 CJS 调用方时 require('axios') 直接拿到函数）
//
// 背景：CapacitorHttp.enabled=true 时 window.fetch 被 patch，但其 native-bridge 对
// Uint8Array body 用 TextDecoder 解码成字符串（损坏加密二进制），且 dataType='binary'
// 在原生端不会被 base64 解码。经核对 @capacitor/android 源码，唯一能正确把字节发给
// 服务端的路径是：CapacitorHttp.request({ data: base64字符串, dataType:'file' })，
// 原生 setRequestBody 的 file 分支会 Base64.decode 后写原始字节。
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
function base64ToBytes(b64) {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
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

  const readTimeout = config.timeout || 30000;
  let status = 200, raw = '', respHeaders = {}, finalUrl = url;

  if (globalThis.__AXIOS_DEBUG__) console.log('[ax]', method, url.slice(0, 70), 'native', isNative, 'binary', isBinary);

  // webFetch: 视频等大二进制走 WebView 原生 fetch（CDN 允许 CORS），
  // ArrayBuffer 直达 JS，绕开 CapacitorHttp base64 桥接的静默截断。
  // 优先用 CapacitorWebFetch（patch 前保存的原始 fetch），否则用 window.fetch。
  if (config.webFetch) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), readTimeout);
    try {
      const rawFetch = (typeof window !== 'undefined' && window.CapacitorWebFetch) ||
        (typeof globalThis !== 'undefined' && globalThis.CapacitorWebFetch) ||
        (typeof window !== 'undefined' ? window.fetch.bind(window) : fetch);
      let res;
      try {
        res = await rawFetch(url, {
          method, headers, ...(fetchBody !== undefined ? { body: fetchBody } : {}),
          signal: ctrl.signal, redirect: 'follow',
        });
      } catch (e) {
        // 某些 WebView 禁止设置 User-Agent 等头，去掉后重试
        const safeHeaders = Object.assign({}, headers);
        delete safeHeaders['User-Agent']; delete safeHeaders['user-agent'];
        res = await rawFetch(url, {
          method, headers: safeHeaders, ...(fetchBody !== undefined ? { body: fetchBody } : {}),
          signal: ctrl.signal, redirect: 'follow',
        });
      }
      status = res.status;
      respHeaders = Object.fromEntries(res.headers.entries());
      finalUrl = res.url || url;
      if (config.responseType === 'arraybuffer') raw = await res.arrayBuffer();
      else raw = await res.text();
    } finally { clearTimeout(timer); }
  } else if (isNative && typeof CapacitorHttp.request === 'function') {
    const nativeHeaders = Object.assign({}, headers);
    let data = fetchBody;
    let dataType;
    if (isBinary) {
      data = bytesToBase64(fetchBody);
      dataType = 'file';
      // 原生 setRequestBody 里 application/json 分支排在 file 之前会抢先把
      // base64 当文本发送；gzip body 靠 Content-Encoding 解压，改成 octet-stream
      const ctKey = Object.keys(nativeHeaders).find(k => k.toLowerCase() === 'content-type');
      if (ctKey && /application\/json/i.test(nativeHeaders[ctKey])) {
        nativeHeaders[ctKey] = 'application/octet-stream';
      }
    }
    const res = await CapacitorHttp.request({
      method, url, headers: nativeHeaders,
      ...(data !== undefined ? { data } : {}),
      ...(dataType ? { dataType } : {}),
      readTimeout, connectTimeout: readTimeout,
      responseType: config.responseType === 'arraybuffer' ? 'arraybuffer' : 'text',
      shouldEncodeUrlParams: false,
    });
    status = res.status;
    respHeaders = res.headers || {};
    finalUrl = res.url || url;
    const ct = String((respHeaders['Content-Type'] || respHeaders['content-type'] || ''));
    let d = res.data;
    // 原生端 arraybuffer/blob 返回 base64 字符串；json 响应可能已被解析成对象
    if (config.responseType === 'arraybuffer') {
      if (typeof d === 'string') d = base64ToBytes(d).buffer;
      else if (d && d.buffer) d = d.buffer;
    } else if (typeof d !== 'string') {
      d = d == null ? '' : JSON.stringify(d);
    }
    raw = d;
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
      if (config.responseType === 'arraybuffer') raw = await res.arrayBuffer();
      else raw = await res.text();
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
    data = raw instanceof ArrayBuffer ? raw : (raw && raw.buffer ? raw.buffer : raw);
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
