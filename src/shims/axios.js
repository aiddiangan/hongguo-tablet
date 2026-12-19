// axios 兼容层：优先走 CapacitorHttp（原生 OkHttp，绕过 CORS），
// 在纯浏览器/Node 下自动降级到 fetch（便于本地测试）。
// 支持原代码用到的：axios(config) / axios.post / axios.get、
// params、headers、timeout、signal、responseType(text/arraybuffer/json)、
// transformResponse、validateStatus、maxRedirects（忽略）。
import { Capacitor, CapacitorHttp } from '@capacitor/core';

const isNative = Capacitor.isNativePlatform();

function buildUrl(url, params) {
  if (!params || !Object.keys(params).length) return url;
  const u = new URL(url, 'https://placeholder.local');
  for (const [k, v] of Object.entries(params)) {
    if (v != null) u.searchParams.set(k, String(v));
  }
  return u.toString();
}

function bytesToBase64(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

/** 读二进制响应体。能流式读就边读边报真实进度（否则界面只能一直显示 0%，
 *  看起来就像卡死）；拿不到 ReadableStream 的老 WebView 退回 arrayBuffer。 */
async function readBinary(res, headers, onProgress) {
  const total = Number(headers['content-length'] || headers['Content-Length'] || 0) || 0;
  const body = res.body;
  if (body && typeof body.getReader === 'function') {
    const reader = body.getReader();
    const parts = [];
    let loaded = 0;
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value && value.length) {
          parts.push(value);
          loaded += value.length;
          if (onProgress) onProgress({ loaded, total });
        }
      }
    } catch (e) {
      try { reader.cancel(); } catch (_) { /* ignore */ }
      throw e;
    }
    const out = new Uint8Array(loaded);
    let off = 0;
    for (let i = 0; i < parts.length; i++) { out.set(parts[i], off); off += parts[i].length; }
    return out.buffer;
  }
  const buf = await res.arrayBuffer();
  if (onProgress) onProgress({ loaded: buf.byteLength, total });
  return buf;
}

async function request(config) {
  const method = (config.method || 'get').toUpperCase();
  const url = buildUrl(config.url || '', config.params);
  const headers = { ...(config.headers || {}) };
  const rawData = config.data;
  const isBinary = rawData != null && (ArrayBuffer.isView(rawData) || rawData instanceof ArrayBuffer);

  let fetchBody;
  if (rawData == null) fetchBody = undefined;
  else if (typeof rawData === 'string') fetchBody = rawData;
  else if (isBinary) fetchBody = rawData instanceof Uint8Array ? rawData : new Uint8Array(rawData);
  else if (/application\/x-www-form-urlencoded/i.test(headers['Content-Type'] || headers['content-type'] || '')) {
    fetchBody = Object.entries(rawData).map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&');
  } else fetchBody = JSON.stringify(rawData);

  // CapacitorHttp 原生只接受 string/JSON；二进制必须 base64 + dataType:'file'
  // （'binary' 分支不会做 base64 解码，会把字节数悄悄改掉）。
  const nativeHeaders = { ...headers };
  let nativeBody = isBinary ? bytesToBase64(fetchBody) : fetchBody;
  let dataType;
  if (isBinary) {
    dataType = 'file';
    const ctKey = Object.keys(nativeHeaders).find(k => k.toLowerCase() === 'content-type');
    if (ctKey && /application\/json/i.test(nativeHeaders[ctKey])) {
      nativeHeaders[ctKey] = 'application/octet-stream';
    }
  }

  const readTimeout = config.timeout || 30000;
  let status = 200, raw = '', respHeaders = {}, finalUrl = url;
  if (globalThis.__AXIOS_DEBUG__) console.log('[ax] method', method, 'url', url.slice(0, 70), 'isNative', isNative, 'bodyLen', fetchBody?.byteLength ?? String(fetchBody || '').length);

  if (config.webFetch) {
    // 视频等大二进制：CDN 允许 CORS，用 WebView 原始 fetch 直接拿 ArrayBuffer，
    // 完全绕开 CapacitorHttp 的 base64 桥接（那会把 8MB 视频静默截断/错位）。
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), readTimeout);
    // 外部可取消：连续点选集时上一个下载必须立刻中止，
    // 否则多路 8MB 并发会把 WebView 的连接数吃光 → 一直卡住 / Failed to fetch。
    if (config.signal) {
      if (config.signal.aborted) ctrl.abort();
      else config.signal.addEventListener('abort', () => ctrl.abort(), { once: true });
    }
    try {
      const rawFetch = (typeof window !== 'undefined' && window.CapacitorWebFetch) ||
        (typeof globalThis !== 'undefined' && globalThis.CapacitorWebFetch) ||
        (typeof window !== 'undefined' ? window.fetch.bind(window) : fetch);
      let res;
      try {
        res = await rawFetch(url, {
          method, headers, ...(fetchBody !== undefined ? { body: fetchBody } : {}),
          signal: ctrl.signal, redirect: 'follow',
          referrerPolicy: 'no-referrer',  // 视频CDN防盗链：WebView默认Referer会导致403
        });
      } catch (e) {
        // 某些 WebView 禁止设置 User-Agent 等头，去掉后重试
        const safeHeaders = { ...headers };
        delete safeHeaders['User-Agent']; delete safeHeaders['user-agent'];
        res = await rawFetch(url, {
          method, headers: safeHeaders, ...(fetchBody !== undefined ? { body: fetchBody } : {}),
          signal: ctrl.signal, redirect: 'follow', referrerPolicy: 'no-referrer',
        });
      }
      status = res.status;
      respHeaders = Object.fromEntries(res.headers.entries());
      finalUrl = res.url || url;
      if (status >= 400) {
        // 失败时读文本响应体，便于把 403 原因显示到界面诊断
        raw = await res.text().catch(() => '');
      } else if (config.responseType === 'arraybuffer') {
        raw = await readBinary(res, respHeaders, config.onDownloadProgress);
      } else raw = await res.text();
    } catch (e) {
      // 中止（超时/被新请求取代）统一成可识别的错误，避免把 "AbortError" 直接抛给界面
      if (ctrl.signal.aborted || /abort/i.test(String(e && e.name))) {
        const err = new Error('download aborted');
        err.aborted = true;
        throw err;
      }
      // WebView 在连接耗尽/断网时抛的就是 "Failed to fetch"，加个可读前缀
      if (e && /failed to fetch|network/i.test(String(e.message || ''))) {
        const err = new Error('网络请求失败：' + (e.message || 'Failed to fetch'));
        err.network = true;
        throw err;
      }
      throw e;
    } finally { clearTimeout(timer); }
  } else if (isNative && typeof CapacitorHttp.request === 'function') {
    const res = await CapacitorHttp.request({
      method, url, headers: nativeHeaders,
      ...(nativeBody !== undefined ? { data: nativeBody } : {}),
      ...(dataType ? { dataType } : {}),
      readTimeout, connectTimeout: readTimeout,
      responseType: 'text',
      shouldEncodeUrlParams: false,
    });
    status = res.status;
    respHeaders = res.headers || {};
    finalUrl = res.url || url;
    raw = typeof res.data === 'string' ? res.data : JSON.stringify(res.data ?? '');
  } else {
    // 浏览器/fetch 降级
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
        signal: ctrl.signal,
        redirect: 'follow',
      });
      status = res.status;
      respHeaders = Object.fromEntries(res.headers.entries());
      finalUrl = res.url || url;
      raw = await res.text();
    } finally { clearTimeout(timer); }
  }

  const validate = config.validateStatus ? config.validateStatus(status) : (status >= 200 && status < 300);
  if (!validate) {
    let detail = '';
    if (typeof raw === 'string' && raw) {
      try { const j = JSON.parse(raw); detail = j.message || j.msg || j.detail || ''; } catch (_) { detail = raw.slice(0, 120); }
    }
    const err = new Error('Request failed with status code ' + status + (detail ? ' :: ' + detail : ''));
    err.response = { status, data: raw, headers: respHeaders, config };
    err.config = config;
    throw err;
  }

  // transformResponse：原代码用它跳过 JSON 解析（transformResponse: [(d)=>d]）
  let data = raw;
  const rt = config.responseType || 'json';
  if (rt === 'arraybuffer') {
    if (raw instanceof ArrayBuffer) data = raw;
    else if (ArrayBuffer.isView(raw)) data = raw.buffer;
    else {
      const bytes = new Uint8Array(raw.length);
      for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i) & 255;
      data = bytes.buffer;
    }
  } else if (rt === 'json' && !config.transformResponse) {
    try { data = JSON.parse(raw); } catch (_) { data = raw; }
  } else if (rt === 'text') {
    data = raw;
  }
  if (Array.isArray(config.transformResponse)) {
    for (const fn of config.transformResponse) { try { data = fn(data); } catch (_) {} }
  }

  return { status, statusText: '', data, headers: respHeaders, config, request: {}, url: finalUrl };
}

function axios(config) { return request(config); }
axios.request = request;
axios.get = (url, config) => request({ ...(config || {}), method: 'GET', url });
axios.post = (url, data, config) => request({ ...(config || {}), method: 'POST', url, data });
axios.put = (url, data, config) => request({ ...(config || {}), method: 'PUT', url, data });
axios.defaults = { headers: {} };

export default axios;
