// 调用 Android 原生插件，把解密后的 MP4 交给系统播放器（支持 HEVC 硬解）
import { registerPlugin } from '@capacitor/core';

const VideoOpener = registerPlugin('VideoOpener', {
  web: {
    open: async () => { throw new Error('系统播放器仅在安卓设备可用'); },
  },
});

/** bytes: Uint8Array（已解密的 MP4）；name: 文件名 */
export async function openInSystemPlayer(bytes, name) {
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  const b64 = btoa(bin);
  await VideoOpener.open({ data: b64, name: name || 'video.mp4' });
}
