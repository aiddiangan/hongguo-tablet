// 调用 Android 原生插件，把解密后的 MP4 交给内置播放页（ExoPlayer 硬解 HEVC）
// 关键：大文件必须分块跨桥接传输，否则一次性传 13MB base64 会损坏/失败。
import { registerPlugin } from '@capacitor/core';

export const ABORT_JOB = 'ABORT_JOB';

const VideoOpener = registerPlugin('VideoOpener', {
  web: {
    prepare: async () => { throw new Error('内置播放器仅在安卓设备可用'); },
    append: async () => {},
    finish: async () => { throw new Error('内置播放器仅在安卓设备可用'); },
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

// 全局串行队列：同一时刻只允许一个 prepare→append*→finish 序列。
// 不开这个的话，连续点选集会有两个任务交错写同一个文件、抢占同一个插件状态，
// 最终某个 append 的回调永远不回来 → 卡在"正在解密视频"。
let chain = Promise.resolve();

/** bytes: Uint8Array（已解密的 MP4）；name: 文件名。
 *  onProgress(pct) 写文件阶段进度；alive() 返回 false 时尽快中止（已被新请求取代）。 */
export async function openInSystemPlayer(bytes, name, diag, onProgress, alive) {
  const prev = chain;
  let release;
  chain = new Promise((r) => { release = r; });
  await prev;
  try {
    return await doOpen(bytes, name, diag, onProgress, alive);
  } finally {
    release();
  }
}

async function doOpen(bytes, name, diag, onProgress, alive) {
  const aborted = () => alive && !alive();
  const dlMatch = diag && diag.cl !== '?' ? (Number(diag.cl) === Number(diag.got) ? 'OK' : '截断!') : '未知';
  const dText = [
    '下载 CL=' + (diag?.cl ?? '?') + ' got=' + (diag?.got ?? '?') + ' [' + dlMatch + '] st=' + (diag?.status ?? '?')
      + (diag?.msDl != null ? ' ' + diag.msDl + 'ms' : ''),
    '解密 ' + (diag?.pre ?? '?') + '->' + (diag?.post ?? '?') + ' bytes=' + bytes.length
      + (diag?.msDec != null ? ' ' + diag.msDec + 'ms' : ''),
    'BOX ' + (diag?.boxes ?? '?'),
  ].join('\n');

  // 唯一文件名：固定 video.mp4 会在连续播放时把"正在播放的那个文件"覆盖掉，
  // 播放器随即读出错乱数据。每次准备用独立文件，旧文件由原生侧清理。
  const uniq = 'v_' + Date.now() + '_' + Math.floor(Math.random() * 1000) + '.mp4';
  await withTimeout(VideoOpener.prepare({ name: uniq, diag: dText }), 8000, '写入器初始化超时');

  const t0 = Date.now();
  // 每块 128KB：8MB 只需 63 次桥接往返（原来 32KB 要 249 次，正是"转圈久"的主因）。
  // 保留 len/sum 双校验，一旦桥接截断/错位会立刻记到 badChunk。
  const CHUNK = 128 * 1024;
  let badChunk = -1;
  let idx = 0;
  for (let i = 0; i < bytes.length; i += CHUNK, idx++) {
    if (aborted()) throw new Error(ABORT_JOB);
    const slice = bytes.subarray(i, Math.min(i + CHUNK, bytes.length));
    let sum = 0;
    for (let j = 0; j < slice.length; j++) sum += slice[j];
    const r = await withTimeout(VideoOpener.append({ data: toBase64(slice) }), 12000, '写入超时');
    if (r && (Number(r.len) !== slice.length || Number(r.sum) !== sum)) badChunk = badChunk < 0 ? idx : badChunk;
    if (onProgress) onProgress(Math.round((i + slice.length) / bytes.length * 100));
  }
  if (aborted()) throw new Error(ABORT_JOB);
  const res = await withTimeout(VideoOpener.finish({ badChunk }), 12000, '启动播放器超时');
  return { ...(res || {}), badChunk, ms: Date.now() - t0 };
}
