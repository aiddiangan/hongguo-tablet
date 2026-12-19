// 红果账号：官网扫码登录 + 云端「追更 / 预约」读取。
// 登录 Cookie 由 CapacitorHttp 的原生 Cookie 管理器持久化，JS 这里只保存昵称缓存。
import axios from './shims/axios.js';
import { CapacitorCookies } from '@capacitor/core';
import { Buffer } from 'buffer';
import { gzipSync, gunzipSync } from 'fflate';
import appSource from './native/app-source.bundle.js';

const { signedAccountRequest, getAccountIdentity, getWebDeviceCookies, requestJson, preserveLargeJsonIntegers } = appSource;

const WEB_BASE = 'https://hongguoduanju.com';
const WEB_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36';
const WEB_QUERY = {
  aid: '513755', passport_jssdk_version: '3.4.10', passport_jssdk_type: 'normal',
  account_sdk_source: 'web', is_from_ttaccountsdk: '1', language: 'zh',
};
const PROFILE_KEY = 'greenleaf_account_profile_v1';
const COOKIE_KEY = 'greenleaf_account_cookies_v1';
const ACCOUNT_HOST = 'api5-normal-sinfonlineb.fqnovel.com';
const FAVORITES_HOST = 'api5-normal-lq.fqnovel.com';

let login = null;
let smsFlow = null;
let accessToken = '';
const cookies = new Map();

const ATTRS = /^(expires|path|domain|max-age|secure|httponly|samesite|priority)$/i;

function loadCookies() {
  try {
    const obj = JSON.parse(localStorage.getItem(COOKIE_KEY) || '{}');
    cookies.clear();
    for (const [name, value] of Object.entries(obj || {})) if (name && value) cookies.set(name, value);
  } catch (_) { /* 忽略 */ }
}

function saveCookies() {
  try { localStorage.setItem(COOKIE_KEY, JSON.stringify(Object.fromEntries(cookies))); } catch (_) { /* 忽略 */ }
}

function cookieHeader() {
  return [...cookies].filter(([name, value]) => name && value).map(([name, value]) => `${name}=${value}`).join('; ');
}

function absorbCookies(header) {
  if (!header) return;
  const lines = Array.isArray(header) ? header : [header];
  let changed = false;
  for (const line of lines) {
    const parts = String(line).split(/,\s*(?=[^;,=\s]+\s*=)/);
    for (const part of parts) {
      const pair = part.split(';', 1)[0].trim();
      const at = pair.indexOf('=');
      if (at <= 0) continue;
      const name = pair.slice(0, at).trim();
      if (!name || ATTRS.test(name)) continue;
      cookies.set(name, pair.slice(at + 1).trim());
      changed = true;
    }
  }
  if (changed) saveCookies();
}

function absorbHeaders(headers) {
  if (!headers || typeof headers !== 'object') return;
  absorbCookies(headers['Set-Cookie'] || headers['set-cookie']);
  const token = headers['X-TT-Token'] || headers['x-tt-token'];
  if (token) accessToken = String(token);
}

// 官网扫码登录走独立的「网页会话」CookieJar（参考 tsukiyo/hongguoTV 的 WebLogin.kt）。
// 关键点：get_qrcode 下发的 passport_csrf_token 必须在后续每个请求里同时作为
// Cookie 和 x-tt-passport-csrf-token 请求头回传；确认跳转下发的 sessionid 才是登录态。
// 这些 Cookie 只属于 hongguoduanju.com，不能和 API 签名用的 cookies Map 混在一起。
const webCookies = new Map(); // name -> { value, domain }
const WEB_COOKIE_KEY = 'greenleaf_web_session_cookies_v1';

function loadWebCookies() {
  try {
    const obj = JSON.parse(localStorage.getItem(WEB_COOKIE_KEY) || '{}');
    webCookies.clear();
    for (const [name, entry] of Object.entries(obj || {})) {
      if (name && entry && entry.value) webCookies.set(name, entry);
    }
  } catch (_) { /* 忽略 */ }
}

function saveWebCookies() {
  try { localStorage.setItem(WEB_COOKIE_KEY, JSON.stringify(Object.fromEntries(webCookies))); }
  catch (_) { /* 忽略 */ }
}

function absorbWebCookies(header) {
  if (!header) return;
  const lines = Array.isArray(header) ? header : [header];
  let changed = false;
  for (const line of lines) {
    const parts = String(line).split(/,\s*(?=[^;,=\s]+\s*=)/);
    for (const part of parts) {
      const segs = part.split(';').map(s => s.trim());
      const pair = segs[0];
      const at = pair.indexOf('=');
      if (at <= 0) continue;
      const name = pair.slice(0, at).trim();
      const value = pair.slice(at + 1).trim();
      if (!name || ATTRS.test(name)) continue;
      // 只保留 hongguoduanju 域的会话 Cookie；忽略第三方域与过期项。
      let domain = 'hongguoduanju.com';
      let expired = false;
      for (const seg of segs.slice(1)) {
        const eq = seg.indexOf('=');
        const k = (eq >= 0 ? seg.slice(0, eq) : seg).toLowerCase();
        const v = eq >= 0 ? seg.slice(eq + 1) : '';
        if (k === 'domain') domain = v.replace(/^\./, '').toLowerCase();
        if (k === 'max-age' && Number(v) <= 0) expired = true;
      }
      if (!/hongguoduanju\.com$/.test(domain)) continue;
      if (expired) { webCookies.delete(name); changed = true; continue; }
      webCookies.set(name, { value, domain });
      changed = true;
    }
  }
  if (changed) saveWebCookies();
}

function webCookieHeader() {
  return [...webCookies].map(([name, e]) => `${name}=${e.value}`).join('; ');
}

function webCsrfToken() {
  const e = webCookies.get('passport_csrf_token');
  return e ? e.value : '';
}

function hasWebSession() {
  // 官网 WebLogin.hasSession 同时认 sessionid / sessionid_ss，
  // 很多确认链只下发 sessionid_ss，只认 sessionid 会误判为"还没登录"。
  return ['sessionid', 'sessionid_ss'].some(name => {
    const e = webCookies.get(name);
    return !!(e && e.value && e.value.length > 6);
  });
}

function clearWebSession() {
  webCookies.clear();
  saveWebCookies();
}

loadWebCookies();

// 官方 App 登录表单用逐字节异或 5 的十六进制串承载手机号/验证码。
function mixed(value) {
  return Array.from(new TextEncoder().encode(String(value)),
    byte => (byte ^ 5).toString(16).padStart(2, '0')).join('');
}

loadCookies();

function cleanText(value) {
  return String(value || '')
    .replace(/<[^>]*>/g, '')
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ').trim();
}

function cleanCover(value) {
  let url = String(value || '').trim();
  if (url.startsWith('//')) url = 'https:' + url;
  if (!/^https?:\/\//i.test(url)) return '';
  try {
    const u = new URL(url);
    if (/\.heic$/i.test(u.pathname) && /-reading-sign\.fqnovelpic\.com$/i.test(u.hostname)) {
      return `https://p3-novel.byteimg.com${u.pathname.split('~tplv-', 1)[0]}~tplv-shrink:320:0.webp`;
    }
    return /\.heic$/i.test(u.pathname) ? '' : url;
  } catch (_) { return ''; }
}

function responseData(payload) {
  if (!payload || typeof payload !== 'object') throw new Error('红果账号接口返回格式异常');
  const code = payload.code ?? payload.Code ?? payload.error_code;
  if (code !== undefined && Number(code) !== 0) {
    throw new Error(cleanText(payload.message || payload.msg) || `红果账号接口返回错误（${code}）`);
  }
  if (!payload.data || typeof payload.data !== 'object') throw new Error('红果账号接口返回内容为空');
  if (payload.data.error_code !== undefined && Number(payload.data.error_code) !== 0) {
    throw new Error('红果账号接口返回错误（' + payload.data.error_code + '）');
  }
  return payload.data;
}

function parseQr(payload) {
  const data = webChecked(payload);
  const token = String(data.token || '').trim();
  const source = String(data.qrcode || '').trim();
  if (!token || !source) throw new Error('红果登录二维码格式已变化');
  const image = /^data:image\//i.test(source) ? source : `data:image/png;base64,${source.split('base64,').pop()}`;
  const raw = Number(data.expire_time);
  const seconds = raw > 1_000_000_000
    ? Math.max(0, Math.min(600, raw - Math.floor(Date.now() / 1000)))
    : Math.max(0, Math.min(600, raw || 180));
  return { token, image, expiresIn: Math.round(seconds) };
}

function parseProfile(payload) {
  const data = (payload && payload.data && typeof payload.data === 'object')
    ? payload.data
    : webChecked(payload);
  const id = String(data.user_id_str || data.user_id || '').trim();
  if (!/^\d{1,30}$/.test(id) || !/[1-9]/.test(id)) throw new Error('登录态未通过红果账号验证，请重新扫码');
  return { id, nickname: cleanText(data.name || data.screen_name || data.username) || '红果用户' };
}

function readCachedProfile() {
  try {
    const value = JSON.parse(localStorage.getItem(PROFILE_KEY) || 'null');
    return value && /^\d{1,30}$/.test(String(value.id || '')) ? value : null;
  } catch (_) { return null; }
}

function saveProfile(profile) {
  try { localStorage.setItem(PROFILE_KEY, JSON.stringify(profile)); } catch (_) { /* 忽略 */ }
}

function clearProfile() {
  try { localStorage.removeItem(PROFILE_KEY); } catch (_) { /* 忽略 */ }
}

// 官网对带 Accept-Encoding:gzip 的请求会返回 gzip 字节；原生 CapacitorHttp
// responseType:'text' 不支持自动解压，会拿到乱码。这里显式要求 identity，
// 兼容已压缩的响应。
function decodeMaybeGzip(raw) {
  let text = raw;
  try {
    const bytes = new Uint8Array([...raw].map(ch => ch.charCodeAt(0) & 255));
    if (bytes.length > 2 && bytes[0] === 0x1f && bytes[1] === 0x8b) {
      text = new TextDecoder().decode(gunzipSync(bytes));
    }
  } catch (_) { /* 非 gzip 走原样 */ }
  return text;
}

// 字节风控（data-sdk-glu 验证页）会拦截没有任何设备画像的裸请求。参考
// hongguo-player：网页登录接口要带一套真实设备 Cookie（install_id / device_id /
// cdid / passport_csrf_token / store-region-src=did），让请求看起来像一台真实设备。
let webDeviceCookie = '';
async function deviceCookie() {
  if (webDeviceCookie) return webDeviceCookie;
  try {
    webDeviceCookie = await getWebDeviceCookies();
  } catch (_) {
    webDeviceCookie = ''; // 设备注册失败时退回空，交给下面的重试兜底
  }
  return webDeviceCookie;
}

function isRiskPage(text) {
  return /^\s*<(!doctype|html|script|head)\b/i.test(text) || /data-sdk-glu|captcha|verify_center/i.test(text);
}

// 组装网页会话请求头：设备画像 Cookie 打底 + 会话 Cookie + CSRF 头。
// 严格复刻官网 WebLogin：passport_csrf_token 同时出现在 Cookie 和 x-tt-passport-csrf-token。
async function webHeaders(referer, withDevice = true) {
  const device = withDevice ? await deviceCookie() : '';
  const session = webCookieHeader();
  const cookie = [session, device].filter(Boolean).join('; ');
  const csrf = webCsrfToken();
  return {
    'User-Agent': WEB_UA,
    Referer: referer || `${WEB_BASE}/`,
    Origin: WEB_BASE,
    Accept: 'application/json, text/javascript',
    'Accept-Encoding': 'identity',
    'Cache-Control': 'no-cache',
    ...(cookie ? { Cookie: cookie } : {}),
    ...(csrf ? { 'x-tt-passport-csrf-token': csrf } : {}),
  };
}

// 单次网页请求（不自动跟随重定向；重定向交给 webGetFollow 逐跳处理以保留域 Cookie）。
async function webGetOnce(url, referer) {
  const res = await axios.get(url, {
    headers: await webHeaders(referer),
    timeout: 15000, transformResponse: [],
    validateStatus: () => true, maxRedirects: 0,
  });
  absorbWebCookies(res.headers['Set-Cookie'] || res.headers['set-cookie']);
  absorbHeaders(res.headers);
  const raw = typeof res.data === 'string' ? res.data : JSON.stringify(res.data || {});
  return { status: res.status, headers: res.headers, location: res.headers['Location'] || res.headers['location'], text: decodeMaybeGzip(raw || '') };
}

// 逐跳跟随重定向，只跟 hongguoduanju.com（官网确认后靠这条链下发 sessionid）。
async function webGetFollow(url, referer = `${WEB_BASE}/`, maxHops = 6) {
  let cur = url;
  let ref = referer;
  for (let hop = 0; hop < maxHops; hop++) {
    const r = await webGetOnce(cur, ref);
    if (r.status >= 300 && r.status < 400 && r.location) {
      let next;
      try { next = new URL(String(r.location), cur); }
      catch (_) { throw new Error('登录确认跳转地址无效'); }
      if (next.protocol !== 'https:' || !(next.hostname === 'hongguoduanju.com' || next.hostname.endsWith('.hongguoduanju.com'))) {
        throw new Error('登录确认跳转到了不支持的站点');
      }
      ref = cur; cur = next.href; continue;
    }
    return r;
  }
  throw new Error('登录确认跳转次数过多');
}

async function webRequest(url, referer = `${WEB_BASE}/`) {
  let r = await webGetOnce(url, referer);
  let text = r.text;
  // 命中风控验证页：换一个全新设备 Cookie 重试一次（保留会话 Cookie）。
  if (isRiskPage(text)) {
    try {
      webDeviceCookie = ''; // 强制重新生成，避免坏 Cookie 反复触发风控
      await deviceCookie();
      r = await webGetOnce(url, referer);
      if (r.text.trim()) text = r.text;
    } catch (_) { /* 重试失败保留原文本，走下面的报错 */ }
  }
  if (!text.trim()) throw new Error('红果网页登录响应为空');
  try { return JSON.parse(text); }
  catch (_) {
    throw new Error('红果网页登录响应格式异常（' + text.slice(0, 60).replace(/\s+/g, ' ') + '）');
  }
}

// 官网登录响应统一检查：message 必须是 success（参考 WebLogin.checked）。
function webChecked(payload) {
  if (!payload || typeof payload !== 'object') throw new Error('官网登录返回格式异常');
  const data = payload.data;
  if (!data || typeof data !== 'object') throw new Error('官网登录返回格式异常');
  if (payload.message !== undefined && payload.message !== 'success') {
    const code = data.error_code ?? -1;
    if (data.verify_center_decision_conf) throw new Error('红果要求完成滑块验证，请改用短信登录');
    throw new Error((data.description || '官网登录失败') + '（错误码 ' + code + '）');
  }
  return data;
}

function webJson(pathname, params = {}, referer = `${WEB_BASE}/`) {
  const url = new URL(pathname, WEB_BASE);
  for (const [name, value] of Object.entries({ ...WEB_QUERY, ...params })) url.searchParams.set(name, String(value));
  return webRequest(url.href, referer);
}

/** 读取登录态：先用本机昵称缓存秒开，再向官网验证 Cookie 是否仍有效。 */
export async function getStatus() {
  const cached = readCachedProfile();
  if (!cached) return { signedIn: false, account: null };
  try {
    const profile = webChecked(await webJson('/passport/account/info/v2/'));
    const account = parseProfile({ data: profile });
    saveProfile(account);
    return { signedIn: true, account };
  } catch (_) {
    clearProfile();
    return { signedIn: false, account: null };
  }
}

/** 获取红果扫码登录二维码；Cookie 由原生层保存，下次启动自动恢复。 */
export async function startLogin() {
  // 每次获取二维码都开启一个全新的网页会话：清掉旧的 session/CSRF，
  // 让 get_qrcode 下发的 passport_csrf_token 成为本轮会话的起点（参考 WebLogin.qr）。
  clearWebSession();
  const qr = parseQr(await webJson('/passport/web/get_qrcode/', { next: `${WEB_BASE}/` }));
  login = { id: String(Date.now()), token: qr.token, expiresAt: Date.now() + qr.expiresIn * 1000 };
  return { loginId: login.id, image: qr.image, expiresIn: qr.expiresIn };
}

export function cancelLogin() { login = null; }

// ---------------------------------------------------------------------------
// 抖音扫码登录：与红果扫码完全不同的 OAuth 协议，参考 hongguo-player 的纯 HTTP 方案。
// 二维码来自 open.douyin.com/oauth/get_qrcode/（need_logo=true，带抖音 logo），
// 直接显示在 App 内；用 token 轮询 oauth/check_qrcode/，扫码确认后返回指向红果、
// 带 code 的 redirect_url；用 HTTP 客户端跟随这个跳转，红果用 code 换取登录态并
// Set-Cookie，收集 Cookie 即完成登录。全程不需要 WebView。
// ---------------------------------------------------------------------------
const DOUYIN_OAUTH = 'https://open.douyin.com/oauth/get_qrcode/';
const DOUYIN_CHECK = 'https://open.douyin.com/oauth/check_qrcode/';
const DOUYIN_CLIENT_KEY = 'awq615vmv7onbdx9';
let douyinLogin = null;

function randomHex(len) {
  const bytes = new Uint8Array(Math.ceil(len / 2));
  if (globalThis.crypto && globalThis.crypto.getRandomValues) {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('').slice(0, len);
}

function douyinBaseParams(state, next) {
  return {
    passport_jssdk_version: '1.0.26',
    passport_jssdk_type: 'pro',
    aid: '1128',
    language: 'zh',
    client_key: DOUYIN_CLIENT_KEY,
    scope: 'user_info',
    next,
    state,
    jump_type: 'native',
    optional_scope_check: '',
    optional_scope_uncheck: '',
    need_short_url: 'true',
    need_logo: 'true', // 关键：生成带抖音 logo 的二维码
    account_sdk_source: 'web',
  };
}

function qrImage(source) {
  const raw = String(source || '').trim();
  if (!raw) return '';
  return /^data:image\//i.test(raw) ? raw : `data:image/png;base64,${raw.split('base64,').pop()}`;
}

// 抖音 OAuth 接口在 open.douyin.com 域，请求头与红果 passport 不同：
// Origin 必须是抖音域，且绝不能带红果的 passport_csrf_token。
async function douyinRequest(url) {
  const res = await axios.get(url, {
    headers: {
      'User-Agent': WEB_UA,
      Referer: `${WEB_BASE}/`,
      Origin: 'https://open.douyin.com',
      Accept: 'application/json, text/javascript, */*',
      'Accept-Encoding': 'identity',
    },
    timeout: 15000, transformResponse: [], validateStatus: () => true,
  });
  const raw = typeof res.data === 'string' ? res.data : JSON.stringify(res.data || {});
  const text = decodeMaybeGzip(raw || '');
  if (!text.trim()) throw new Error('抖音登录接口响应为空');
  try { return JSON.parse(text); }
  catch (_) { throw new Error('抖音登录接口响应异常（' + text.slice(0, 60).replace(/\s+/g, ' ') + '）'); }
}

// 第三方/短信登录同样需要红果网页会话的 passport_csrf_token。
// 官网做法是先取一次 get_qrcode（不展示）只为种下 CSRF Cookie（参考 WebLogin.send）。
async function ensureWebCsrf() {
  if (webCsrfToken()) return;
  const url = new URL('/passport/web/get_qrcode/', WEB_BASE);
  const params = { ...WEB_QUERY, next: `${WEB_BASE}/` };
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, String(v));
  await webGetOnce(url.href, `${WEB_BASE}/`);
  if (!webCsrfToken()) throw new Error('红果网页会话初始化失败，请重试');
}

/** 生成抖音二维码（带抖音 logo），直接在 App 内显示。不使用 WebView。 */
export async function startDouyinLogin() {
  clearWebSession();
  await ensureWebCsrf();
  const state = 'hongguo_pc_' + randomHex(64);
  const next = `${WEB_BASE}#next=%2F`;
  const url = new URL(DOUYIN_OAUTH);
  for (const [k, v] of Object.entries(douyinBaseParams(state, next))) url.searchParams.set(k, String(v));
  const payload = await douyinRequest(url.href);
  const data = (payload && payload.data) ? payload.data : payload;
  const token = String((data && data.token) || '').trim();
  const image = qrImage(data && data.qrcode);
  if (!token || !image) throw new Error('抖音二维码获取失败，请重试');
  douyinLogin = { id: String(Date.now()), token, state, next, expiresAt: Date.now() + 180000 };
  return { loginId: douyinLogin.id, image, expiresIn: 180 };
}

// 抖音跳转链上的域隔离 CookieJar：抖音域的 Cookie 绝不能发给红果，反之亦然。
// CapacitorHttp 不会像浏览器那样自动管理跨跳 Cookie，必须自己逐跳搬运。
const hopCookies = new Map(); // host -> Map(name -> value)

function hopCookieHeader(host) {
  const jar = hopCookies.get(host);
  if (!jar || !jar.size) return '';
  return [...jar].map(([name, value]) => `${name}=${value}`).join('; ');
}

function absorbHopCookies(host, header) {
  if (!header) return;
  const lines = Array.isArray(header) ? header : [header];
  for (const line of lines) {
    for (const part of String(line).split(/,\s*(?=[^;,=\s]+\s*=)/)) {
      const pair = part.split(';', 1)[0].trim();
      const at = pair.indexOf('=');
      if (at <= 0) continue;
      const name = pair.slice(0, at).trim();
      if (!name || ATTRS.test(name)) continue;
      let jar = hopCookies.get(host);
      if (!jar) hopCookies.set(host, jar = new Map());
      jar.set(name, pair.slice(at + 1).trim());
    }
  }
}

const isDouyinHost = host => host === 'open.douyin.com' || host.endsWith('.douyin.com');
const isHongguoHost = host => host === 'hongguoduanju.com' || host.endsWith('.hongguoduanju.com');

/** 跟随抖音确认后的 redirect_url：抖音 SDK 在浏览器里就是 window.location.href
 *  跳到这个地址，经 open.douyin.com 的 OAuth connect 再 302 回红果，红果用 code
 *  换取登录态并 Set-Cookie。逐跳跟随并收集每一跳的 Cookie（不交给 axios 自动跟）。 */
async function followDouyinRedirect(rawUrl, scopes = '') {
  let target;
  try { target = new URL(String(rawUrl), WEB_BASE); }
  catch (_) { throw new Error('抖音授权跳转地址无效'); }
  if (target.protocol !== 'https:') throw new Error('抖音授权跳转地址无效');
  // confirmed_scopes 要原样 append（官网 j0 函数就是这么做的）。
  if (scopes && !target.searchParams.has('scopes')) target.searchParams.append('scopes', String(scopes));
  const allowed = host => isDouyinHost(host) || isHongguoHost(host);
  if (!allowed(target.hostname)) throw new Error('抖音授权跳转到了不支持的站点');
  const device = await deviceCookie();
  let ref = `${WEB_BASE}/`;
  for (let hop = 0; hop < 8; hop++) {
    const host = target.hostname;
    const headers = {
      'User-Agent': WEB_UA,
      Referer: ref,
      Accept: 'text/html,application/json,*/*',
      'Accept-Encoding': 'identity',
    };
    if (isHongguoHost(host)) {
      const cookie = [webCookieHeader(), device].filter(Boolean).join('; ');
      if (cookie) headers.Cookie = cookie;
      const csrf = webCsrfToken();
      if (csrf) headers['x-tt-passport-csrf-token'] = csrf;
      headers.Origin = WEB_BASE;
    } else {
      const dc = hopCookieHeader(host);
      if (dc) headers.Cookie = dc;
      headers.Origin = 'https://open.douyin.com';
    }
    const res = await axios.get(target.href, {
      headers, timeout: 15000, transformResponse: [],
      validateStatus: () => true, maxRedirects: 0,
    });
    const setCookie = res.headers['Set-Cookie'] || res.headers['set-cookie'];
    if (isHongguoHost(host)) { absorbWebCookies(setCookie); absorbHeaders(res.headers); }
    else absorbHopCookies(host, setCookie);
    const location = res.headers['Location'] || res.headers.location;
    const body = typeof res.data === 'string' ? res.data : '';
    let next = null;
    if (res.status >= 300 && res.status < 400 && location) {
      next = location;
    } else if (body) {
      // 有些 redirect_url 返回的是含 JS 跳转的 HTML，提取其中的 URL 继续跟。
      const nested = body.match(/location\.href\s*=\s*["']([^"']+)["']/i)
        || body.match(/window\.location(?:\.href)?\s*=\s*["']([^"']+)["']/i)
        || body.match(/(?:url|redirect_url)\s*[:=]\s*["'](https?:[^"']+)["']/i);
      if (nested && nested[1]) next = nested[1].replace(/&amp;/g, '&');
    }
    if (!next) {
      if (res.status >= 400) throw new Error('抖音授权跳转失败（HTTP ' + res.status + '）');
      return;
    }
    let url;
    try { url = new URL(String(next), target.href); }
    catch (_) { throw new Error('抖音授权跳转地址无效'); }
    if (url.protocol !== 'https:' || !allowed(url.hostname)) throw new Error('抖音授权跳转到了不支持的站点');
    ref = target.href;
    target = url;
  }
  throw new Error('抖音授权跳转次数过多');
}

/** 轮询抖音扫码状态：pending / expired（附新二维码）/ signed-in。
 *  与红果一样：本地 expiresAt 只作参考，是否过期一律以服务端 status 为准，
 *  避免扫码授权耗时超过 180 秒时被本地提前判过期。 */
export async function pollDouyinLogin(loginId) {
  const s = douyinLogin;
  if (!s || s.id !== String(loginId)) return { status: 'cancelled' };
  const params = {
    ...douyinBaseParams(s.state, s.next),
    token: s.token,
    timestamp: String(Date.now()),
    optional_scope_check: '', optional_scope_uncheck: '',
    // 官网 check_qrcode 会原样带 customize_params，缺失会导致确认态拿不到 redirect_url。
    customize_params: JSON.stringify({
      comment_id: '', source: 'pc_auth', not_skip_confirm: 'true', enter_from: '',
    }),
  };
  const url = new URL(DOUYIN_CHECK);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, String(v));
  const payload = await douyinRequest(url.href);
  const data = (payload && payload.data) ? payload.data : payload;
  const status = String((data && data.status) || '');
  // confirmed 优先：抖音确认响应可能同时带 token/qrcode，绝不能当过期刷新掉。
  if (status === 'confirmed' || status === '3') {
    const redirectUrl = String((data && data.redirect_url) || '');
    if (!redirectUrl) throw new Error('抖音授权未返回登录跳转，请重试');
    const scopes = String((data && data.confirmed_scopes) || '');
    await followDouyinRedirect(redirectUrl, scopes);
    // 跳转链走完不代表登录态已种下，必须确认红果下发了 sessionid(_ss)。
    if (!hasWebSession()) return { status: 'pending' };
    const profile = webChecked(await webJson('/passport/account/info/v2/'));
    const account = parseProfile({ data: profile });
    saveProfile(account);
    douyinLogin = null;
    return { status: 'signed-in', account };
  }
  // 二维码过期：抖音会返回新 token + 新二维码，更新后让 UI 换图继续轮询。
  if (status === 'expired' || status === '5') {
    const token = String((data && data.token) || '').trim();
    const image = qrImage(data && data.qrcode);
    if (token && image) {
      douyinLogin.token = token;
      douyinLogin.expiresAt = Date.now() + 180000;
      return { status: 'expired', image, expiresIn: 180 };
    }
    douyinLogin = null;
    return { status: 'expired' };
  }
  // new / scanned / refused 都继续等待；refused 用户拒绝后可重新扫码。
  return { status: 'pending' };
}

export function cancelDouyinLogin() { douyinLogin = null; }

/** 轮询扫码状态：pending / expired / signed-in。
 *  二维码有效期只有约 60 秒，但用户扫码+授权常常更久。本地 expiresAt 只作参考，
 *  绝不用来提前判过期——是否过期一律以服务端 check_qrconnect 的 status 为准，
 *  否则会出现"已经扫码授权成功，App 却因本地超时报二维码过期"。 */
export async function pollLogin(loginId) {
  const current = login;
  if (!current || current.id !== String(loginId)) return { status: 'cancelled' };
  const data = webChecked(await webJson('/passport/web/check_qrconnect/', {
    next: `${WEB_BASE}/`, token: current.token,
  }));
  const state = String(data.status || '');
  if (state === '5' || state === 'expired') { login = null; return { status: 'expired' }; }
  if (state !== '3' && state !== 'confirmed') return { status: 'pending' };
  // 扫码确认后官网返回 redirect_url，逐跳跟随（每跳带本会话 Cookie）才会下发 sessionid。
  const redirect = String(data.redirect_url || '');
  if (redirect) await webGetFollow(redirect, `${WEB_BASE}/`);
  // 必须以 sessionid 真正下发为准（参考 WebLogin.hasSession），否则只是"点了确认"还没种登录态。
  if (!hasWebSession()) return { status: 'pending' };
  const profile = webChecked(await webJson('/passport/account/info/v2/'));
  const account = parseProfile({ data: profile });
  saveProfile(account);
  login = null;
  return { status: 'signed-in', account };
}

/** 统一的签名账号请求（支持 GET 查询、POST 表单和 gzip JSON 写入）。 */
async function signedCall(method, apiPath, query, host, options = {}) {
  const identity = await getAccountIdentity();
  const signed = signedAccountRequest(apiPath, query, identity, host, options);
  const header = cookieHeader();
  const csrf = cookies.get('passport_csrf_token');
  const res = await axios({
    method, url: signed.url, data: signed.body,
    headers: {
      ...signed.headers,
      ...(header ? { Cookie: header } : {}),
      ...(accessToken ? { 'x-tt-token': accessToken } : {}),
      ...(csrf ? { 'X-TT-Passport-Csrf-Token': csrf } : {}),
      ...(options.extraHeaders || {}),
    },
    timeout: 15000,
    transformResponse: [],
    validateStatus: () => true,
  });
  absorbHeaders(res.headers);
  if (res.status !== 200) throw new Error(`红果账号请求失败（HTTP ${res.status}）`);
  const raw = typeof res.data === 'string' ? res.data : JSON.stringify(res.data || {});
  if (!raw.trim()) throw new Error('红果账号接口返回为空');
  const text = options.preserveLargeIntegerFields
    ? preserveLargeJsonIntegers(raw, options.preserveLargeIntegerFields) : raw;
  try { return JSON.parse(text); }
  catch (_) { throw new Error('红果账号接口返回格式异常'); }
}

function smsError(payload, fallback) {
  const code = payload?.data?.error_code ?? payload?.error_code ?? payload?.code;
  const map = {
    7: '红果暂时拒绝此次请求，请勿连续重试',
    14: '账号签名或客户端参数未被红果接受',
    2003: '验证码无效或已过期，请核对后重试',
    1009: '账号会话已过期，请重新登录',
  };
  return new Error(map[String(code)] || cleanText(payload?.data?.description || payload?.message) || fallback);
}

/** 官方 App 短信登录：发送验证码。 */
export async function sendSmsCode(phone) {
  const number = String(phone || '').trim();
  if (!/^1[0-9]{10}$/.test(number)) throw new Error('请输入中国大陆 11 位手机号');
  if (smsFlow && Date.now() < smsFlow.nextSend) {
    throw new Error(`请等待 ${Math.ceil((smsFlow.nextSend - Date.now()) / 1000)} 秒后再获取验证码`);
  }
  const form = {
    auto_read: '0', account_sdk_source: 'app', passport_support_flow: 'captcha,verify',
    unbind_exist: mixed('1'), mix_mode: '1', mobile: mixed('+86' + number), type: mixed('24'),
  };
  const payload = await signedCall('POST', '/passport/mobile/send_code/v1/', {}, ACCOUNT_HOST, { passport: true, form });
  const data = payload?.data && typeof payload.data === 'object' ? payload.data : {};
  if (String(data.error_code ?? payload?.error_code ?? payload?.code ?? 0) !== '0') {
    throw smsError(payload, '验证码发送失败，请稍后重试');
  }
  const retry = Number(data.retry_time) || 60;
  const now = Date.now();
  smsFlow = {
    phone: number, expiresAt: now + 5 * 60 * 1000,
    nextSend: now + Math.max(60, Math.min(600, retry)) * 1000,
    mobileTicket: String(data.mobile_ticket || ''), challenge: null, smsCode: '',
  };
  return { retryAfter: Math.ceil((smsFlow.nextSend - now) / 1000), expiresIn: 300 };
}

async function exchangeSmsCode(retry = false) {
  const flow = smsFlow;
  if (!flow) throw new Error('请先获取短信验证码');
  const form = {
    account_sdk_source: 'app', passport_support_flow: 'captcha,verify',
    mix_mode: '1', mobile: mixed('+86' + flow.phone), code: mixed(flow.smsCode),
  };
  if (retry) {
    if (!flow.challenge) throw new Error('验证会话已失效，请重新获取验证码');
    form.passport_mfa_retry_tag = '1';
    form.sms_code_key = mixed(flow.challenge.smsCodeKey);
  }
  const payload = await signedCall('POST', '/passport/mobile/sms_login/', {}, ACCOUNT_HOST, { passport: true, form });
  const data = payload?.data && typeof payload.data === 'object' ? payload.data : {};
  if (data.encrypt_uid && data.sms_code_key) {
    const way = (Array.isArray(data.verify_ways) ? data.verify_ways : [])
      .find(item => item && (item.channel_mobile || item.sms_content));
    let destination = way?.channel_mobile || '';
    if (Array.isArray(destination)) destination = destination[0] || '';
    const parseEvent = value => {
      if (value && typeof value === 'object') return value;
      if (typeof value === 'string') { try { return JSON.parse(value); } catch (_) { return {}; } }
      return {};
    };
    // 官方参考从 data 顶层 event_params 取 log_id；个别响应也可能放在方式对象里，这里都兼容。
    const event = { ...parseEvent(way?.event_params), ...parseEvent(data.event_params) };
    flow.challenge = {
      encryptUid: String(data.encrypt_uid), smsCodeKey: String(data.sms_code_key),
      mobileTicket: String(data.mobile_ticket || ''),
      destination: String(destination), content: String(way?.sms_content || ''),
      logId: String(event.log_id || ''),
    };
    return { status: 'verification_required', verification: {
      destination: flow.challenge.destination, content: flow.challenge.content, expiresIn: 300,
    } };
  }
  if (String(data.error_code ?? payload?.error_code ?? payload?.code ?? 0) !== '0') {
    throw smsError(payload, '验证码登录失败，请重试');
  }
  const id = String(data.user_id_str || data.user_id || '').trim();
  if (!/^\d{1,30}$/.test(id) || !/[1-9]/.test(id)) throw new Error('红果未返回有效的登录账号');
  const account = { id, nickname: cleanText(data.screen_name || data.name || data.username) || '红果用户' };
  saveProfile(account);
  smsFlow = null;
  return { status: 'signed-in', account };
}

/** 用短信验证码登录；红果要求额外上行验证时返回 verification_required。 */
export async function loginWithSms(phone, code) {
  const number = String(phone || '').trim();
  const value = String(code || '').trim();
  if (!smsFlow || smsFlow.phone !== number) throw new Error('请先获取此手机号的验证码');
  if (Date.now() >= smsFlow.expiresAt) { smsFlow = null; throw new Error('验证码已过期，请重新获取'); }
  if (!/^[0-9]{4,8}$/.test(value)) throw new Error('请输入 4–8 位短信验证码');
  smsFlow.smsCode = value;
  return exchangeSmsCode(false);
}

/** 用户在手机上完成官方要求的短信上行后，点按钮续接登录。
 *  上行短信是异步确认的：发完短信后红果要等运营商送达才核实，
 *  官方对"尚未确认"返回错误码 1045，需要在几分钟内间隔重试，而不是立刻判失败。 */
export async function continueSmsVerification(onProgress) {
  const flow = smsFlow;
  if (!flow?.challenge) throw new Error('没有待完成的手机验证');
  const form = {
    verify_ticket: '', new_verify_flow: '', verify_scene: 'sms_login', verify_reason: 'ato',
    copywriting_key: 'sms_login', ies_safety_diversion_tag: 'mfa',
    new_authn_sdk_version: '1.1.31', new_authn_sdk_verify_reason: 'ato',
    new_authn_sdk_verify_scene: 'sms_login', request_tag_from: 'h5',
    encrypt_uid: flow.challenge.encryptUid,
    biz_params: JSON.stringify({ passport_mfa_retry_tag: '1', sms_code_key: flow.challenge.smsCodeKey }),
    new_authn_sdk_log_id: flow.challenge.logId,
  };
  // 最多等待约 90 秒，每 5 秒确认一次；期间红果异步核实上行短信。
  const deadline = Date.now() + 90_000;
  let attempt = 0;
  while (true) {
    attempt += 1;
    if (typeof onProgress === 'function') onProgress({ attempt });
    const payload = await signedCall('POST', '/passport/upsms/verify/', {}, ACCOUNT_HOST, { passport: true, form });
    const data = payload?.data && typeof payload.data === 'object' ? payload.data : {};
    if (String(data.ticket || data.verify_ticket || '')) return exchangeSmsCode(true);
    const code = String(data.error_code ?? payload?.error_code ?? payload?.code ?? '');
    // 1045 = 官方定义的"红果尚未确认手机验证"，继续等；其它业务错误直接抛出。
    if (code === '1045') {
      if (Date.now() >= deadline) {
        throw new Error('红果还未确认短信验证。请确认只发送了一次短信，稍等几秒后再点继续，不要重复发短信。');
      }
      await new Promise(resolve => setTimeout(resolve, 5000));
      continue;
    }
    throw smsError(payload, '红果尚未确认手机验证，请完成后再点继续');
  }
}

export async function logout() {
  login = null;
  smsFlow = null;
  douyinLogin = null;
  accessToken = '';
  clearProfile();
  cookies.clear(); saveCookies();
  clearWebSession();
  hopCookies.clear();
  try { await CapacitorCookies.clearCookies({ url: WEB_BASE }); }
  catch (_) { /* 非原生环境忽略 */ }
}

function accountRows(payload, kind) {
  const data = responseData(payload);
  const rows = kind === 'following' ? data.mix_data : data.subscribe_items;
  if (!Array.isArray(rows)) return [];
  const out = [];
  const seen = new Set();
  const add = (seriesId, title, cover, episodeCount, extra = {}) => {
    const sid = String(seriesId || '').trim();
    if (!/^\d{6,30}$/.test(sid) || seen.has(sid)) return;
    seen.add(sid);
    out.push({
      seriesId: sid,
      title: cleanText(title) || `剧集 ${sid}`,
      cover: cleanCover(cover),
      episodeCount: Number(episodeCount) > 0 ? Number(episodeCount) : 0,
      ...extra,
    });
  };
  for (const row of rows) {
    if (!row || typeof row !== 'object') continue;
    if (kind === 'following') {
      const video = row.video && typeof row.video === 'object' ? row.video : null;
      if (video) {
        const common = video.common || {}, expand = video.expand || {};
        add(video.video_id, common.title, common.cover || expand.cover || video.cover, expand.episode_cnt, {
          lastEpisode: Number(expand.latest_watched_vid_index) > 0 ? Number(expand.latest_watched_vid_index) : 0,
        });
      } else if (row.album && Array.isArray(row.album.album_video_list)) {
        for (const item of row.album.album_video_list) {
          const expand = item?.expand || {};
          const sid = expand.series_id || item?.video_id;
          add(sid, expand.series_title || item?.common?.title || row.album.album_name,
            expand.cover || item?.common?.cover || '', expand.episode_cnt);
        }
      }
    } else {
      if (row.has_subscribed !== true) continue;
      const detail = row.subscribe_data && typeof row.subscribe_data === 'object' ? row.subscribe_data : {};
      const video = detail.video_detail && typeof detail.video_detail === 'object' ? detail.video_detail : {};
      const stamp = Number(row.schedule_publish_time || row.expected_publish_time) || 0;
      add(detail.series_id || row.item_id,
        video.series_title || detail.title || row.name,
        video.series_cover || detail.cover || row.cover,
        video.episode_cnt || detail.episode_cnt,
        { publishAt: stamp > 1_000_000_000_000 ? stamp : (stamp > 1_000_000_000 ? stamp * 1000 : 0), note: cleanText(row.expected_rec_text).slice(0, 120) });
    }
  }
  return out;
}

async function signedGet(apiPath, values, host) {
  return signedCall('GET', apiPath, values, host || ACCOUNT_HOST, {
    preserveLargeIntegerFields: ['vid', 'video_id', 'item_id', 'series_id', 'book_id'],
  });
}

/** 红果 App「我的 → 追更」云端列表。 */
export async function getFollowing() {
  const payload = await signedGet('/novel/articleapi/relation/get_user_action/v1/', {
    action_channel: '9', count: '20', cursor_str: '0',
  }, 'api5-normal-sinfonlineb.fqnovel.com');
  return accountRows(payload, 'following');
}

/** 红果 App「我的 → 预约」云端列表（线上 + 未上线两区合并）。 */
export async function getReservations() {
  const query = online => ({
    limit: '20', offset: '0', subscribe_offset: '0', tab_type: '13',
    subscribe_order_type: '0', swipe_type: '0', need_calendar_schema: 'false',
    is_online: String(online),
  });
  const [offline, online] = await Promise.all([
    signedGet('/reading/user/subscribe/list/v1/', query(false)).catch(() => null),
    signedGet('/reading/user/subscribe/list/v1/', query(true)).catch(() => null),
  ]);
  const out = [];
  for (const payload of [offline, online]) if (payload) out.push(...accountRows(payload, 'reservations'));
  const seen = new Set();
  return out.filter(row => !seen.has(row.seriesId) && seen.add(row.seriesId));
}

function pickText(source, keys) {
  for (const key of keys) {
    const value = source?.[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
    if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  }
  return '';
}

/** 红果 App「我的 → 历史」云端观看记录（含看到第几集/总集数）。 */
export async function getCloudHistory() {
  const payload = await signedGet('/reading/bookapi/read_history/list/v1/', {
    book_type: '2', limit: '0', offset: '0', last_min_read_timestamp_ms: '0',
    full_field: 'true', is_first_load: 'true', query_soft_deleted: 'false',
  });
  const data = responseData(payload);
  const rows = data.data_list;
  if (!Array.isArray(rows)) throw new Error('红果观看历史格式已变化');
  const out = [];
  const seen = new Set();
  for (const row of rows) {
    if (!row || row.is_delete) continue;
    const seriesId = pickText(row, ['book_id_str', 'book_id', 'series_id']);
    if (!/^\d{1,30}$/.test(seriesId) || !/[1-9]/.test(seriesId) || seen.has(seriesId)) continue;
    seen.add(seriesId);
    const stamp = Number(row.read_timestamp_ms || row.last_watch_time) || 0;
    const idx = Number(row.vid_index) || 0;
    const total = Number(row.episode_cnt || row.episode_count) || 0;
    out.push({
      seriesId,
      title: pickText(row, ['series_title', 'book_name']) || `剧集 ${seriesId}`,
      cover: cleanCover(pickText(row, ['series_cover_url', 'thumb_url', 'cover'])),
      current: idx > 0 ? idx : 1,
      total,
      updatedAt: stamp > 0 && stamp < 10_000_000_000 ? stamp * 1000 : stamp,
      cloud: true,
    });
  }
  return out.sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 50);
}

/** 红果 App「我的 → 收藏」云端书架。
 *  官方 `/reading/bookapi/bookshelf/video/info/v1/` 的 video_shelf_info 每项把剧集放在
 *  video_data 里；`/video/list/v`（lq 主机）也可能返回同样结构。两个接口都试，字段按
 *  「外层优先、内层兜底」逐个尝试，与桌面版验证过的解析保持一致。 */
export async function getFavorites() {
  const options = { preserveLargeIntegerFields: ['series_id', 'book_id', 'video_id'] };
  const paths = [
    ['/reading/bookapi/bookshelf/video/info/v1/', ACCOUNT_HOST],
    ['/reading/bookapi/bookshelf/video/list/v', FAVORITES_HOST],
  ];
  let payload = null;
  let lastError = null;
  for (const [path, host] of paths) {
    try {
      const candidate = await signedCall('GET', path, {}, host, options);
      const data = candidate?.data && typeof candidate.data === 'object' ? candidate.data : null;
      if (data && Object.prototype.hasOwnProperty.call(data, 'video_shelf_info') && Array.isArray(data.video_shelf_info)) {
        payload = candidate;
        break;
      }
    } catch (e) { lastError = e; }
  }
  if (!payload) {
    if (lastError) throw lastError;
    return [];
  }
  const rows = payload.data.video_shelf_info || [];
  const out = [];
  const seen = new Set();
  for (const row of rows) {
    if (!row || typeof row !== 'object') continue;
    const video = row.video_data && typeof row.video_data === 'object' ? row.video_data : row;
    const seriesId = pickText(video, ['series_id']) || pickText(video, ['book_id']) || pickText(row, ['series_id', 'book_id']);
    const title = pickText(row, ['series_title']) || pickText(video, ['series_title', 'title']) || pickText(row, ['book_name', 'title']);
    if (!/^\d{1,30}$/.test(seriesId) || !/[1-9]/.test(seriesId) || seen.has(seriesId)) continue;
    seen.add(seriesId);
    const count = Number(video.episode_cnt ?? video.episode_count ?? row.episode_cnt ?? 0);
    const stamp = Number(row.collect_time ?? video.collect_time ?? 0);
    out.push({
      seriesId, title,
      cover: cleanCover(pickText(row, ['series_cover_url']) || pickText(video, ['cover', 'cover_url', 'thumb_url', 'series_cover_url']) || pickText(row, ['thumb_url'])),
      episodeCount: Number.isFinite(count) && count > 0 ? Math.floor(count) : 0,
      collectedAt: stamp > 0 && stamp < 10_000_000_000 ? stamp * 1000 : stamp,
    });
  }
  if (rows.length > 0 && out.length === 0) throw new Error('红果收藏条目格式已变化');
  return out.sort((a, b) => b.collectedAt - a.collectedAt);
}

/** 查询当前剧是否已在红果云端收藏；查不到时按未收藏处理。 */
export async function isFavorite(seriesId) {
  const sid = String(seriesId || '').trim();
  if (!/^\d{6,30}$/.test(sid)) return false;
  const rows = await getFavorites();
  return rows.some(row => row.seriesId === sid);
}

/** 官方 Android 端收藏/取消收藏；写入后回读云端书架确认结果。 */
export async function setFavorite(seriesId, favorite) {
  const sid = String(seriesId || '').trim();
  if (!/^[1-9][0-9]{7,23}$/.test(sid)) throw new Error('剧集标识无效，请重新打开剧集');
  if (typeof favorite !== 'boolean') throw new Error('请选择收藏或取消收藏');
  const now = Date.now();
  const requestId = `${now.toString(36)}-${Math.random().toString(36).slice(2, 14)}`;
  const payload = {
    is_cancelled: false,
    update_bookshelf_video_list: [{
      book_id: sid, book_type: 2, modify_time: now,
      video_shelf_operate_type: favorite ? 0 : 1,
    }],
    shark_extra: {
      enter_from: 'MainFragmentActivity', previous_page: '', page_list: 'MainFragmentActivity',
      is_active_behavior: 'true', inactive_type: '0',
    },
  };
  const body = gzipSync(Buffer.from(JSON.stringify(payload), 'utf8'));
  const response = await signedCall('POST', '/reading/bookapi/bookshelf/video/update/v', {}, FAVORITES_HOST, {
    body, contentType: 'application/json; charset=UTF-8', contentEncoding: 'gzip',
    extraHeaders: { 'X-Reading-Request': `${now}-${100000000 + Math.floor(Math.random() * 900000000)}` },
  });
  const codes = [response?.code, response?.error_code, response?.data?.error_code];
  if (codes.some(code => code !== undefined && String(code) !== '0')) {
    throw smsError(response, '红果未接受此次收藏操作');
  }
  // 写入接口返回 code 0 即表示红果已接受。云端书架存在同步延迟，
  // 回读只做尽力确认：读不通或暂未生效都不能把已成功的收藏判成失败。
  try {
    const rows = await getFavorites();
    if (rows.some(row => row.seriesId === sid) === favorite) return favorite;
  } catch (_) { /* 回读失败不影响写入结果 */ }
  return favorite;
}

// ---------------------------------------------------------------------------
// 观看进度上报：把播放历史同步到登录的红果账号。
// 官方 /reading/bookapi/read_history/update/v 与 /read_progress/upload/v 都要
// gzip JSON body，book_id / vid 是 19 位大整数，必须按字符串拼 JSON 以免精度丢失。
// ---------------------------------------------------------------------------

/** 已登录时才上报，避免每次切集都做无用的签名请求。 */
async function hasLogin() {
  try {
    const status = await getStatus();
    return !!(status && status.signedIn);
  } catch (_) { return false; }
}

function validWireId(value) {
  const s = String(value || '').trim();
  return /^[1-9][0-9]{7,18}$/.test(s) && Number(s) <= 9223372036854775807;
}

function ackOk(payload) {
  if (!payload || typeof payload !== 'object') return false;
  const codes = [payload.code, payload.error_code, payload.data?.error_code];
  return codes.every(code => code === undefined || String(code) === '0');
}

/**
 * 上报一条观看进度到红果账号。
 * @param seriesId 剧 ID（19 位）
 * @param videoId  当前集的视频 ID（19 位，episodes[].vid）
 * @param episode  当前第几集（1 起）
 * @param positionMs 已观看位置（毫秒）
 * 返回 { ok, skipped }：任何失败都静默，绝不抛给播放流程。
 */
export async function syncWatchProgress(seriesId, videoId, episode, positionMs = 1000) {
  const sid = String(seriesId || '').trim();
  const vid = String(videoId || '').trim();
  if (!validWireId(sid) || !validWireId(vid)) return { ok: false, skipped: '缺少剧集或视频标识' };
  if (!(await hasLogin())) return { ok: false, skipped: '未登录红果账号' };

  const ix = Math.max(0, Math.round(Number(episode) || 1) - 1); // UI 1 起 → 线上 0 起
  const pos = Math.max(1, Math.min(86400000, Math.round(Number(positionMs) || 1000)));
  const stamp = Date.now();
  const base = { is_delete: false, is_interactive_game: false, is_listen_mode: false, user_digg: false,
    use_soft_delete: false, meet_guide_comment_tag: false, user_playlet_comment_flag: false };
  const zeros = { chapter_index: 0, is_multi_season: 0, season_index: 0, digged_count: 0, duration: 0,
    episode_cnt: 0, origin_novel_book_id: 0, recent_reads: 0, retain_video_play_time: 0,
    series_play_cnt: 0, tone_id: 0 };
  // 大整数用裸数字字面量拼接，避免 JSON.stringify 把 19 位 ID 变成科学计数法。
  const history = `{${[
    `"book_id":${sid}`, '"book_type":2', `"vid":${vid}`, `"vid_index":${ix}`,
    `"current_play_position":${pos}`, `"player_accumulate_total_time":${pos}`,
    `"read_timestamp_ms":${stamp}`, `"update_timestamp_ms":${stamp}`,
    ...Object.entries(base).map(([k, v]) => `"${k}":${v}`),
    ...Object.entries(zeros).map(([k, v]) => `"${k}":${v}`),
  ].join(',')}}`;
  // 官方 read_progress/upload 的 book_id / item_id 用字符串（read_history/update 用数字）。
  const progress = `{${[
    `"book_id":"${sid}"`, '"book_type":2', `"item_id":"${vid}"`, `"vid_index":${ix}`,
    `"current_play_time":${pos}`, `"player_cumulative_total_duration":${pos}`,
    `"read_timestamp_ms":${stamp}`, '"progress_type":0', '"channel_id":0', '"cur_channel_id":0',
    '"page_index":0', '"paragraph_offset":0', '"tone_id":0', '"check_timestamp":false',
    '"is_listen_mode":false', '"is_local_book":false', '"listen_and_read":false', '"page_progress_rate":0.0',
  ].join(',')}}`;

  const reqId = () => `${Date.now()}-${100000000 + Math.floor(Math.random() * 900000000)}`;
  try {
    const bodyUpdate = gzipSync(Buffer.from(`{"update_datas":[${history}]}`, 'utf8'));
    const respUpdate = await signedCall('POST', '/reading/bookapi/read_history/update/v', {}, FAVORITES_HOST, {
      body: bodyUpdate, contentType: 'application/json; charset=UTF-8', contentEncoding: 'gzip',
      extraHeaders: { 'X-Reading-Request': reqId() },
    });
    if (!ackOk(respUpdate)) return { ok: false, skipped: '红果未确认历史更新' };

    const bodyUpload = gzipSync(Buffer.from(`{"books":[${progress}]}`, 'utf8'));
    const respUpload = await signedCall('POST', '/reading/bookapi/read_progress/upload/v', {}, FAVORITES_HOST, {
      body: bodyUpload, contentType: 'application/json; charset=UTF-8', contentEncoding: 'gzip',
      extraHeaders: { 'X-Reading-Request': reqId() },
    });
    if (!ackOk(respUpload)) return { ok: false, skipped: '红果未确认进度上报' };
    return { ok: true };
  } catch (_) {
    return { ok: false, skipped: '观看进度上报失败，本地记录已保留' };
  }
}
