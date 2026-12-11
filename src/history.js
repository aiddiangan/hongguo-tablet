// 观看历史：按剧去重存 localStorage，只保留最近观看的若干部。
// 记录里缓存分集列表，点历史卡片可以「秒开续播」，不必先等接口重新拉分集。
const KEY = 'greenleaf_history_v1';
const MAX = 80;

function readAll() {
  try {
    const raw = localStorage.getItem(KEY);
    const obj = raw ? JSON.parse(raw) : {};
    return obj && typeof obj === 'object' && !Array.isArray(obj) ? obj : {};
  } catch (_) {
    return {};
  }
}

function writeAll(obj) {
  try { localStorage.setItem(KEY, JSON.stringify(obj)); } catch (_) { /* 空间不足时静默忽略 */ }
}

/** 最近观看优先 */
export function listHistory() {
  const all = readAll();
  return Object.values(all)
    .filter(h => h && h.seriesId)
    .sort((a, b) => (Number(b.updatedAt) || 0) - (Number(a.updatedAt) || 0));
}

/** 开始播放（或切到）某一集时调用：同一部剧始终只有一条记录 */
export function recordHistory(entry) {
  if (!entry || !entry.seriesId) return;
  const all = readAll();
  const id = String(entry.seriesId);
  const old = all[id] || {};
  all[id] = {
    seriesId: id,
    title: entry.title || old.title || '',
    cover: entry.cover || old.cover || '',
    badge: entry.badge || old.badge || '',
    isComic: entry.isComic != null ? !!entry.isComic : !!old.isComic,
    total: Number(entry.total || old.total || 0) || 0,
    current: Number(entry.current || old.current || 0) || 0,
    episodes: Array.isArray(entry.episodes) && entry.episodes.length
      ? entry.episodes : (old.episodes || []),
    updatedAt: Date.now(),
  };
  const keys = Object.keys(all);
  if (keys.length > MAX) {
    keys.sort((a, b) => (Number(all[a].updatedAt) || 0) - (Number(all[b].updatedAt) || 0));
    for (let i = 0; i < keys.length - MAX; i++) delete all[keys[i]];
  }
  writeAll(all);
}

/** 只更新缓存的分集（不改动观看进度与排序），接口有新集数时调用 */
export function updateHistoryEpisodes(seriesId, episodes, total) {
  if (!seriesId || !Array.isArray(episodes) || !episodes.length) return;
  const all = readAll();
  const h = all[String(seriesId)];
  if (!h) return;
  h.episodes = episodes;
  h.total = Number(total) || episodes.length;
  writeAll(all);
}

export function removeHistory(seriesId) {
  const all = readAll();
  delete all[String(seriesId)];
  writeAll(all);
}

export function clearHistory() { writeAll({}); }
