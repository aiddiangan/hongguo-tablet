// 红果账号：官网扫码登录 + 云端「追更 / 预约」读取。
// 登录 Cookie 由 CapacitorHttp 的原生 Cookie 管理器持久化，JS 这里只保存昵称缓存。
import axios from './shims/axios.js';
import { CapacitorCookies } from '@capacitor/core';
import appSource from './native/app-source.bundle.js';

const { signedAccountRequest, getAccountIdentity, requestJson } = appSource;

const WEB_BASE = 'https://hongguoduanju.com';
const WEB_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36';
const WEB_QUERY = {
  aid: '513755', passport_jssdk_version: '3.4.10', passport_jssdk_type: 'normal',
  account_sdk_source: 'web', is_from_ttaccountsdk: '1', language: 'zh',
};
const PROFILE_KEY = 'greenleaf_account_profile_v1';
const COOKIE_KEY = 'greenleaf_account_cookies_v1';

let login = null;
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
  const data = responseData(payload);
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
  const data = responseData(payload);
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

async function webRequest(url, referer = `${WEB_BASE}/`) {
  const header = cookieHeader();
  const res = await axios.get(url, {
    headers: {
      'User-Agent': WEB_UA, Referer: referer,
      ...(url.startsWith(WEB_BASE) ? { Origin: WEB_BASE } : {}),
      Accept: 'application/json, text/javascript',
      ...(header ? { Cookie: header } : {}),
    },
    timeout: 15000,
    transformResponse: [],
  });
  absorbCookies(res.headers?.['Set-Cookie'] || res.headers?.['set-cookie']);
  const raw = typeof res.data === 'string' ? res.data : JSON.stringify(res.data || {});
  if (!raw.trim()) throw new Error('红果网页登录响应为空');
  try { return JSON.parse(raw); }
  catch (_) { throw new Error('红果网页登录响应格式异常'); }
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
    const account = parseProfile(await webJson('/passport/account/info/v2/'));
    saveProfile(account);
    return { signedIn: true, account };
  } catch (_) {
    clearProfile();
    return { signedIn: false, account: null };
  }
}

/** 获取红果扫码登录二维码；Cookie 由原生层保存，下次启动自动恢复。 */
export async function startLogin() {
  const qr = parseQr(await webJson('/passport/web/get_qrcode/', { next: `${WEB_BASE}/` }));
  login = { id: String(Date.now()), token: qr.token, expiresAt: Date.now() + qr.expiresIn * 1000 };
  return { loginId: login.id, image: qr.image, expiresIn: qr.expiresIn };
}

export function cancelLogin() { login = null; }

/** 轮询扫码状态：pending / expired / signed-in。 */
export async function pollLogin(loginId) {
  const current = login;
  if (!current || current.id !== String(loginId)) return { status: 'cancelled' };
  if (Date.now() >= current.expiresAt) { login = null; return { status: 'expired' }; }
  const data = responseData(await webJson('/passport/web/check_qrconnect/', {
    next: `${WEB_BASE}/`, token: current.token,
  }));
  const state = String(data.status || '');
  if (state === '5' || state === 'expired') { login = null; return { status: 'expired' }; }
  if (state !== '3' && state !== 'confirmed') return { status: 'pending' };
  // 扫码确认后官网会返回一个登录跳转，跟着走一遍才能拿到 session Cookie。
  if (data.redirect_url) {
    const target = new URL(String(data.redirect_url), WEB_BASE);
    if (target.protocol !== 'https:' || !(target.hostname === 'hongguoduanju.com' || target.hostname.endsWith('.hongguoduanju.com'))) {
      throw new Error('登录确认跳转到了不支持的站点');
    }
    await webRequest(target.href);
  }
  const account = parseProfile(await webJson('/passport/account/info/v2/'));
  saveProfile(account);
  login = null;
  return { status: 'signed-in', account };
}

export async function logout() {
  login = null;
  clearProfile();
  cookies.clear(); saveCookies();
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
  const identity = await getAccountIdentity();
  const signed = signedAccountRequest(apiPath, values, identity, host);
  const header = cookieHeader();
  return requestJson(signed.url, {
    method: 'GET', headers: header ? { ...signed.headers, Cookie: header } : signed.headers,
    preserveLargeIntegerFields: ['vid', 'video_id', 'item_id', 'series_id'],
  }, Date.now() + 15000);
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
