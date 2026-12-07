// Node zlib 兼容层（浏览器版），用 fflate 同步 gzip
// 统一用全局 Buffer（由 bundle banner 注入），避免多 Buffer 实例导致 isBuffer 失败
import { gzipSync as fflateGzip, gunzipSync as fflateGunzip } from 'fflate';

const B = () => globalThis.Buffer;

export function gzipSync(data, opts) {
  const u8 = data instanceof Uint8Array ? data : new TextEncoder().encode(String(data));
  return B().from(fflateGzip(u8, { level: opts?.level ?? 6 }));
}

export function gunzipSync(data, opts) {
  const u8 = data instanceof Uint8Array ? data : new TextEncoder().encode(String(data));
  return B().from(fflateGunzip(u8, opts?.maxOutputLength ? { maxOutputLength: opts.maxOutputLength } : undefined));
}
