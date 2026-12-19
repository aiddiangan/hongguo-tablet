// 搜索历史：只保存在本机，最近搜索排在最前。
const KEY = 'greenleaf_search_history_v1';
const MAX = 30;

function readAll() {
  try {
    const raw = localStorage.getItem(KEY);
    const arr = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(arr)) return [];
    return arr.filter(x => typeof x === 'string' && x.trim()).slice(0, MAX);
  } catch (_) {
    return [];
  }
}

function writeAll(list) {
  try { localStorage.setItem(KEY, JSON.stringify(list.slice(0, MAX))); } catch (_) { /* 空间不足时忽略 */ }
}

export function listSearchHistory() { return readAll(); }

export function saveSearchTerm(term) {
  const key = String(term || '').trim();
  if (!key) return readAll();
  const list = readAll().filter(x => x !== key);
  list.unshift(key);
  writeAll(list);
  return list;
}

export function removeSearchTerm(term) {
  const list = readAll().filter(x => x !== String(term));
  writeAll(list);
  return list;
}

export function clearSearchHistory() { writeAll([]); return []; }
