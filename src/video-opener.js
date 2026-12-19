// 调用 Android 原生插件，把解密后的 MP4 交给内置播放页（ExoPlayer 硬解 HEVC）
// 关键：大文件必须分块跨桥接传输，否则一次性传 13MB base64 会损坏/失败。
import { registerPlugin } from '@capacitor/core';

export const ABORT_JOB = 'ABORT_JOB';

const VideoOpener = registerPlugin('VideoOpener', {
  web: {
    prepare: async () => { throw new Error('内置播放器仅在安卓设备可用'); },
    append: async () => {},
    commit: async () => { throw new Error('内置播放器仅在安卓设备可用'); },
    finish: async () => { throw new Error('内置播放器仅在安卓设备可用'); },
    play: async () => { throw new Error('内置播放器仅在安卓设备可用'); },
    armNext: async () => {},
    favoriteResult: async () => {},
    openDouyinLogin: async () => {},
  },
});

/** 给单次桥接调用加硬超时：Capacitor 的回调偶尔会丢失，
 *  没有超时就会永远 await 下去（表现为"一直转圈"）。 */
function withTimeout(promise, ms, msg) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(msg)), ms);
    Promise.resolve(promise).then(
      (v) => { clearTimeout(t); resolve(v); },
      (e) => { clearTimeout(t); reject(e); },
    );
  });
}

/** 快速 base64：按 8KB 子块调 fromCharCode.apply，避免大数组 apply 爆栈，
 *  也比逐字节字符串拼接快一个量级。 */
function toBase64(bytes) {
  const SUB = 8192;
  let bin = '';
  for (let i = 0; i < bytes.length; i += SUB) {
    bin += String.fromCharCode.apply(null, bytes.subarray(i, Math.min(i + SUB, bytes.length)));
  }
  return btoa(bin);
}

// 全局串行队列：原生插件只有一个写入器，同一时刻只允许一个 prepare→append*→commit 序列。
// 不开这个的话，连续点选集会让两个任务交错写文件、抢占同一个插件状态，
// 最终某个 append 的回调永远不回来 → 卡在"正在准备视频"。
let chain = Promise.resolve();

async function withWriteLock(fn, alive) {
  if (alive && !alive()) throw new Error(ABORT_JOB);
  const prev = chain;
  let release;
  chain = new Promise((r) => { release = r; });
  await prev;
  try {
    // 排队期间可能已经被新的点击取代：这时绝不能再去写 8MB 文件，
    // 否则新任务要排在它后面等，界面又变成"卡住"。
    if (alive && !alive()) throw new Error(ABORT_JOB);
    return await fn();
  } finally {
    release();
  }
}

function diagText(diag, bytes) {
  const dlMatch = diag && diag.cl !== '?' ? (Number(diag.cl) === Number(diag.got) ? 'OK' : '截断!') : '未知';
  return [
    '下载 CL=' + (diag?.cl ?? '?') + ' got=' + (diag?.got ?? '?') + ' [' + dlMatch + '] st=' + (diag?.status ?? '?')
      + (diag?.msDl != null ? ' ' + diag.msDl + 'ms' : ''),
    '解密 ' + (diag?.pre ?? '?') + '->' + (diag?.post ?? '?') + ' bytes=' + bytes.length
      + (diag?.msDec != null ? ' ' + diag.msDec + 'ms' : ''),
    'BOX ' + (diag?.boxes ?? '?'),
  ].join('\n');
}

/** 只写文件，不播放。用于"预下载下一集"。返回 { path, size } */
export async function saveToCache(bytes, name, diag, onProgress, alive) {
  return withWriteLock(async () => {
    // 唯一文件名：固定 video.mp4 会在连续播放时把"正在播放的那个文件"覆盖掉。
    const uniq = 'v_' + Date.now() + '_' + Math.floor(Math.random() * 1000) + '.mp4';
    await withTimeout(VideoOpener.prepare({ name: uniq, diag: diagText(diag, bytes) }), 8000, '写入器初始化超时');

    // 每块 128KB：8MB 只需 63 次桥接往返（原来 32KB 要 249 次，正是"转圈久"的主因）。
    // 保留 len/sum 双校验，一旦桥接截断/错位会立刻记到 badChunk。
    const CHUNK = 128 * 1024;
    let badChunk = -1;
    let idx = 0;
    for (let i = 0; i < bytes.length; i += CHUNK, idx++) {
      if (alive && !alive()) throw new Error(ABORT_JOB);
      const slice = bytes.subarray(i, Math.min(i + CHUNK, bytes.length));
      let sum = 0;
      for (let j = 0; j < slice.length; j++) sum += slice[j];
      const r = await withTimeout(VideoOpener.append({ data: toBase64(slice) }), 12000, '写入超时');
      if (r && (Number(r.len) !== slice.length || Number(r.sum) !== sum)) badChunk = badChunk < 0 ? idx : badChunk;
      if (onProgress) onProgress(Math.round((i + slice.length) / bytes.length * 100));
    }
    if (alive && !alive()) throw new Error(ABORT_JOB);
    const res = await withTimeout(VideoOpener.commit({ badChunk }), 12000, '写入完成超时');
    return { ...(res || {}), badChunk };
  }, alive);
}

/** 播放缓存里已经写好的文件：从点击到出画基本是瞬时的 */
export async function playFile(path, meta) {
  const res = await withTimeout(VideoOpener.play({
    path,
    index: (meta && meta.index) || 0,
    total: (meta && meta.total) || 0,
    // 播放页的「选集」抽屉要这份列表；vid_index 不一定从 1 连续递增
    episodes: meta && meta.episodes ? JSON.stringify(meta.episodes) : '',
    title: (meta && meta.title) || '',
    diag: (meta && meta.diag) || '',
  }), 12000, '启动播放器超时');
  return res || {};
}

/** 写入 + 立即播放。meta: { index, total } */
export async function openInSystemPlayer(bytes, name, diag, onProgress, alive, meta) {
  const t0 = Date.now();
  const written = await saveToCache(bytes, name, diag, onProgress, alive);
  if (alive && !alive()) throw new Error(ABORT_JOB);
  await playFile(written.path, meta);
  return { ...written, ms: Date.now() - t0 };
}

/** 订阅"一集播完"事件（内置播放页在 STATE_ENDED 时发出） */
export function onEnded(cb) {
  return VideoOpener.addListener('ended', cb);
}

/** 订阅"用户在内置播放页的选集抽屉里点了某一集"事件 */
export function onPick(cb) {
  return VideoOpener.addListener('pick', cb);
}

/** 订阅"播放页已经切到第 N 集"（原生直接连播后通知，用来同步界面与预下载） */
export function onPlaying(cb) {
  return VideoOpener.addListener('playing', cb);
}

/** 订阅"用户退出播放页"（返回键 / 系统侧滑返回手势 / 左上角返回）。
 *  JS 收到后把界面切回首页浏览，避免停在黑底的播放 tab、再按返回就退出 APP。 */
export function onLeave(cb) {
  return VideoOpener.addListener('leave', cb);
}

/** 把收藏操作结果主动推给原生播放页（不依赖 evaluateJavascript 读异步返回值）。
 *  state: 'on' | 'off' | 'login' | 'error'；message 用于 Toast。 */
export async function reportFavorite(state, message = '', silent = false) {
  try {
    await withTimeout(VideoOpener.favoriteResult({ state, message, silent }), 4000, 'favoriteResult 超时');
  } catch (_) { /* 原生不在播放页时忽略 */ }
}

/** 告诉原生播放页「这一集已经预下载好，播完直接切，不用再问 JS」。
 *  这是自动连播最可靠的一条路：完全不依赖 WebView 是否及时响应事件。 */
export async function armNext(index, path) {
  if (!index || !path) return;
  try {
    await withTimeout(VideoOpener.armNext({ index: Number(index), path }), 4000, 'armNext 超时');
  } catch (_) { /* 失败不影响主流程：播完会退回 JS 准备 */ }
}

/** 打开抖音扫码登录页（原生 WebView 承载 OAuth 跳转链）。 */
export async function openDouyinLogin(url) {
  try {
    await withTimeout(VideoOpener.openDouyinLogin({ url }), 5000, '打开抖音登录页超时');
  } catch (_) { /* 非原生环境忽略 */ }
}

/** 订阅抖音授权完成后的 Cookie 回传。 */
export function onDouyinLoginResult(cb) {
  return VideoOpener.addListener('douyinLoginResult', cb);
}
