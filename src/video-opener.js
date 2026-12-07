// 调用 Android 原生插件，把解密后的 MP4 交给系统播放器（支持 HEVC 硬解）
// 关键：大文件必须分块跨桥接传输，否则一次性传 13MB base64 会损坏/失败。
import { registerPlugin } from '@capacitor/core';

const VideoOpener = registerPlugin('VideoOpener', {
  web: {
    prepare: async () => { throw new Error('系统播放器仅在安卓设备可用'); },
    append: async () => {},
    finish: async () => { throw new Error('系统播放器仅在安卓设备可用'); },
  },
});

/** bytes: Uint8Array（已解密的 MP4）；name: 文件名。返回 { size } 供校验 */
export async function openInSystemPlayer(bytes, name) {
  // 文件名用纯 ASCII：部分安卓系统/ExoPlayer 解析中文路径会抛 NPE
  await VideoOpener.prepare({ name: 'video.mp4' });
  const CHUNK = 32 * 1024; // 每块 32KB，避免 Capacitor 桥接大字符串被截断
  let badChunk = -1;
  let idx = 0;
  for (let i = 0; i < bytes.length; i += CHUNK, idx++) {
    const slice = bytes.subarray(i, i + CHUNK);
    let bin = '';
    let sum = 0;
    for (let j = 0; j < slice.length; j++) { bin += String.fromCharCode(slice[j]); sum += slice[j]; }
    const r = await VideoOpener.append({ data: btoa(bin) });
    if (r && (Number(r.len) !== slice.length || Number(r.sum) !== sum)) badChunk = badChunk < 0 ? idx : badChunk;
  }
  const res = await VideoOpener.finish();
  return { ...(res || {}), badChunk };
}
