// 调用 Android 原生插件，把解密后的 MP4 交给内置播放页（ExoPlayer 硬解 HEVC）
// 关键：大文件必须分块跨桥接传输，否则一次性传 13MB base64 会损坏/失败。
import { registerPlugin } from '@capacitor/core';

const VideoOpener = registerPlugin('VideoOpener', {
  web: {
    prepare: async () => { throw new Error('内置播放器仅在安卓设备可用'); },
    append: async () => {},
    finish: async () => { throw new Error('内置播放器仅在安卓设备可用'); },
  },
});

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

/** bytes: Uint8Array（已解密的 MP4）；name: 文件名。
 *  onProgress(pct) 会在写文件阶段回调；diag 会带上各段耗时。
 *  返回 { size, badChunk, ms } 供校验 */
export async function openInSystemPlayer(bytes, name, diag, onProgress) {
  // 拼全链路诊断文本，交给原生播放页显示（一张截图看全部环节）
  const dlMatch = diag && diag.cl !== '?' ? (Number(diag.cl) === Number(diag.got) ? 'OK' : '截断!') : '未知';
  const dText = [
    '下载 CL=' + (diag?.cl ?? '?') + ' got=' + (diag?.got ?? '?') + ' [' + dlMatch + '] st=' + (diag?.status ?? '?')
      + (diag?.msDl != null ? ' ' + diag.msDl + 'ms' : ''),
    '解密 ' + (diag?.pre ?? '?') + '->' + (diag?.post ?? '?') + ' bytes=' + bytes.length
      + (diag?.msDec != null ? ' ' + diag.msDec + 'ms' : ''),
    'BOX ' + (diag?.boxes ?? '?'),
  ].join('\n');

  // 文件名用纯 ASCII：部分安卓系统/ExoPlayer 解析中文路径会抛 NPE
  await VideoOpener.prepare({ name: 'video.mp4', diag: dText });
  const t0 = Date.now();
  // 每块 128KB：8MB 只需 63 次桥接往返（原来 32KB 要 249 次，正是"转圈久"的主因）。
  // 保留 len/sum 双校验，一旦桥接截断/错位会立刻记到 badChunk。
  const CHUNK = 128 * 1024;
  let badChunk = -1;
  let idx = 0;
  for (let i = 0; i < bytes.length; i += CHUNK, idx++) {
    const slice = bytes.subarray(i, Math.min(i + CHUNK, bytes.length));
    let sum = 0;
    for (let j = 0; j < slice.length; j++) sum += slice[j];
    const r = await VideoOpener.append({ data: toBase64(slice) });
    if (r && (Number(r.len) !== slice.length || Number(r.sum) !== sum)) badChunk = badChunk < 0 ? idx : badChunk;
    if (onProgress) onProgress(Math.round((i + slice.length) / bytes.length * 100));
  }
  const res = await VideoOpener.finish({ badChunk });
  return { ...(res || {}), badChunk, ms: Date.now() - t0 };
}
