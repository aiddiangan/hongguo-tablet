// Node crypto 兼容层（浏览器版）
// 用 @noble/hashes + @noble/ciphers 实现签名模块用到的全部 crypto API。
// 注意：noble 的 cipher 是一次性的（只有 encrypt/decrypt），
// 这里把 update() 的数据缓存，在 final() 时一次性加解密，以匹配
// Node crypto 的 `cipher.update(data); cipher.final()` 调用模式。
import { md5 } from '@noble/hashes/legacy';
import { sha512, sha256 } from '@noble/hashes/sha2';
import { ecb, cbc } from '@noble/ciphers/aes';
import { hmac } from '@noble/hashes/hmac';
// 统一用全局 Buffer（由 bundle banner 注入），避免多实例导致 isBuffer 失败
const Buffer = globalThis.Buffer;

function toU8(data) {
  if (data == null) return new Uint8Array(0);
  if (Buffer.isBuffer(data)) return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  if (data instanceof Uint8Array) return data;
  if (typeof data === 'string') return new TextEncoder().encode(data);
  if (data instanceof ArrayBuffer) return new Uint8Array(data);
  return new TextEncoder().encode(String(data));
}
function concatU8(chunks) {
  if (chunks.length === 1) return chunks[0];
  let len = 0; for (const c of chunks) len += c.length;
  const out = new Uint8Array(len);
  let off = 0; for (const c of chunks) { out.set(c, off); off += c.length; }
  return out;
}

const HASHES = { md5, sha512, sha256 };

class Hash {
  constructor(fn) { this.fn = fn; this.chunks = []; }
  update(data) { this.chunks.push(toU8(data)); return this; }
  digest(enc) {
    const out = Buffer.from(this.fn(concatU8(this.chunks)));
    return enc ? out.toString(enc) : out;
  }
}

export function createHash(alg) {
  const fn = HASHES[String(alg).toLowerCase()];
  if (!fn) throw new Error('unsupported hash: ' + alg);
  return new Hash(fn);
}

export function createHmac(alg, key) {
  const fn = HASHES[String(alg).toLowerCase()];
  if (!fn) throw new Error('unsupported hmac: ' + alg);
  return {
    _chunks: [],
    update(data) { this._chunks.push(toU8(data)); return this; },
    digest(enc) {
      const out = Buffer.from(hmac(fn, toU8(key), concatU8(this._chunks)));
      return enc ? out.toString(enc) : out;
    },
  };
}

function aesOp(alg, decrypt) {
  const name = String(alg).toLowerCase();
  if (name === 'aes-128-ecb' || name === 'aes-192-ecb' || name === 'aes-256-ecb') return 'ecb';
  if (name === 'aes-128-cbc' || name === 'aes-192-cbc' || name === 'aes-256-cbc') return 'cbc';
  return null;
}

function makeCipher(alg, key, iv, decrypt) {
  const op = aesOp(alg, decrypt);
  if (!op) throw new Error('unsupported cipher: ' + alg);
  const k = toU8(key);
  let autoPadding = true; // Node 默认开启 PKCS7 padding
  const run = (data) => {
    const opts = { disablePadding: !autoPadding };
    const cipher = op === 'ecb'
      ? ecb(k, opts)
      : cbc(k, toU8(iv), opts);
    return Buffer.from(decrypt ? cipher.decrypt(data) : cipher.encrypt(data));
  };
  return {
    _chunks: [],
    setAutoPadding(v) { autoPadding = !!v; return this; },
    update(data) { this._chunks.push(toU8(data)); return Buffer.alloc(0); },
    final() { return run(concatU8(this._chunks)); },
  };
}

export function createCipheriv(alg, key, iv) { return makeCipher(alg, key, iv, false); }
export function createDecipheriv(alg, key, iv) { return makeCipher(alg, key, iv, true); }

function toBase64Url(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function randomUUID() {
  const b = new Uint8Array(16);
  if (globalThis.crypto && globalThis.crypto.getRandomValues) globalThis.crypto.getRandomValues(b);
  else for (let i = 0; i < 16; i++) b[i] = Math.floor(Math.random() * 256);
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const hex = Array.from(b, x => x.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0,8)}-${hex.slice(8,12)}-${hex.slice(12,16)}-${hex.slice(16,20)}-${hex.slice(20)}`;
}

export function randomBytes(n) {
  const b = new Uint8Array(n);
  if (globalThis.crypto && globalThis.crypto.getRandomValues) globalThis.crypto.getRandomValues(b);
  else for (let i = 0; i < n; i++) b[i] = Math.floor(Math.random() * 256);
  const buf = Buffer.from(b);
  // buffer 6.x polyfill 不支持 base64url，实例级补丁覆盖
  const orig = buf.toString.bind(buf);
  buf.toString = (enc, ...rest) => (enc === 'base64url' ? toBase64Url(b) : orig(enc, ...rest));
  return buf;
}

export default {
  createHash, createHmac, createCipheriv, createDecipheriv, randomBytes, randomUUID,
};
