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
 *  关键：视频 8-13MB 一次性走 base64 跨桥接会被截断（实测少 416KB），
 *  必须用 Range 分段下载（每段 512KB → base64 ~680KB 安全），再拼接。 */
export async function fetchDecryptedBytes(playInfo, onProgress, diag) {
  const baseHeaders = playInfo.userAgent ? { 'User-Agent': playInfo.userAgent } : {};
  const CHUNK = 256 * 1024;
  const parts = [];
  let total = 0, loaded = 0, lastStatus = 0, declaredCL = '?', rangeOk = false;

  for (;;) {
    const start = loaded;
    const end = loaded + CHUNK - 1;
    const res = await axios.get(playInfo.url, {
      responseType: 'arraybuffer', timeout: 120000,
      headers: { ...baseHeaders, Range: `bytes=${start}-${end}` },
    });
    lastStatus = res.status;
    const h = res.headers || {};
    declaredCL = h['Content-Length'] || h['content-length'] || declaredCL;
    const cr = h['Content-Range'] || h['content-range'];
    if (cr) {
      const m = /\/(\d+)/.exec(String(cr));
      if (m) total = Number(m[1]);
    }
    const part = new Uint8Array(res.data);
    if (!part.length) break;                   // 空响应，停止避免死循环
    parts.push(part);
    loaded += part.length;
    if (lastStatus === 206) rangeOk = true;
    if (onProgress) onProgress({ loaded, total: total || loaded });
    // 唯一结束依据：服务端声明的总长度。每段即使短于 CHUNK 也可能是被截断，
    // 必须从 loaded 位置续传下一段补齐，绝不能因「段长<CHUNK」提前 break。
    if (total > 0 && loaded >= total) break;
    if (lastStatus !== 206) break;             // 服务器忽略 Range，返回了全量
    if (parts.length > 400) break;             // 保险
  }

  // 拼接所有分段
  let buf = new Uint8Array(loaded);
  let o = 0;
  for (const p of parts) { buf.set(p, o); o += p.length; }

  if (diag) {
    diag.cl = total || declaredCL;
    diag.got = loaded;
    diag.pre = loaded;
    diag.status = lastStatus + (rangeOk ? '/206' : '');
    diag.parts = parts.length;
  }
  if (playInfo.keyBuffer) {
    const Buffer = globalThis.Buffer;
    const data = Buffer.from(buf);
    const decrypted = decryptMp4Buffer(data, playInfo.keyBuffer);
    buf = new Uint8Array(decrypted.buffer, decrypted.byteOffset, decrypted.byteLength);
  }
  if (diag) {
    diag.post = buf.length;
    diag.boxes = inspectMp4Boxes(buf);
  }
  return buf;
}

/** 下载并解密一集，返回 Blob（可播放） */
export async function fetchDecryptedEpisode(playInfo, onProgress) {
  const buf = await fetchDecryptedBytes(playInfo, onProgress);
  return new Blob([buf], { type: 'video/mp4' });
}
