// 平板端统一数据层
// - 列表/搜索：抓官网 SSR 数据（经 CapacitorHttp 绕过 CORS）
// - 取分集/播放地址/解密：复用桌面版签名模块（已打包成浏览器 bundle）
import axios from './shims/axios.js';
import appSource from './native/app-source.bundle.js';
const { fetchAppEpisodeList, fetchAppPlayUrl, searchAppSeries } = appSource;
import { contentKeyToBuffer, decryptMp4Buffer } from './native/decrypt.js';

const SITE = 'https://hongguoduanju.com';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36';

const CATEGORIES = [
  { slug: 'real-drama', label: '真人剧' },
  { slug: 'comic-drama', label: '漫剧' },
  { slug: 'ai-drama', label: 'AI剧' },
  { slug: 'comic', label: '漫画' },
];

// ---------- 官网 SSR 解析 ----------
function unescapeJsonString(s) {
  try { return JSON.parse('"' + s + '"'); } catch (_) { return s; }
}

/** 从 SSR HTML 的 recommendList 里解析剧集卡片 */
function parseRecommendList(html) {
  const out = [];
  const re = /"series_id":"(\d{6,})"/g;
  let m;
  const seen = new Set();
  while ((m = re.exec(html))) {
    const sid = m[1];
    if (seen.has(sid)) continue;
    seen.add(sid);
    const chunk = html.slice(m.index, m.index + 4000);
    const nameM = chunk.match(/"series_name":"((?:[^"\\]|\\.)*)"/);
    if (!nameM) continue;
    const coverM = chunk.match(/"series_cover":"((?:[^"\\]|\\.)*)"/);
    const introM = chunk.match(/"series_intro":"((?:[^"\\]|\\.)*)"/);
    const epM = chunk.match(/"episode_cnt":(\d+)/);
    const ratingM = html.slice(Math.max(0, m.index - 600), m.index).match(/"rating":([0-9.]+)/);
    // 标签
    const tags = [];
    const tagM = chunk.match(/"tags":\[([^\]]*)\]/);
    if (tagM) for (const t of tagM[1].match(/"((?:[^"\\]|\\.)*)"/g) || []) tags.push(unescapeJsonString(t.slice(1, -1)));
    out.push({
      series_id: sid,
      series_title: unescapeJsonString(nameM[1]),
      cover: coverM ? unescapeJsonString(coverM[1]).replace(/\\\//g, '/') : '',
      intro: introM ? unescapeJsonString(introM[1]) : '',
      episode_count: epM ? parseInt(epM[1], 10) : 0,
      rating: ratingM ? parseFloat(ratingM[1]) : 0,
      tags: tags.slice(0, 4),
    });
  }
  return out;
}

async function fetchHtml(url) {
  const res = await axios.get(url, {
    headers: { 'User-Agent': UA, 'Accept-Language': 'zh-CN,zh;q=0.9' },
    responseType: 'text', timeout: 15000,
  });
  return typeof res.data === 'string' ? res.data : '';
}

export async function getCategories() { return CATEGORIES; }

/** 榜单分类：与官网「榜单」下拉一致 */
export const RANK_BOARDS = [
  { slug: 'hot-drama', label: '全部' },
  { slug: 'hot-comic-drama', label: '漫剧' },
  { slug: 'hot-real-drama', label: '真人剧' },
  { slug: 'hot-ai-drama', label: 'AI剧' },
];

/** 从 SSR HTML 里取出某个 JSON 字符串字段（值是转义过的 JSON），返回解析后的对象 */
function extractJsonField(html, key) {
  const marker = '"' + key + '":"';
  const start = html.indexOf(marker);
  if (start < 0) return null;
  let i = start + marker.length, out = '';
  for (; i < html.length; i++) {
    const ch = html[i];
    if (ch === '"' && html[i - 1] !== '\\') break;
    out += ch;
  }
  try { return JSON.parse(JSON.parse('"' + out + '"')); } catch (_) { return null; }
}

/** 榜单：/rank/{board} 的 SSR content.rankList（content 是内嵌 JSON 对象，不是字符串） */
export async function getRankList(board = 'hot-drama') {
  const html = await fetchHtml(`${SITE}/rank/${board}`);
  const i = html.indexOf('"rankList":[');
  let list = [];
  if (i >= 0) {
    const start = html.indexOf('[', i);
    // 括号配平截出完整数组（忽略字符串内的括号）
    let depth = 0, inStr = false, esc = false, end = -1;
    for (let p = start; p < html.length; p++) {
      const ch = html[p];
      if (inStr) {
        if (esc) esc = false;
        else if (ch === '\\') esc = true;
        else if (ch === '"') inStr = false;
        continue;
      }
      if (ch === '"') inStr = true;
      else if (ch === '[') depth++;
      else if (ch === ']') { depth--; if (depth === 0) { end = p + 1; break; } }
    }
    if (end > 0) { try { list = JSON.parse(html.slice(start, end)); } catch (_) { list = []; } }
  }
  return {
    results: list.map(r => ({
      series_id: String(r.seriesId || r.id || ''),
      series_title: r.title || '',
      cover: String(r.cover || '').replace(/\\\//g, '/'),
      intro: r.description || '',
      episode_count: Number(r.episodeCount) || 0,
      rating: parseFloat((r.scoreText || '').replace(/[^\d.]/g, '')) || 0,
      heat: r.heatText || r.primaryMetricText || '',
      rank: Number(r.rank) || 0,
      tags: (r.tags || []).slice(0, 4),
    })).filter(x => x.series_id),
  };
}

/** 漫画图片：/comic/{seriesId} 的 SSR content.chapter_info_list。
 *  返回 { chapters: [{ vid, index, images:[{url,width,height}] }] }
 *  vid：可选，请求指定话（服务端支持时按 vid 返回对应话，否则默认当前话） */
export async function getComicChapters(seriesId, vid = '') {
  const q = vid ? `?vid=${encodeURIComponent(vid)}` : '';
  const html = await fetchHtml(`${SITE}/comic/${seriesId}${q}`);
  const content = extractJsonField(html, 'content');
  const chapters = (content && content.chapter_info_list) || [];
  return {
    chapters: chapters.map((c, i) => ({
      vid: String(c.item_id || ''),
      index: i + 1,
      title: c.title || c.chapter_name || '',
      images: (c.pic_list || []).map(p => ({
        url: String(p.pic_url || p.low_pic_url || '').replace(/\\\//g, '/'),
        width: Number(p.width) || 0,
        height: Number(p.height) || 0,
      })).filter(x => x.url),
    })).filter(x => x.images.length),
  };
}

/** 分类浏览：genre=题材slug, page=页码 */
export async function browseList({ category = 'real-drama', genre = '', page = 1 } = {}) {
  let url = `${SITE}/category/${category}`;
  if (genre) url += `/${genre}`;
  if (page > 1) url += `?page=${page}`;
  const html = await fetchHtml(url);
  const results = parseRecommendList(html);
  let genres = [];
  const seen = new Set();
  for (const mm of html.matchAll(/href="\/category\/[a-z0-9-]+\/([a-z0-9-]+)"[^>]*>([^<]{1,8})</g)) {
    const slug = mm[1], label = mm[2].trim();
    if (slug && label && !seen.has(slug)) { seen.add(slug); genres.push({ slug, label }); }
  }
  let totalPages = 1;
  const pm = html.match(/"totalPages":(\d+)/) || html.match(/[?&]page=(\d+)/g);
  if (pm) totalPages = parseInt(pm[1] || pm[pm.length - 1].match(/\d+/)[0], 10) || 1;
  return { results, genres, totalPages, total: results.length };
}

/** 搜索：优先用签名搜索接口（与官网 App 同源）；失败时回退官网 HTML 抓取 */
export async function searchSeries(keyword) {
  const kw = String(keyword || '').trim();
  if (!kw) return { results: [] };
  try {
    const res = await searchAppSeries(kw, { deadline: Date.now() + 15000 });
    if (res?.results?.length) {
      return { results: res.results.map(r => ({ ...r, rating: 0, tags: [] })) };
    }
  } catch (e) {
    // 签名搜索失败（如网络抖动）→ 回退官网 HTML
  }
  const url = `${SITE}/search/${encodeURIComponent(kw)}`;
  const html = await fetchHtml(url);
  let results = parseRecommendList(html);
  if (!results.length) {
    const re = /"series_id":"?(\d{6,})"?[^{}]{0,400}?"series_name":"((?:[^"\\]|\\.)*)"/g;
    let m; const seen = new Set();
    while ((m = re.exec(html))) {
      if (seen.has(m[1])) continue; seen.add(m[1]);
      results.push({ series_id: m[1], series_title: unescapeJsonString(m[2]), cover: '', intro: '', episode_count: 0, rating: 0, tags: [] });
    }
  }
  return { results };
}

/** 取分集列表（签名接口，可拿全集） */
export async function getEpisodes(seriesId) {
  const data = await fetchAppEpisodeList(String(seriesId), { deadline: Date.now() + 20000 });
  return data; // { series_id, series_title, total, episodes:[{vid,vid_index,title,cover}] }
}

/** 取单集播放地址 + 解密 key */
export async function getPlayInfo(vid, seriesId, vidIndex) {
  const info = await fetchAppPlayUrl(String(vid), {
    deadline: Date.now() + 20000, quality: 'auto',
    seriesId, vidIndex,
  });
  return {
    url: info.url,
    codec: info.codec || '',
    keyBuffer: contentKeyToBuffer(info.contentKey),
    userAgent: info.userAgent || '',
  };
}

/** 检查 MP4 顶层 box 结构，用于诊断文件是否被截断 */
function inspectMp4Boxes(buf) {
  const out = [];
  try {
    const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
    let p = 0;
    for (let i = 0; i < 8 && p + 8 <= buf.length; i++) {
      let sz = dv.getUint32(p);
      let hdr = 8;
      if (sz === 1) { sz = Number(dv.getBigUint64(p + 8)); hdr = 16; }
      else if (sz === 0) sz = buf.length - p;
      const typ = String.fromCharCode(buf[p + 4], buf[p + 5], buf[p + 6], buf[p + 7]);
      out.push(typ + ':' + sz);
      if (sz < hdr) { out.push('BAD@' + p); break; }
      p += sz;
    }
    out.push('END=' + p + '/' + buf.length);
  } catch (e) { out.push('ERR:' + e.message); }
  return out.join(' ');
}

/** 下载并解密一集，返回解密后的 Uint8Array。diag 对象会被填入全链路诊断信息
 *  opts.signal：外部中止信号（连续点选集时用来立刻掐掉上一个下载）
 *  关键：视频 8-13MB 一次性走 base64 跨桥接会被截断（实测少 416KB）。 */
export async function fetchDecryptedBytes(playInfo, onProgress, diag, opts) {
  // 视频 CDN 允许 CORS（ACAO:*），用 WebView 原生 fetch 直接拿 ArrayBuffer，
  // 完全绕开 CapacitorHttp base64 桥接——那会把 8MB 视频静默截断。
  const baseHeaders = playInfo.userAgent ? { 'User-Agent': playInfo.userAgent } : {};
  const tDl = Date.now();
  const res = await axios.get(playInfo.url, {
    responseType: 'arraybuffer', timeout: 180000,
    headers: baseHeaders,
    webFetch: true,
    signal: opts && opts.signal,
    onDownloadProgress: (e) => { if (onProgress) onProgress(e); },
  });
  let buf = new Uint8Array(res.data);
  const h = res.headers || {};

  if (diag) {
    diag.cl = h['Content-Length'] || h['content-length'] || '?';
    diag.got = buf.length;
    diag.pre = buf.length;
    diag.status = 'webfetch';
    diag.parts = 1;
    diag.msDl = Date.now() - tDl;
  }
  const tDec = Date.now();
  if (playInfo.keyBuffer) {
    const Buffer = globalThis.Buffer;
    const data = Buffer.from(buf);
    const decrypted = decryptMp4Buffer(data, playInfo.keyBuffer);
    buf = new Uint8Array(decrypted.buffer, decrypted.byteOffset, decrypted.byteLength);
  }
  if (diag) {
    diag.post = buf.length;
    diag.boxes = inspectMp4Boxes(buf);
    diag.msDec = Date.now() - tDec;
  }
  return buf;
}

/** 下载并解密一集，返回 Blob（可播放） */
export async function fetchDecryptedEpisode(playInfo, onProgress) {
  const buf = await fetchDecryptedBytes(playInfo, onProgress);
  return new Blob([buf], { type: 'video/mp4' });
}
