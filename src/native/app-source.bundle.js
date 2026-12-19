import { Buffer as __B } from 'buffer';
globalThis.Buffer = __B;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __esm = (fn, res, err2) => function __init() {
  if (err2) throw err2[0];
  try {
    return fn && (res = (0, fn[__getOwnPropNames(fn)[0]])(fn = 0)), res;
  } catch (e) {
    throw err2 = [e], e;
  }
};
var __commonJS = (cb, mod) => function __require() {
  try {
    return mod || (0, cb[__getOwnPropNames(cb)[0]])((mod = { exports: {} }).exports, mod), mod.exports;
  } catch (e) {
    throw mod = 0, e;
  }
};
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// node_modules/@noble/hashes/esm/utils.js
function isBytes(a) {
  return a instanceof Uint8Array || ArrayBuffer.isView(a) && a.constructor.name === "Uint8Array";
}
function anumber(n) {
  if (!Number.isSafeInteger(n) || n < 0)
    throw new Error("positive integer expected, got " + n);
}
function abytes(b, ...lengths) {
  if (!isBytes(b))
    throw new Error("Uint8Array expected");
  if (lengths.length > 0 && !lengths.includes(b.length))
    throw new Error("Uint8Array expected of length " + lengths + ", got length=" + b.length);
}
function ahash(h) {
  if (typeof h !== "function" || typeof h.create !== "function")
    throw new Error("Hash should be wrapped by utils.createHasher");
  anumber(h.outputLen);
  anumber(h.blockLen);
}
function aexists(instance, checkFinished = true) {
  if (instance.destroyed)
    throw new Error("Hash instance has been destroyed");
  if (checkFinished && instance.finished)
    throw new Error("Hash#digest() has already been called");
}
function aoutput(out, instance) {
  abytes(out);
  const min = instance.outputLen;
  if (out.length < min) {
    throw new Error("digestInto() expects output buffer of length at least " + min);
  }
}
function clean(...arrays) {
  for (let i2 = 0; i2 < arrays.length; i2++) {
    arrays[i2].fill(0);
  }
}
function createView(arr) {
  return new DataView(arr.buffer, arr.byteOffset, arr.byteLength);
}
function rotr(word, shift) {
  return word << 32 - shift | word >>> shift;
}
function rotl(word, shift) {
  return word << shift | word >>> 32 - shift >>> 0;
}
function utf8ToBytes(str) {
  if (typeof str !== "string")
    throw new Error("string expected");
  return new Uint8Array(new TextEncoder().encode(str));
}
function toBytes(data) {
  if (typeof data === "string")
    data = utf8ToBytes(data);
  abytes(data);
  return data;
}
function createHasher(hashCons) {
  const hashC = (msg) => hashCons().update(toBytes(msg)).digest();
  const tmp = hashCons();
  hashC.outputLen = tmp.outputLen;
  hashC.blockLen = tmp.blockLen;
  hashC.create = () => hashCons();
  return hashC;
}
var Hash;
var init_utils = __esm({
  "node_modules/@noble/hashes/esm/utils.js"() {
    Hash = class {
    };
  }
});

// node_modules/@noble/hashes/esm/_md.js
function setBigUint64(view, byteOffset, value, isLE2) {
  if (typeof view.setBigUint64 === "function")
    return view.setBigUint64(byteOffset, value, isLE2);
  const _32n2 = BigInt(32);
  const _u32_max = BigInt(4294967295);
  const wh = Number(value >> _32n2 & _u32_max);
  const wl = Number(value & _u32_max);
  const h = isLE2 ? 4 : 0;
  const l = isLE2 ? 0 : 4;
  view.setUint32(byteOffset + h, wh, isLE2);
  view.setUint32(byteOffset + l, wl, isLE2);
}
function Chi(a, b, c) {
  return a & b ^ ~a & c;
}
function Maj(a, b, c) {
  return a & b ^ a & c ^ b & c;
}
var HashMD, SHA256_IV, SHA512_IV;
var init_md = __esm({
  "node_modules/@noble/hashes/esm/_md.js"() {
    init_utils();
    HashMD = class extends Hash {
      constructor(blockLen, outputLen, padOffset, isLE2) {
        super();
        this.finished = false;
        this.length = 0;
        this.pos = 0;
        this.destroyed = false;
        this.blockLen = blockLen;
        this.outputLen = outputLen;
        this.padOffset = padOffset;
        this.isLE = isLE2;
        this.buffer = new Uint8Array(blockLen);
        this.view = createView(this.buffer);
      }
      update(data) {
        aexists(this);
        data = toBytes(data);
        abytes(data);
        const { view, buffer, blockLen } = this;
        const len = data.length;
        for (let pos = 0; pos < len; ) {
          const take = Math.min(blockLen - this.pos, len - pos);
          if (take === blockLen) {
            const dataView = createView(data);
            for (; blockLen <= len - pos; pos += blockLen)
              this.process(dataView, pos);
            continue;
          }
          buffer.set(data.subarray(pos, pos + take), this.pos);
          this.pos += take;
          pos += take;
          if (this.pos === blockLen) {
            this.process(view, 0);
            this.pos = 0;
          }
        }
        this.length += data.length;
        this.roundClean();
        return this;
      }
      digestInto(out) {
        aexists(this);
        aoutput(out, this);
        this.finished = true;
        const { buffer, view, blockLen, isLE: isLE2 } = this;
        let { pos } = this;
        buffer[pos++] = 128;
        clean(this.buffer.subarray(pos));
        if (this.padOffset > blockLen - pos) {
          this.process(view, 0);
          pos = 0;
        }
        for (let i2 = pos; i2 < blockLen; i2++)
          buffer[i2] = 0;
        setBigUint64(view, blockLen - 8, BigInt(this.length * 8), isLE2);
        this.process(view, 0);
        const oview = createView(out);
        const len = this.outputLen;
        if (len % 4)
          throw new Error("_sha2: outputLen should be aligned to 32bit");
        const outLen = len / 4;
        const state = this.get();
        if (outLen > state.length)
          throw new Error("_sha2: outputLen bigger than state");
        for (let i2 = 0; i2 < outLen; i2++)
          oview.setUint32(4 * i2, state[i2], isLE2);
      }
      digest() {
        const { buffer, outputLen } = this;
        this.digestInto(buffer);
        const res = buffer.slice(0, outputLen);
        this.destroy();
        return res;
      }
      _cloneInto(to) {
        to || (to = new this.constructor());
        to.set(...this.get());
        const { blockLen, buffer, length, finished, destroyed, pos } = this;
        to.destroyed = destroyed;
        to.finished = finished;
        to.length = length;
        to.pos = pos;
        if (length % blockLen)
          to.buffer.set(buffer);
        return to;
      }
      clone() {
        return this._cloneInto();
      }
    };
    SHA256_IV = /* @__PURE__ */ Uint32Array.from([
      1779033703,
      3144134277,
      1013904242,
      2773480762,
      1359893119,
      2600822924,
      528734635,
      1541459225
    ]);
    SHA512_IV = /* @__PURE__ */ Uint32Array.from([
      1779033703,
      4089235720,
      3144134277,
      2227873595,
      1013904242,
      4271175723,
      2773480762,
      1595750129,
      1359893119,
      2917565137,
      2600822924,
      725511199,
      528734635,
      4215389547,
      1541459225,
      327033209
    ]);
  }
});

// node_modules/@noble/hashes/esm/legacy.js
var SHA1_IV, p32, K, MD5_IV, MD5_W, MD5, md5;
var init_legacy = __esm({
  "node_modules/@noble/hashes/esm/legacy.js"() {
    init_md();
    init_utils();
    SHA1_IV = /* @__PURE__ */ Uint32Array.from([
      1732584193,
      4023233417,
      2562383102,
      271733878,
      3285377520
    ]);
    p32 = /* @__PURE__ */ Math.pow(2, 32);
    K = /* @__PURE__ */ Array.from({ length: 64 }, (_, i2) => Math.floor(p32 * Math.abs(Math.sin(i2 + 1))));
    MD5_IV = /* @__PURE__ */ SHA1_IV.slice(0, 4);
    MD5_W = /* @__PURE__ */ new Uint32Array(16);
    MD5 = class extends HashMD {
      constructor() {
        super(64, 16, 8, true);
        this.A = MD5_IV[0] | 0;
        this.B = MD5_IV[1] | 0;
        this.C = MD5_IV[2] | 0;
        this.D = MD5_IV[3] | 0;
      }
      get() {
        const { A, B: B2, C, D } = this;
        return [A, B2, C, D];
      }
      set(A, B2, C, D) {
        this.A = A | 0;
        this.B = B2 | 0;
        this.C = C | 0;
        this.D = D | 0;
      }
      process(view, offset) {
        for (let i2 = 0; i2 < 16; i2++, offset += 4)
          MD5_W[i2] = view.getUint32(offset, true);
        let { A, B: B2, C, D } = this;
        for (let i2 = 0; i2 < 64; i2++) {
          let F, g, s;
          if (i2 < 16) {
            F = Chi(B2, C, D);
            g = i2;
            s = [7, 12, 17, 22];
          } else if (i2 < 32) {
            F = Chi(D, B2, C);
            g = (5 * i2 + 1) % 16;
            s = [5, 9, 14, 20];
          } else if (i2 < 48) {
            F = B2 ^ C ^ D;
            g = (3 * i2 + 5) % 16;
            s = [4, 11, 16, 23];
          } else {
            F = C ^ (B2 | ~D);
            g = 7 * i2 % 16;
            s = [6, 10, 15, 21];
          }
          F = F + A + K[i2] + MD5_W[g];
          A = D;
          D = C;
          C = B2;
          B2 = B2 + rotl(F, s[i2 % 4]);
        }
        A = A + this.A | 0;
        B2 = B2 + this.B | 0;
        C = C + this.C | 0;
        D = D + this.D | 0;
        this.set(A, B2, C, D);
      }
      roundClean() {
        clean(MD5_W);
      }
      destroy() {
        this.set(0, 0, 0, 0);
        clean(this.buffer);
      }
    };
    md5 = /* @__PURE__ */ createHasher(() => new MD5());
  }
});

// node_modules/@noble/hashes/esm/_u64.js
function fromBig(n, le = false) {
  if (le)
    return { h: Number(n & U32_MASK64), l: Number(n >> _32n & U32_MASK64) };
  return { h: Number(n >> _32n & U32_MASK64) | 0, l: Number(n & U32_MASK64) | 0 };
}
function split(lst, le = false) {
  const len = lst.length;
  let Ah = new Uint32Array(len);
  let Al = new Uint32Array(len);
  for (let i2 = 0; i2 < len; i2++) {
    const { h, l } = fromBig(lst[i2], le);
    [Ah[i2], Al[i2]] = [h, l];
  }
  return [Ah, Al];
}
function add(Ah, Al, Bh, Bl) {
  const l = (Al >>> 0) + (Bl >>> 0);
  return { h: Ah + Bh + (l / 2 ** 32 | 0) | 0, l: l | 0 };
}
var U32_MASK64, _32n, shrSH, shrSL, rotrSH, rotrSL, rotrBH, rotrBL, add3L, add3H, add4L, add4H, add5L, add5H;
var init_u64 = __esm({
  "node_modules/@noble/hashes/esm/_u64.js"() {
    U32_MASK64 = /* @__PURE__ */ BigInt(2 ** 32 - 1);
    _32n = /* @__PURE__ */ BigInt(32);
    shrSH = (h, _l, s) => h >>> s;
    shrSL = (h, l, s) => h << 32 - s | l >>> s;
    rotrSH = (h, l, s) => h >>> s | l << 32 - s;
    rotrSL = (h, l, s) => h << 32 - s | l >>> s;
    rotrBH = (h, l, s) => h << 64 - s | l >>> s - 32;
    rotrBL = (h, l, s) => h >>> s - 32 | l << 64 - s;
    add3L = (Al, Bl, Cl) => (Al >>> 0) + (Bl >>> 0) + (Cl >>> 0);
    add3H = (low, Ah, Bh, Ch) => Ah + Bh + Ch + (low / 2 ** 32 | 0) | 0;
    add4L = (Al, Bl, Cl, Dl) => (Al >>> 0) + (Bl >>> 0) + (Cl >>> 0) + (Dl >>> 0);
    add4H = (low, Ah, Bh, Ch, Dh) => Ah + Bh + Ch + Dh + (low / 2 ** 32 | 0) | 0;
    add5L = (Al, Bl, Cl, Dl, El) => (Al >>> 0) + (Bl >>> 0) + (Cl >>> 0) + (Dl >>> 0) + (El >>> 0);
    add5H = (low, Ah, Bh, Ch, Dh, Eh) => Ah + Bh + Ch + Dh + Eh + (low / 2 ** 32 | 0) | 0;
  }
});

// node_modules/@noble/hashes/esm/sha2.js
var SHA256_K, SHA256_W, SHA256, K512, SHA512_Kh, SHA512_Kl, SHA512_W_H, SHA512_W_L, SHA512, sha256, sha512;
var init_sha2 = __esm({
  "node_modules/@noble/hashes/esm/sha2.js"() {
    init_md();
    init_u64();
    init_utils();
    SHA256_K = /* @__PURE__ */ Uint32Array.from([
      1116352408,
      1899447441,
      3049323471,
      3921009573,
      961987163,
      1508970993,
      2453635748,
      2870763221,
      3624381080,
      310598401,
      607225278,
      1426881987,
      1925078388,
      2162078206,
      2614888103,
      3248222580,
      3835390401,
      4022224774,
      264347078,
      604807628,
      770255983,
      1249150122,
      1555081692,
      1996064986,
      2554220882,
      2821834349,
      2952996808,
      3210313671,
      3336571891,
      3584528711,
      113926993,
      338241895,
      666307205,
      773529912,
      1294757372,
      1396182291,
      1695183700,
      1986661051,
      2177026350,
      2456956037,
      2730485921,
      2820302411,
      3259730800,
      3345764771,
      3516065817,
      3600352804,
      4094571909,
      275423344,
      430227734,
      506948616,
      659060556,
      883997877,
      958139571,
      1322822218,
      1537002063,
      1747873779,
      1955562222,
      2024104815,
      2227730452,
      2361852424,
      2428436474,
      2756734187,
      3204031479,
      3329325298
    ]);
    SHA256_W = /* @__PURE__ */ new Uint32Array(64);
    SHA256 = class extends HashMD {
      constructor(outputLen = 32) {
        super(64, outputLen, 8, false);
        this.A = SHA256_IV[0] | 0;
        this.B = SHA256_IV[1] | 0;
        this.C = SHA256_IV[2] | 0;
        this.D = SHA256_IV[3] | 0;
        this.E = SHA256_IV[4] | 0;
        this.F = SHA256_IV[5] | 0;
        this.G = SHA256_IV[6] | 0;
        this.H = SHA256_IV[7] | 0;
      }
      get() {
        const { A, B: B2, C, D, E, F, G, H } = this;
        return [A, B2, C, D, E, F, G, H];
      }
      // prettier-ignore
      set(A, B2, C, D, E, F, G, H) {
        this.A = A | 0;
        this.B = B2 | 0;
        this.C = C | 0;
        this.D = D | 0;
        this.E = E | 0;
        this.F = F | 0;
        this.G = G | 0;
        this.H = H | 0;
      }
      process(view, offset) {
        for (let i2 = 0; i2 < 16; i2++, offset += 4)
          SHA256_W[i2] = view.getUint32(offset, false);
        for (let i2 = 16; i2 < 64; i2++) {
          const W15 = SHA256_W[i2 - 15];
          const W2 = SHA256_W[i2 - 2];
          const s0 = rotr(W15, 7) ^ rotr(W15, 18) ^ W15 >>> 3;
          const s1 = rotr(W2, 17) ^ rotr(W2, 19) ^ W2 >>> 10;
          SHA256_W[i2] = s1 + SHA256_W[i2 - 7] + s0 + SHA256_W[i2 - 16] | 0;
        }
        let { A, B: B2, C, D, E, F, G, H } = this;
        for (let i2 = 0; i2 < 64; i2++) {
          const sigma1 = rotr(E, 6) ^ rotr(E, 11) ^ rotr(E, 25);
          const T1 = H + sigma1 + Chi(E, F, G) + SHA256_K[i2] + SHA256_W[i2] | 0;
          const sigma0 = rotr(A, 2) ^ rotr(A, 13) ^ rotr(A, 22);
          const T2 = sigma0 + Maj(A, B2, C) | 0;
          H = G;
          G = F;
          F = E;
          E = D + T1 | 0;
          D = C;
          C = B2;
          B2 = A;
          A = T1 + T2 | 0;
        }
        A = A + this.A | 0;
        B2 = B2 + this.B | 0;
        C = C + this.C | 0;
        D = D + this.D | 0;
        E = E + this.E | 0;
        F = F + this.F | 0;
        G = G + this.G | 0;
        H = H + this.H | 0;
        this.set(A, B2, C, D, E, F, G, H);
      }
      roundClean() {
        clean(SHA256_W);
      }
      destroy() {
        this.set(0, 0, 0, 0, 0, 0, 0, 0);
        clean(this.buffer);
      }
    };
    K512 = /* @__PURE__ */ (() => split([
      "0x428a2f98d728ae22",
      "0x7137449123ef65cd",
      "0xb5c0fbcfec4d3b2f",
      "0xe9b5dba58189dbbc",
      "0x3956c25bf348b538",
      "0x59f111f1b605d019",
      "0x923f82a4af194f9b",
      "0xab1c5ed5da6d8118",
      "0xd807aa98a3030242",
      "0x12835b0145706fbe",
      "0x243185be4ee4b28c",
      "0x550c7dc3d5ffb4e2",
      "0x72be5d74f27b896f",
      "0x80deb1fe3b1696b1",
      "0x9bdc06a725c71235",
      "0xc19bf174cf692694",
      "0xe49b69c19ef14ad2",
      "0xefbe4786384f25e3",
      "0x0fc19dc68b8cd5b5",
      "0x240ca1cc77ac9c65",
      "0x2de92c6f592b0275",
      "0x4a7484aa6ea6e483",
      "0x5cb0a9dcbd41fbd4",
      "0x76f988da831153b5",
      "0x983e5152ee66dfab",
      "0xa831c66d2db43210",
      "0xb00327c898fb213f",
      "0xbf597fc7beef0ee4",
      "0xc6e00bf33da88fc2",
      "0xd5a79147930aa725",
      "0x06ca6351e003826f",
      "0x142929670a0e6e70",
      "0x27b70a8546d22ffc",
      "0x2e1b21385c26c926",
      "0x4d2c6dfc5ac42aed",
      "0x53380d139d95b3df",
      "0x650a73548baf63de",
      "0x766a0abb3c77b2a8",
      "0x81c2c92e47edaee6",
      "0x92722c851482353b",
      "0xa2bfe8a14cf10364",
      "0xa81a664bbc423001",
      "0xc24b8b70d0f89791",
      "0xc76c51a30654be30",
      "0xd192e819d6ef5218",
      "0xd69906245565a910",
      "0xf40e35855771202a",
      "0x106aa07032bbd1b8",
      "0x19a4c116b8d2d0c8",
      "0x1e376c085141ab53",
      "0x2748774cdf8eeb99",
      "0x34b0bcb5e19b48a8",
      "0x391c0cb3c5c95a63",
      "0x4ed8aa4ae3418acb",
      "0x5b9cca4f7763e373",
      "0x682e6ff3d6b2b8a3",
      "0x748f82ee5defb2fc",
      "0x78a5636f43172f60",
      "0x84c87814a1f0ab72",
      "0x8cc702081a6439ec",
      "0x90befffa23631e28",
      "0xa4506cebde82bde9",
      "0xbef9a3f7b2c67915",
      "0xc67178f2e372532b",
      "0xca273eceea26619c",
      "0xd186b8c721c0c207",
      "0xeada7dd6cde0eb1e",
      "0xf57d4f7fee6ed178",
      "0x06f067aa72176fba",
      "0x0a637dc5a2c898a6",
      "0x113f9804bef90dae",
      "0x1b710b35131c471b",
      "0x28db77f523047d84",
      "0x32caab7b40c72493",
      "0x3c9ebe0a15c9bebc",
      "0x431d67c49c100d4c",
      "0x4cc5d4becb3e42b6",
      "0x597f299cfc657e2a",
      "0x5fcb6fab3ad6faec",
      "0x6c44198c4a475817"
    ].map((n) => BigInt(n))))();
    SHA512_Kh = /* @__PURE__ */ (() => K512[0])();
    SHA512_Kl = /* @__PURE__ */ (() => K512[1])();
    SHA512_W_H = /* @__PURE__ */ new Uint32Array(80);
    SHA512_W_L = /* @__PURE__ */ new Uint32Array(80);
    SHA512 = class extends HashMD {
      constructor(outputLen = 64) {
        super(128, outputLen, 16, false);
        this.Ah = SHA512_IV[0] | 0;
        this.Al = SHA512_IV[1] | 0;
        this.Bh = SHA512_IV[2] | 0;
        this.Bl = SHA512_IV[3] | 0;
        this.Ch = SHA512_IV[4] | 0;
        this.Cl = SHA512_IV[5] | 0;
        this.Dh = SHA512_IV[6] | 0;
        this.Dl = SHA512_IV[7] | 0;
        this.Eh = SHA512_IV[8] | 0;
        this.El = SHA512_IV[9] | 0;
        this.Fh = SHA512_IV[10] | 0;
        this.Fl = SHA512_IV[11] | 0;
        this.Gh = SHA512_IV[12] | 0;
        this.Gl = SHA512_IV[13] | 0;
        this.Hh = SHA512_IV[14] | 0;
        this.Hl = SHA512_IV[15] | 0;
      }
      // prettier-ignore
      get() {
        const { Ah, Al, Bh, Bl, Ch, Cl, Dh, Dl, Eh, El, Fh, Fl, Gh, Gl, Hh, Hl } = this;
        return [Ah, Al, Bh, Bl, Ch, Cl, Dh, Dl, Eh, El, Fh, Fl, Gh, Gl, Hh, Hl];
      }
      // prettier-ignore
      set(Ah, Al, Bh, Bl, Ch, Cl, Dh, Dl, Eh, El, Fh, Fl, Gh, Gl, Hh, Hl) {
        this.Ah = Ah | 0;
        this.Al = Al | 0;
        this.Bh = Bh | 0;
        this.Bl = Bl | 0;
        this.Ch = Ch | 0;
        this.Cl = Cl | 0;
        this.Dh = Dh | 0;
        this.Dl = Dl | 0;
        this.Eh = Eh | 0;
        this.El = El | 0;
        this.Fh = Fh | 0;
        this.Fl = Fl | 0;
        this.Gh = Gh | 0;
        this.Gl = Gl | 0;
        this.Hh = Hh | 0;
        this.Hl = Hl | 0;
      }
      process(view, offset) {
        for (let i2 = 0; i2 < 16; i2++, offset += 4) {
          SHA512_W_H[i2] = view.getUint32(offset);
          SHA512_W_L[i2] = view.getUint32(offset += 4);
        }
        for (let i2 = 16; i2 < 80; i2++) {
          const W15h = SHA512_W_H[i2 - 15] | 0;
          const W15l = SHA512_W_L[i2 - 15] | 0;
          const s0h = rotrSH(W15h, W15l, 1) ^ rotrSH(W15h, W15l, 8) ^ shrSH(W15h, W15l, 7);
          const s0l = rotrSL(W15h, W15l, 1) ^ rotrSL(W15h, W15l, 8) ^ shrSL(W15h, W15l, 7);
          const W2h = SHA512_W_H[i2 - 2] | 0;
          const W2l = SHA512_W_L[i2 - 2] | 0;
          const s1h = rotrSH(W2h, W2l, 19) ^ rotrBH(W2h, W2l, 61) ^ shrSH(W2h, W2l, 6);
          const s1l = rotrSL(W2h, W2l, 19) ^ rotrBL(W2h, W2l, 61) ^ shrSL(W2h, W2l, 6);
          const SUMl = add4L(s0l, s1l, SHA512_W_L[i2 - 7], SHA512_W_L[i2 - 16]);
          const SUMh = add4H(SUMl, s0h, s1h, SHA512_W_H[i2 - 7], SHA512_W_H[i2 - 16]);
          SHA512_W_H[i2] = SUMh | 0;
          SHA512_W_L[i2] = SUMl | 0;
        }
        let { Ah, Al, Bh, Bl, Ch, Cl, Dh, Dl, Eh, El, Fh, Fl, Gh, Gl, Hh, Hl } = this;
        for (let i2 = 0; i2 < 80; i2++) {
          const sigma1h = rotrSH(Eh, El, 14) ^ rotrSH(Eh, El, 18) ^ rotrBH(Eh, El, 41);
          const sigma1l = rotrSL(Eh, El, 14) ^ rotrSL(Eh, El, 18) ^ rotrBL(Eh, El, 41);
          const CHIh = Eh & Fh ^ ~Eh & Gh;
          const CHIl = El & Fl ^ ~El & Gl;
          const T1ll = add5L(Hl, sigma1l, CHIl, SHA512_Kl[i2], SHA512_W_L[i2]);
          const T1h = add5H(T1ll, Hh, sigma1h, CHIh, SHA512_Kh[i2], SHA512_W_H[i2]);
          const T1l = T1ll | 0;
          const sigma0h = rotrSH(Ah, Al, 28) ^ rotrBH(Ah, Al, 34) ^ rotrBH(Ah, Al, 39);
          const sigma0l = rotrSL(Ah, Al, 28) ^ rotrBL(Ah, Al, 34) ^ rotrBL(Ah, Al, 39);
          const MAJh = Ah & Bh ^ Ah & Ch ^ Bh & Ch;
          const MAJl = Al & Bl ^ Al & Cl ^ Bl & Cl;
          Hh = Gh | 0;
          Hl = Gl | 0;
          Gh = Fh | 0;
          Gl = Fl | 0;
          Fh = Eh | 0;
          Fl = El | 0;
          ({ h: Eh, l: El } = add(Dh | 0, Dl | 0, T1h | 0, T1l | 0));
          Dh = Ch | 0;
          Dl = Cl | 0;
          Ch = Bh | 0;
          Cl = Bl | 0;
          Bh = Ah | 0;
          Bl = Al | 0;
          const All = add3L(T1l, sigma0l, MAJl);
          Ah = add3H(All, T1h, sigma0h, MAJh);
          Al = All | 0;
        }
        ({ h: Ah, l: Al } = add(this.Ah | 0, this.Al | 0, Ah | 0, Al | 0));
        ({ h: Bh, l: Bl } = add(this.Bh | 0, this.Bl | 0, Bh | 0, Bl | 0));
        ({ h: Ch, l: Cl } = add(this.Ch | 0, this.Cl | 0, Ch | 0, Cl | 0));
        ({ h: Dh, l: Dl } = add(this.Dh | 0, this.Dl | 0, Dh | 0, Dl | 0));
        ({ h: Eh, l: El } = add(this.Eh | 0, this.El | 0, Eh | 0, El | 0));
        ({ h: Fh, l: Fl } = add(this.Fh | 0, this.Fl | 0, Fh | 0, Fl | 0));
        ({ h: Gh, l: Gl } = add(this.Gh | 0, this.Gl | 0, Gh | 0, Gl | 0));
        ({ h: Hh, l: Hl } = add(this.Hh | 0, this.Hl | 0, Hh | 0, Hl | 0));
        this.set(Ah, Al, Bh, Bl, Ch, Cl, Dh, Dl, Eh, El, Fh, Fl, Gh, Gl, Hh, Hl);
      }
      roundClean() {
        clean(SHA512_W_H, SHA512_W_L);
      }
      destroy() {
        clean(this.buffer);
        this.set(0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0);
      }
    };
    sha256 = /* @__PURE__ */ createHasher(() => new SHA256());
    sha512 = /* @__PURE__ */ createHasher(() => new SHA512());
  }
});

// node_modules/@noble/ciphers/esm/utils.js
function isBytes2(a) {
  return a instanceof Uint8Array || ArrayBuffer.isView(a) && a.constructor.name === "Uint8Array";
}
function abytes2(b, ...lengths) {
  if (!isBytes2(b))
    throw new Error("Uint8Array expected");
  if (lengths.length > 0 && !lengths.includes(b.length))
    throw new Error("Uint8Array expected of length " + lengths + ", got length=" + b.length);
}
function u32(arr) {
  return new Uint32Array(arr.buffer, arr.byteOffset, Math.floor(arr.byteLength / 4));
}
function clean2(...arrays) {
  for (let i2 = 0; i2 < arrays.length; i2++) {
    arrays[i2].fill(0);
  }
}
function overlapBytes(a, b) {
  return a.buffer === b.buffer && // best we can do, may fail with an obscure Proxy
  a.byteOffset < b.byteOffset + b.byteLength && // a starts before b end
  b.byteOffset < a.byteOffset + a.byteLength;
}
function complexOverlapBytes(input, output) {
  if (overlapBytes(input, output) && input.byteOffset < output.byteOffset)
    throw new Error("complex overlap of input and output is not supported");
}
function getOutput(expectedLength, out, onlyAligned = true) {
  if (out === void 0)
    return new Uint8Array(expectedLength);
  if (out.length !== expectedLength)
    throw new Error("invalid output length, expected " + expectedLength + ", got: " + out.length);
  if (onlyAligned && !isAligned32(out))
    throw new Error("invalid output, must be aligned");
  return out;
}
function isAligned32(bytes) {
  return bytes.byteOffset % 4 === 0;
}
function copyBytes(bytes) {
  return Uint8Array.from(bytes);
}
var isLE, wrapCipher;
var init_utils2 = __esm({
  "node_modules/@noble/ciphers/esm/utils.js"() {
    isLE = /* @__PURE__ */ (() => new Uint8Array(new Uint32Array([287454020]).buffer)[0] === 68)();
    wrapCipher = /* @__NO_SIDE_EFFECTS__ */ (params, constructor) => {
      function wrappedCipher(key, ...args) {
        abytes2(key);
        if (!isLE)
          throw new Error("Non little-endian hardware is not yet supported");
        if (params.nonceLength !== void 0) {
          const nonce = args[0];
          if (!nonce)
            throw new Error("nonce / iv required");
          if (params.varSizeNonce)
            abytes2(nonce);
          else
            abytes2(nonce, params.nonceLength);
        }
        const tagl = params.tagLength;
        if (tagl && args[1] !== void 0) {
          abytes2(args[1]);
        }
        const cipher = constructor(key, ...args);
        const checkOutput = (fnLength, output) => {
          if (output !== void 0) {
            if (fnLength !== 2)
              throw new Error("cipher output not supported");
            abytes2(output);
          }
        };
        let called = false;
        const wrCipher = {
          encrypt(data, output) {
            if (called)
              throw new Error("cannot encrypt() twice with same key + nonce");
            called = true;
            abytes2(data);
            checkOutput(cipher.encrypt.length, output);
            return cipher.encrypt(data, output);
          },
          decrypt(data, output) {
            abytes2(data);
            if (tagl && data.length < tagl)
              throw new Error("invalid ciphertext length: smaller than tagLength=" + tagl);
            checkOutput(cipher.decrypt.length, output);
            return cipher.decrypt(data, output);
          }
        };
        return wrCipher;
      }
      Object.assign(wrappedCipher, params);
      return wrappedCipher;
    };
  }
});

// node_modules/@noble/ciphers/esm/aes.js
function mul2(n) {
  return n << 1 ^ POLY & -(n >> 7);
}
function mul(a, b) {
  let res = 0;
  for (; b > 0; b >>= 1) {
    res ^= a & -(b & 1);
    a = mul2(a);
  }
  return res;
}
function genTtable(sbox2, fn) {
  if (sbox2.length !== 256)
    throw new Error("Wrong sbox length");
  const T0 = new Uint32Array(256).map((_, j) => fn(sbox2[j]));
  const T1 = T0.map(rotl32_8);
  const T2 = T1.map(rotl32_8);
  const T3 = T2.map(rotl32_8);
  const T01 = new Uint32Array(256 * 256);
  const T23 = new Uint32Array(256 * 256);
  const sbox22 = new Uint16Array(256 * 256);
  for (let i2 = 0; i2 < 256; i2++) {
    for (let j = 0; j < 256; j++) {
      const idx = i2 * 256 + j;
      T01[idx] = T0[i2] ^ T1[j];
      T23[idx] = T2[i2] ^ T3[j];
      sbox22[idx] = sbox2[i2] << 8 | sbox2[j];
    }
  }
  return { sbox: sbox2, sbox2: sbox22, T0, T1, T2, T3, T01, T23 };
}
function expandKeyLE(key) {
  abytes2(key);
  const len = key.length;
  if (![16, 24, 32].includes(len))
    throw new Error("aes: invalid key size, should be 16, 24 or 32, got " + len);
  const { sbox2 } = tableEncoding;
  const toClean = [];
  if (!isAligned32(key))
    toClean.push(key = copyBytes(key));
  const k32 = u32(key);
  const Nk = k32.length;
  const subByte = (n) => applySbox(sbox2, n, n, n, n);
  const xk = new Uint32Array(len + 28);
  xk.set(k32);
  for (let i2 = Nk; i2 < xk.length; i2++) {
    let t = xk[i2 - 1];
    if (i2 % Nk === 0)
      t = subByte(rotr32_8(t)) ^ xPowers[i2 / Nk - 1];
    else if (Nk > 6 && i2 % Nk === 4)
      t = subByte(t);
    xk[i2] = xk[i2 - Nk] ^ t;
  }
  clean2(...toClean);
  return xk;
}
function expandKeyDecLE(key) {
  const encKey = expandKeyLE(key);
  const xk = encKey.slice();
  const Nk = encKey.length;
  const { sbox2 } = tableEncoding;
  const { T0, T1, T2, T3 } = tableDecoding;
  for (let i2 = 0; i2 < Nk; i2 += 4) {
    for (let j = 0; j < 4; j++)
      xk[i2 + j] = encKey[Nk - i2 - 4 + j];
  }
  clean2(encKey);
  for (let i2 = 4; i2 < Nk - 4; i2++) {
    const x2 = xk[i2];
    const w = applySbox(sbox2, x2, x2, x2, x2);
    xk[i2] = T0[w & 255] ^ T1[w >>> 8 & 255] ^ T2[w >>> 16 & 255] ^ T3[w >>> 24];
  }
  return xk;
}
function apply0123(T01, T23, s0, s1, s2, s3) {
  return T01[s0 << 8 & 65280 | s1 >>> 8 & 255] ^ T23[s2 >>> 8 & 65280 | s3 >>> 24 & 255];
}
function applySbox(sbox2, s0, s1, s2, s3) {
  return sbox2[s0 & 255 | s1 & 65280] | sbox2[s2 >>> 16 & 255 | s3 >>> 16 & 65280] << 16;
}
function encrypt(xk, s0, s1, s2, s3) {
  const { sbox2, T01, T23 } = tableEncoding;
  let k = 0;
  s0 ^= xk[k++], s1 ^= xk[k++], s2 ^= xk[k++], s3 ^= xk[k++];
  const rounds = xk.length / 4 - 2;
  for (let i2 = 0; i2 < rounds; i2++) {
    const t02 = xk[k++] ^ apply0123(T01, T23, s0, s1, s2, s3);
    const t12 = xk[k++] ^ apply0123(T01, T23, s1, s2, s3, s0);
    const t22 = xk[k++] ^ apply0123(T01, T23, s2, s3, s0, s1);
    const t32 = xk[k++] ^ apply0123(T01, T23, s3, s0, s1, s2);
    s0 = t02, s1 = t12, s2 = t22, s3 = t32;
  }
  const t0 = xk[k++] ^ applySbox(sbox2, s0, s1, s2, s3);
  const t1 = xk[k++] ^ applySbox(sbox2, s1, s2, s3, s0);
  const t2 = xk[k++] ^ applySbox(sbox2, s2, s3, s0, s1);
  const t3 = xk[k++] ^ applySbox(sbox2, s3, s0, s1, s2);
  return { s0: t0, s1: t1, s2: t2, s3: t3 };
}
function decrypt(xk, s0, s1, s2, s3) {
  const { sbox2, T01, T23 } = tableDecoding;
  let k = 0;
  s0 ^= xk[k++], s1 ^= xk[k++], s2 ^= xk[k++], s3 ^= xk[k++];
  const rounds = xk.length / 4 - 2;
  for (let i2 = 0; i2 < rounds; i2++) {
    const t02 = xk[k++] ^ apply0123(T01, T23, s0, s3, s2, s1);
    const t12 = xk[k++] ^ apply0123(T01, T23, s1, s0, s3, s2);
    const t22 = xk[k++] ^ apply0123(T01, T23, s2, s1, s0, s3);
    const t32 = xk[k++] ^ apply0123(T01, T23, s3, s2, s1, s0);
    s0 = t02, s1 = t12, s2 = t22, s3 = t32;
  }
  const t0 = xk[k++] ^ applySbox(sbox2, s0, s3, s2, s1);
  const t1 = xk[k++] ^ applySbox(sbox2, s1, s0, s3, s2);
  const t2 = xk[k++] ^ applySbox(sbox2, s2, s1, s0, s3);
  const t3 = xk[k++] ^ applySbox(sbox2, s3, s2, s1, s0);
  return { s0: t0, s1: t1, s2: t2, s3: t3 };
}
function validateBlockDecrypt(data) {
  abytes2(data);
  if (data.length % BLOCK_SIZE !== 0) {
    throw new Error("aes-(cbc/ecb).decrypt ciphertext should consist of blocks with size " + BLOCK_SIZE);
  }
}
function validateBlockEncrypt(plaintext, pcks5, dst) {
  abytes2(plaintext);
  let outLen = plaintext.length;
  const remaining = outLen % BLOCK_SIZE;
  if (!pcks5 && remaining !== 0)
    throw new Error("aec/(cbc-ecb): unpadded plaintext with disabled padding");
  if (!isAligned32(plaintext))
    plaintext = copyBytes(plaintext);
  const b = u32(plaintext);
  if (pcks5) {
    let left = BLOCK_SIZE - remaining;
    if (!left)
      left = BLOCK_SIZE;
    outLen = outLen + left;
  }
  dst = getOutput(outLen, dst);
  complexOverlapBytes(plaintext, dst);
  const o = u32(dst);
  return { b, o, out: dst };
}
function validatePCKS(data, pcks5) {
  if (!pcks5)
    return data;
  const len = data.length;
  if (!len)
    throw new Error("aes/pcks5: empty ciphertext not allowed");
  const lastByte = data[len - 1];
  if (lastByte <= 0 || lastByte > 16)
    throw new Error("aes/pcks5: wrong padding");
  const out = data.subarray(0, -lastByte);
  for (let i2 = 0; i2 < lastByte; i2++)
    if (data[len - i2 - 1] !== lastByte)
      throw new Error("aes/pcks5: wrong padding");
  return out;
}
function padPCKS(left) {
  const tmp = new Uint8Array(16);
  const tmp32 = u32(tmp);
  tmp.set(left);
  const paddingByte = BLOCK_SIZE - left.length;
  for (let i2 = BLOCK_SIZE - paddingByte; i2 < BLOCK_SIZE; i2++)
    tmp[i2] = paddingByte;
  return tmp32;
}
var BLOCK_SIZE, POLY, sbox, invSbox, rotr32_8, rotl32_8, tableEncoding, tableDecoding, xPowers, ecb, cbc;
var init_aes = __esm({
  "node_modules/@noble/ciphers/esm/aes.js"() {
    init_utils2();
    BLOCK_SIZE = 16;
    POLY = 283;
    sbox = /* @__PURE__ */ (() => {
      const t = new Uint8Array(256);
      for (let i2 = 0, x2 = 1; i2 < 256; i2++, x2 ^= mul2(x2))
        t[i2] = x2;
      const box = new Uint8Array(256);
      box[0] = 99;
      for (let i2 = 0; i2 < 255; i2++) {
        let x2 = t[255 - i2];
        x2 |= x2 << 8;
        box[t[i2]] = (x2 ^ x2 >> 4 ^ x2 >> 5 ^ x2 >> 6 ^ x2 >> 7 ^ 99) & 255;
      }
      clean2(t);
      return box;
    })();
    invSbox = /* @__PURE__ */ sbox.map((_, j) => sbox.indexOf(j));
    rotr32_8 = (n) => n << 24 | n >>> 8;
    rotl32_8 = (n) => n << 8 | n >>> 24;
    tableEncoding = /* @__PURE__ */ genTtable(sbox, (s) => mul(s, 3) << 24 | s << 16 | s << 8 | mul(s, 2));
    tableDecoding = /* @__PURE__ */ genTtable(invSbox, (s) => mul(s, 11) << 24 | mul(s, 13) << 16 | mul(s, 9) << 8 | mul(s, 14));
    xPowers = /* @__PURE__ */ (() => {
      const p = new Uint8Array(16);
      for (let i2 = 0, x2 = 1; i2 < 16; i2++, x2 = mul2(x2))
        p[i2] = x2;
      return p;
    })();
    ecb = /* @__PURE__ */ wrapCipher({ blockSize: 16 }, function aesecb(key, opts = {}) {
      const pcks5 = !opts.disablePadding;
      return {
        encrypt(plaintext, dst) {
          const { b, o, out: _out } = validateBlockEncrypt(plaintext, pcks5, dst);
          const xk = expandKeyLE(key);
          let i2 = 0;
          for (; i2 + 4 <= b.length; ) {
            const { s0, s1, s2, s3 } = encrypt(xk, b[i2 + 0], b[i2 + 1], b[i2 + 2], b[i2 + 3]);
            o[i2++] = s0, o[i2++] = s1, o[i2++] = s2, o[i2++] = s3;
          }
          if (pcks5) {
            const tmp32 = padPCKS(plaintext.subarray(i2 * 4));
            const { s0, s1, s2, s3 } = encrypt(xk, tmp32[0], tmp32[1], tmp32[2], tmp32[3]);
            o[i2++] = s0, o[i2++] = s1, o[i2++] = s2, o[i2++] = s3;
          }
          clean2(xk);
          return _out;
        },
        decrypt(ciphertext, dst) {
          validateBlockDecrypt(ciphertext);
          const xk = expandKeyDecLE(key);
          dst = getOutput(ciphertext.length, dst);
          const toClean = [xk];
          if (!isAligned32(ciphertext))
            toClean.push(ciphertext = copyBytes(ciphertext));
          complexOverlapBytes(ciphertext, dst);
          const b = u32(ciphertext);
          const o = u32(dst);
          for (let i2 = 0; i2 + 4 <= b.length; ) {
            const { s0, s1, s2, s3 } = decrypt(xk, b[i2 + 0], b[i2 + 1], b[i2 + 2], b[i2 + 3]);
            o[i2++] = s0, o[i2++] = s1, o[i2++] = s2, o[i2++] = s3;
          }
          clean2(...toClean);
          return validatePCKS(dst, pcks5);
        }
      };
    });
    cbc = /* @__PURE__ */ wrapCipher({ blockSize: 16, nonceLength: 16 }, function aescbc(key, iv, opts = {}) {
      const pcks5 = !opts.disablePadding;
      return {
        encrypt(plaintext, dst) {
          const xk = expandKeyLE(key);
          const { b, o, out: _out } = validateBlockEncrypt(plaintext, pcks5, dst);
          let _iv = iv;
          const toClean = [xk];
          if (!isAligned32(_iv))
            toClean.push(_iv = copyBytes(_iv));
          const n32 = u32(_iv);
          let s0 = n32[0], s1 = n32[1], s2 = n32[2], s3 = n32[3];
          let i2 = 0;
          for (; i2 + 4 <= b.length; ) {
            s0 ^= b[i2 + 0], s1 ^= b[i2 + 1], s2 ^= b[i2 + 2], s3 ^= b[i2 + 3];
            ({ s0, s1, s2, s3 } = encrypt(xk, s0, s1, s2, s3));
            o[i2++] = s0, o[i2++] = s1, o[i2++] = s2, o[i2++] = s3;
          }
          if (pcks5) {
            const tmp32 = padPCKS(plaintext.subarray(i2 * 4));
            s0 ^= tmp32[0], s1 ^= tmp32[1], s2 ^= tmp32[2], s3 ^= tmp32[3];
            ({ s0, s1, s2, s3 } = encrypt(xk, s0, s1, s2, s3));
            o[i2++] = s0, o[i2++] = s1, o[i2++] = s2, o[i2++] = s3;
          }
          clean2(...toClean);
          return _out;
        },
        decrypt(ciphertext, dst) {
          validateBlockDecrypt(ciphertext);
          const xk = expandKeyDecLE(key);
          let _iv = iv;
          const toClean = [xk];
          if (!isAligned32(_iv))
            toClean.push(_iv = copyBytes(_iv));
          const n32 = u32(_iv);
          dst = getOutput(ciphertext.length, dst);
          if (!isAligned32(ciphertext))
            toClean.push(ciphertext = copyBytes(ciphertext));
          complexOverlapBytes(ciphertext, dst);
          const b = u32(ciphertext);
          const o = u32(dst);
          let s0 = n32[0], s1 = n32[1], s2 = n32[2], s3 = n32[3];
          for (let i2 = 0; i2 + 4 <= b.length; ) {
            const ps0 = s0, ps1 = s1, ps2 = s2, ps3 = s3;
            s0 = b[i2 + 0], s1 = b[i2 + 1], s2 = b[i2 + 2], s3 = b[i2 + 3];
            const { s0: o0, s1: o1, s2: o2, s3: o3 } = decrypt(xk, s0, s1, s2, s3);
            o[i2++] = o0 ^ ps0, o[i2++] = o1 ^ ps1, o[i2++] = o2 ^ ps2, o[i2++] = o3 ^ ps3;
          }
          clean2(...toClean);
          return validatePCKS(dst, pcks5);
        }
      };
    });
  }
});

// node_modules/@noble/hashes/esm/hmac.js
var HMAC, hmac;
var init_hmac = __esm({
  "node_modules/@noble/hashes/esm/hmac.js"() {
    init_utils();
    HMAC = class extends Hash {
      constructor(hash, _key) {
        super();
        this.finished = false;
        this.destroyed = false;
        ahash(hash);
        const key = toBytes(_key);
        this.iHash = hash.create();
        if (typeof this.iHash.update !== "function")
          throw new Error("Expected instance of class which extends utils.Hash");
        this.blockLen = this.iHash.blockLen;
        this.outputLen = this.iHash.outputLen;
        const blockLen = this.blockLen;
        const pad = new Uint8Array(blockLen);
        pad.set(key.length > blockLen ? hash.create().update(key).digest() : key);
        for (let i2 = 0; i2 < pad.length; i2++)
          pad[i2] ^= 54;
        this.iHash.update(pad);
        this.oHash = hash.create();
        for (let i2 = 0; i2 < pad.length; i2++)
          pad[i2] ^= 54 ^ 92;
        this.oHash.update(pad);
        clean(pad);
      }
      update(buf) {
        aexists(this);
        this.iHash.update(buf);
        return this;
      }
      digestInto(out) {
        aexists(this);
        abytes(out, this.outputLen);
        this.finished = true;
        this.iHash.digestInto(out);
        this.oHash.update(out);
        this.oHash.digestInto(out);
        this.destroy();
      }
      digest() {
        const out = new Uint8Array(this.oHash.outputLen);
        this.digestInto(out);
        return out;
      }
      _cloneInto(to) {
        to || (to = Object.create(Object.getPrototypeOf(this), {}));
        const { oHash, iHash, finished, destroyed, blockLen, outputLen } = this;
        to = to;
        to.finished = finished;
        to.destroyed = destroyed;
        to.blockLen = blockLen;
        to.outputLen = outputLen;
        to.oHash = oHash._cloneInto(to.oHash);
        to.iHash = iHash._cloneInto(to.iHash);
        return to;
      }
      clone() {
        return this._cloneInto();
      }
      destroy() {
        this.destroyed = true;
        this.oHash.destroy();
        this.iHash.destroy();
      }
    };
    hmac = (hash, key, message) => new HMAC(hash, key).update(message).digest();
    hmac.create = (hash, key) => new HMAC(hash, key);
  }
});

// src/shims/crypto.js
var crypto_exports = {};
__export(crypto_exports, {
  createCipheriv: () => createCipheriv,
  createDecipheriv: () => createDecipheriv,
  createHash: () => createHash,
  createHmac: () => createHmac,
  default: () => crypto_default,
  randomBytes: () => randomBytes,
  randomUUID: () => randomUUID
});
function toU8(data) {
  if (data == null) return new Uint8Array(0);
  if (Buffer2.isBuffer(data)) return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  if (data instanceof Uint8Array) return data;
  if (typeof data === "string") return new TextEncoder().encode(data);
  if (data instanceof ArrayBuffer) return new Uint8Array(data);
  return new TextEncoder().encode(String(data));
}
function concatU8(chunks) {
  if (chunks.length === 1) return chunks[0];
  let len = 0;
  for (const c of chunks) len += c.length;
  const out = new Uint8Array(len);
  let off = 0;
  for (const c of chunks) {
    out.set(c, off);
    off += c.length;
  }
  return out;
}
function createHash(alg) {
  const fn = HASHES[String(alg).toLowerCase()];
  if (!fn) throw new Error("unsupported hash: " + alg);
  return new Hash2(fn);
}
function createHmac(alg, key) {
  const fn = HASHES[String(alg).toLowerCase()];
  if (!fn) throw new Error("unsupported hmac: " + alg);
  return {
    _chunks: [],
    update(data) {
      this._chunks.push(toU8(data));
      return this;
    },
    digest(enc) {
      const out = Buffer2.from(hmac(fn, toU8(key), concatU8(this._chunks)));
      return enc ? out.toString(enc) : out;
    }
  };
}
function aesOp(alg, decrypt2) {
  const name = String(alg).toLowerCase();
  if (name === "aes-128-ecb" || name === "aes-192-ecb" || name === "aes-256-ecb") return "ecb";
  if (name === "aes-128-cbc" || name === "aes-192-cbc" || name === "aes-256-cbc") return "cbc";
  return null;
}
function makeCipher(alg, key, iv, decrypt2) {
  const op = aesOp(alg, decrypt2);
  if (!op) throw new Error("unsupported cipher: " + alg);
  const k = toU8(key);
  let autoPadding = true;
  const run = (data) => {
    const opts = { disablePadding: !autoPadding };
    const cipher = op === "ecb" ? ecb(k, opts) : cbc(k, toU8(iv), opts);
    return Buffer2.from(decrypt2 ? cipher.decrypt(data) : cipher.encrypt(data));
  };
  return {
    _chunks: [],
    setAutoPadding(v) {
      autoPadding = !!v;
      return this;
    },
    update(data) {
      this._chunks.push(toU8(data));
      return Buffer2.alloc(0);
    },
    final() {
      return run(concatU8(this._chunks));
    }
  };
}
function createCipheriv(alg, key, iv) {
  return makeCipher(alg, key, iv, false);
}
function createDecipheriv(alg, key, iv) {
  return makeCipher(alg, key, iv, true);
}
function toBase64Url(bytes) {
  let bin = "";
  for (let i2 = 0; i2 < bytes.length; i2++) bin += String.fromCharCode(bytes[i2]);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function randomUUID() {
  const b = new Uint8Array(16);
  if (globalThis.crypto && globalThis.crypto.getRandomValues) globalThis.crypto.getRandomValues(b);
  else for (let i2 = 0; i2 < 16; i2++) b[i2] = Math.floor(Math.random() * 256);
  b[6] = b[6] & 15 | 64;
  b[8] = b[8] & 63 | 128;
  const hex = Array.from(b, (x2) => x2.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
function randomBytes(n) {
  const b = new Uint8Array(n);
  if (globalThis.crypto && globalThis.crypto.getRandomValues) globalThis.crypto.getRandomValues(b);
  else for (let i2 = 0; i2 < n; i2++) b[i2] = Math.floor(Math.random() * 256);
  const buf = Buffer2.from(b);
  const orig = buf.toString.bind(buf);
  buf.toString = (enc, ...rest) => enc === "base64url" ? toBase64Url(b) : orig(enc, ...rest);
  return buf;
}
var Buffer2, HASHES, Hash2, crypto_default;
var init_crypto = __esm({
  "src/shims/crypto.js"() {
    init_legacy();
    init_sha2();
    init_aes();
    init_hmac();
    Buffer2 = globalThis.Buffer;
    HASHES = { md5, sha512, sha256 };
    Hash2 = class {
      constructor(fn) {
        this.fn = fn;
        this.chunks = [];
      }
      update(data) {
        this.chunks.push(toU8(data));
        return this;
      }
      digest(enc) {
        const out = Buffer2.from(this.fn(concatU8(this.chunks)));
        return enc ? out.toString(enc) : out;
      }
    };
    crypto_default = {
      createHash,
      createHmac,
      createCipheriv,
      createDecipheriv,
      randomBytes,
      randomUUID
    };
  }
});

// node_modules/fflate/esm/browser.js
function gzipSync(data, opts) {
  if (!opts)
    opts = {};
  var c = crc(), l = data.length;
  c.p(data);
  var d = dopt(data, opts, gzhl(opts), 8), s = d.length;
  return gzh(d, opts), wbytes(d, s - 8, c.d()), wbytes(d, s - 4, l), d;
}
function gunzipSync(data, opts) {
  var st = gzs(data), sc = data.length - st - 8, su = gzl(data);
  if (sc < 0 || su > sc * 1032)
    err(6, "invalid gzip data");
  return inflt(data.subarray(st, -8), { i: 2 }, opts && opts.out || new u82(su), opts && opts.dictionary);
}
var u82, u16, i32, fleb, fdeb, clim, freb, _a, fl, revfl, _b, fd, revfd, rev, x, i, hMap, flt, i, i, i, i, fdt, i, flm, flrm, fdm, fdrm, max, bits, bits16, shft, slc, ec, err, inflt, wbits, wbits16, hTree, ln, lc, clen, wfblk, wblk, deo, et, dflt, crct, crc, dopt, wbytes, gzh, gzs, gzl, gzhl, td, tds;
var init_browser = __esm({
  "node_modules/fflate/esm/browser.js"() {
    u82 = Uint8Array;
    u16 = Uint16Array;
    i32 = Int32Array;
    fleb = new u82([
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      1,
      1,
      1,
      1,
      2,
      2,
      2,
      2,
      3,
      3,
      3,
      3,
      4,
      4,
      4,
      4,
      5,
      5,
      5,
      5,
      0,
      /* unused */
      0,
      0,
      /* impossible */
      0
    ]);
    fdeb = new u82([
      0,
      0,
      0,
      0,
      1,
      1,
      2,
      2,
      3,
      3,
      4,
      4,
      5,
      5,
      6,
      6,
      7,
      7,
      8,
      8,
      9,
      9,
      10,
      10,
      11,
      11,
      12,
      12,
      13,
      13,
      /* unused */
      0,
      0
    ]);
    clim = new u82([16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15]);
    freb = function(eb, start) {
      var b = new u16(31);
      for (var i2 = 0; i2 < 31; ++i2) {
        b[i2] = start += 1 << eb[i2 - 1];
      }
      var r = new i32(b[30]);
      for (var i2 = 1; i2 < 30; ++i2) {
        for (var j = b[i2]; j < b[i2 + 1]; ++j) {
          r[j] = j - b[i2] << 5 | i2;
        }
      }
      return { b, r };
    };
    _a = freb(fleb, 2);
    fl = _a.b;
    revfl = _a.r;
    fl[28] = 258, revfl[258] = 28;
    _b = freb(fdeb, 0);
    fd = _b.b;
    revfd = _b.r;
    rev = new u16(32768);
    for (i = 0; i < 32768; ++i) {
      x = (i & 43690) >> 1 | (i & 21845) << 1;
      x = (x & 52428) >> 2 | (x & 13107) << 2;
      x = (x & 61680) >> 4 | (x & 3855) << 4;
      rev[i] = ((x & 65280) >> 8 | (x & 255) << 8) >> 1;
    }
    hMap = (function(cd, mb, r) {
      var s = cd.length;
      var i2 = 0;
      var l = new u16(mb);
      for (; i2 < s; ++i2) {
        if (cd[i2])
          ++l[cd[i2] - 1];
      }
      var le = new u16(mb);
      for (i2 = 1; i2 < mb; ++i2) {
        le[i2] = le[i2 - 1] + l[i2 - 1] << 1;
      }
      var co;
      if (r) {
        co = new u16(1 << mb);
        var rvb = 15 - mb;
        for (i2 = 0; i2 < s; ++i2) {
          if (cd[i2]) {
            var sv = i2 << 4 | cd[i2];
            var r_1 = mb - cd[i2];
            var v = le[cd[i2] - 1]++ << r_1;
            for (var m = v | (1 << r_1) - 1; v <= m; ++v) {
              co[rev[v] >> rvb] = sv;
            }
          }
        }
      } else {
        co = new u16(s);
        for (i2 = 0; i2 < s; ++i2) {
          if (cd[i2]) {
            co[i2] = rev[le[cd[i2] - 1]++] >> 15 - cd[i2];
          }
        }
      }
      return co;
    });
    flt = new u82(288);
    for (i = 0; i < 144; ++i)
      flt[i] = 8;
    for (i = 144; i < 256; ++i)
      flt[i] = 9;
    for (i = 256; i < 280; ++i)
      flt[i] = 7;
    for (i = 280; i < 288; ++i)
      flt[i] = 8;
    fdt = new u82(32);
    for (i = 0; i < 32; ++i)
      fdt[i] = 5;
    flm = /* @__PURE__ */ hMap(flt, 9, 0);
    flrm = /* @__PURE__ */ hMap(flt, 9, 1);
    fdm = /* @__PURE__ */ hMap(fdt, 5, 0);
    fdrm = /* @__PURE__ */ hMap(fdt, 5, 1);
    max = function(a) {
      var m = a[0];
      for (var i2 = 1; i2 < a.length; ++i2) {
        if (a[i2] > m)
          m = a[i2];
      }
      return m;
    };
    bits = function(d, p, m) {
      var o = p / 8 | 0;
      return (d[o] | d[o + 1] << 8) >> (p & 7) & m;
    };
    bits16 = function(d, p) {
      var o = p / 8 | 0;
      return (d[o] | d[o + 1] << 8 | d[o + 2] << 16) >> (p & 7);
    };
    shft = function(p) {
      return (p + 7) / 8 | 0;
    };
    slc = function(v, s, e) {
      if (s == null || s < 0)
        s = 0;
      if (e == null || e > v.length)
        e = v.length;
      return new u82(v.subarray(s, e));
    };
    ec = [
      "unexpected EOF",
      "invalid block type",
      "invalid length/literal",
      "invalid distance",
      "stream finished",
      "no stream handler",
      ,
      // determined by compression function
      "no callback",
      "invalid UTF-8 data",
      "invalid extra field",
      "date not in range 1980-2099",
      "filename too long",
      "stream finishing",
      "invalid zip data",
      // determined by unknown compression method
      "comment too long"
    ];
    err = function(ind, msg, nt) {
      var e = new Error(msg || ec[ind]);
      e.code = ind;
      if (Error.captureStackTrace)
        Error.captureStackTrace(e, err);
      if (!nt)
        throw e;
      return e;
    };
    inflt = function(dat, st, buf, dict) {
      var sl = dat.length, dl = dict ? dict.length : 0, tbts = sl * 8;
      var noBuf = !buf, fst = st.i;
      var resize = noBuf || fst != 2;
      var final = st.f || 0, pos = st.p || 0, bt = st.b || 0, lm = st.l, dm = st.d, lbt = st.m, dbt = st.n;
      if (!sl || final && !lm)
        return noBuf ? new u82(0) : buf.subarray(0, st.b || 0);
      if (noBuf)
        buf = new u82(sl * 3);
      var cbuf = function(l2) {
        var bl = buf.length;
        if (l2 > bl) {
          var nbuf = new u82(Math.max(bl * 2, l2));
          nbuf.set(buf);
          buf = nbuf;
        }
      };
      do {
        if (!lm) {
          final = bits(dat, pos, 1);
          var type = bits(dat, pos + 1, 3);
          pos += 3;
          if (!type) {
            var s = shft(pos) + 4, l = dat[s - 4] | dat[s - 3] << 8, t = s + l;
            if (t > sl) {
              if (fst)
                err(0);
              break;
            }
            if (resize)
              cbuf(bt + l);
            buf.set(dat.subarray(s, Math.min(t, s + buf.length - bt)), bt);
            st.b = bt += l, st.p = pos = t * 8, st.f = final;
            continue;
          } else if (type == 1)
            lm = flrm, dm = fdrm, lbt = 9, dbt = 5;
          else if (type == 2) {
            var hLit = bits(dat, pos, 31) + 257, hcLen = bits(dat, pos + 10, 15) + 4;
            var tl = hLit + bits(dat, pos + 5, 31) + 1;
            pos += 14;
            var ldt = new u82(tl);
            var clt = new u82(19);
            for (var i2 = 0; i2 < hcLen; ++i2) {
              clt[clim[i2]] = bits(dat, pos + i2 * 3, 7);
            }
            pos += hcLen * 3;
            var clb = max(clt), clbmsk = (1 << clb) - 1;
            var clm = hMap(clt, clb, 1);
            for (var i2 = 0; i2 < tl; ) {
              var r = clm[bits(dat, pos, clbmsk)];
              pos += r & 15;
              var s = r >> 4;
              if (s < 16) {
                ldt[i2++] = s;
              } else {
                var c = 0, n = 0;
                if (s == 16)
                  n = 3 + bits(dat, pos, 3), pos += 2, c = ldt[i2 - 1];
                else if (s == 17)
                  n = 3 + bits(dat, pos, 7), pos += 3;
                else if (s == 18)
                  n = 11 + bits(dat, pos, 127), pos += 7;
                while (n--)
                  ldt[i2++] = c;
              }
            }
            var lt = ldt.subarray(0, hLit), dt = ldt.subarray(hLit);
            lbt = max(lt);
            dbt = max(dt);
            lm = hMap(lt, lbt, 1);
            dm = hMap(dt, dbt, 1);
          } else
            err(1);
          if (pos > tbts) {
            if (fst)
              err(0);
            break;
          }
        }
        if (resize)
          cbuf(bt + 131072);
        var lms = (1 << lbt) - 1, dms = (1 << dbt) - 1;
        var lpos = pos;
        for (; ; lpos = pos) {
          var c = lm[bits16(dat, pos) & lms], sym = c >> 4;
          pos += c & 15;
          if (pos > tbts) {
            if (fst)
              err(0);
            break;
          }
          if (!c)
            err(2);
          if (sym < 256)
            buf[bt++] = sym;
          else if (sym == 256) {
            lpos = pos, lm = null;
            break;
          } else {
            var add2 = sym - 254;
            if (sym > 264) {
              var i2 = sym - 257, b = fleb[i2];
              add2 = bits(dat, pos, (1 << b) - 1) + fl[i2];
              pos += b;
            }
            var d = dm[bits16(dat, pos) & dms], dsym = d >> 4;
            if (!d)
              err(3);
            pos += d & 15;
            var dt = fd[dsym];
            if (dsym > 3) {
              var b = fdeb[dsym];
              dt += bits16(dat, pos) & (1 << b) - 1, pos += b;
            }
            if (pos > tbts) {
              if (fst)
                err(0);
              break;
            }
            if (resize)
              cbuf(bt + 131072);
            var end = bt + add2;
            if (bt < dt) {
              var shift = dl - dt, dend = Math.min(dt, end);
              if (shift + bt < 0)
                err(3);
              for (; bt < dend; ++bt)
                buf[bt] = dict[shift + bt];
            }
            for (; bt < end; ++bt)
              buf[bt] = buf[bt - dt];
          }
        }
        st.l = lm, st.p = lpos, st.b = bt, st.f = final;
        if (lm)
          final = 1, st.m = lbt, st.d = dm, st.n = dbt;
      } while (!final && (resize || bt < buf.length));
      return bt != buf.length && noBuf ? slc(buf, 0, bt) : buf.subarray(0, bt);
    };
    wbits = function(d, p, v) {
      v <<= p & 7;
      var o = p / 8 | 0;
      d[o] |= v;
      d[o + 1] |= v >> 8;
    };
    wbits16 = function(d, p, v) {
      v <<= p & 7;
      var o = p / 8 | 0;
      d[o] |= v;
      d[o + 1] |= v >> 8;
      d[o + 2] |= v >> 16;
    };
    hTree = function(d, mb) {
      var t = [];
      for (var i2 = 0; i2 < d.length; ++i2) {
        if (d[i2])
          t.push({ s: i2, f: d[i2] });
      }
      var s = t.length;
      var t2 = t.slice();
      if (s <= 1) {
        var c = s && t[0].s;
        var v = new u82(c + 1);
        v[c] = 1;
        return { t: v, l: 1 };
      }
      t.sort(function(a, b) {
        return a.f - b.f;
      });
      t.push({ s: -1, f: 25001 });
      var l = t[0], r = t[1], i0 = 0, i1 = 1, i22 = 2;
      t[0] = { s: -1, f: l.f + r.f, l, r };
      while (i1 != s - 1) {
        l = t[t[i0].f < t[i22].f ? i0++ : i22++];
        r = t[i0 != i1 && t[i0].f < t[i22].f ? i0++ : i22++];
        t[i1++] = { s: -1, f: l.f + r.f, l, r };
      }
      var maxSym = t2[0].s;
      for (var i2 = 1; i2 < s; ++i2) {
        if (t2[i2].s > maxSym)
          maxSym = t2[i2].s;
      }
      var tr = new u16(maxSym + 1);
      var mbt = ln(t[i1 - 1], tr, 0);
      if (mbt > mb) {
        var i2 = 0, dt = 0;
        var lft = mbt - mb, cst = 1 << lft;
        t2.sort(function(a, b) {
          return tr[b.s] - tr[a.s] || a.f - b.f;
        });
        for (; i2 < s; ++i2) {
          var i2_1 = t2[i2].s;
          if (tr[i2_1] > mb) {
            dt += cst - (1 << mbt - tr[i2_1]);
            tr[i2_1] = mb;
          } else
            break;
        }
        dt >>= lft;
        while (dt > 0) {
          var i2_2 = t2[i2].s;
          if (tr[i2_2] < mb)
            dt -= 1 << mb - tr[i2_2]++ - 1;
          else
            ++i2;
        }
        for (; i2 >= 0 && dt; --i2) {
          var i2_3 = t2[i2].s;
          if (tr[i2_3] == mb) {
            --tr[i2_3];
            ++dt;
          }
        }
        mbt = mb;
      }
      return { t: new u82(tr), l: mbt };
    };
    ln = function(n, l, d) {
      return n.s == -1 ? Math.max(ln(n.l, l, d + 1), ln(n.r, l, d + 1)) : l[n.s] = d;
    };
    lc = function(c) {
      var s = c.length;
      while (s && !c[--s])
        ;
      var cl = new u16(++s);
      var cli = 0, cln = c[0], cls = 1;
      var w = function(v) {
        cl[cli++] = v;
      };
      for (var i2 = 1; i2 <= s; ++i2) {
        if (c[i2] == cln && i2 != s)
          ++cls;
        else {
          if (!cln && cls > 2) {
            for (; cls > 138; cls -= 138)
              w(32754);
            if (cls > 2) {
              w(cls > 10 ? cls - 11 << 5 | 28690 : cls - 3 << 5 | 12305);
              cls = 0;
            }
          } else if (cls > 3) {
            w(cln), --cls;
            for (; cls > 6; cls -= 6)
              w(8304);
            if (cls > 2)
              w(cls - 3 << 5 | 8208), cls = 0;
          }
          while (cls--)
            w(cln);
          cls = 1;
          cln = c[i2];
        }
      }
      return { c: cl.subarray(0, cli), n: s };
    };
    clen = function(cf, cl) {
      var l = 0;
      for (var i2 = 0; i2 < cl.length; ++i2)
        l += cf[i2] * cl[i2];
      return l;
    };
    wfblk = function(out, pos, dat) {
      var s = dat.length;
      var o = shft(pos + 2);
      out[o] = s;
      out[o + 1] = s >> 8;
      out[o + 2] = out[o] ^ 255;
      out[o + 3] = out[o + 1] ^ 255;
      for (var i2 = 0; i2 < s; ++i2)
        out[o + i2 + 4] = dat[i2];
      return (o + 4 + s) * 8;
    };
    wblk = function(dat, out, final, syms, lf, df, eb, li, bs, bl, p) {
      wbits(out, p++, final);
      ++lf[256];
      var _a2 = hTree(lf, 15), dlt = _a2.t, mlb = _a2.l;
      var _b2 = hTree(df, 15), ddt = _b2.t, mdb = _b2.l;
      var _c = lc(dlt), lclt = _c.c, nlc = _c.n;
      var _d = lc(ddt), lcdt = _d.c, ndc = _d.n;
      var lcfreq = new u16(19);
      for (var i2 = 0; i2 < lclt.length; ++i2)
        ++lcfreq[lclt[i2] & 31];
      for (var i2 = 0; i2 < lcdt.length; ++i2)
        ++lcfreq[lcdt[i2] & 31];
      var _e = hTree(lcfreq, 7), lct = _e.t, mlcb = _e.l;
      var nlcc = 19;
      for (; nlcc > 4 && !lct[clim[nlcc - 1]]; --nlcc)
        ;
      var flen = bl + 5 << 3;
      var ftlen = clen(lf, flt) + clen(df, fdt) + eb;
      var dtlen = clen(lf, dlt) + clen(df, ddt) + eb + 14 + 3 * nlcc + clen(lcfreq, lct) + 2 * lcfreq[16] + 3 * lcfreq[17] + 7 * lcfreq[18];
      if (bs >= 0 && flen <= ftlen && flen <= dtlen)
        return wfblk(out, p, dat.subarray(bs, bs + bl));
      var lm, ll, dm, dl;
      wbits(out, p, 1 + (dtlen < ftlen)), p += 2;
      if (dtlen < ftlen) {
        lm = hMap(dlt, mlb, 0), ll = dlt, dm = hMap(ddt, mdb, 0), dl = ddt;
        var llm = hMap(lct, mlcb, 0);
        wbits(out, p, nlc - 257);
        wbits(out, p + 5, ndc - 1);
        wbits(out, p + 10, nlcc - 4);
        p += 14;
        for (var i2 = 0; i2 < nlcc; ++i2)
          wbits(out, p + 3 * i2, lct[clim[i2]]);
        p += 3 * nlcc;
        var lcts = [lclt, lcdt];
        for (var it = 0; it < 2; ++it) {
          var clct = lcts[it];
          for (var i2 = 0; i2 < clct.length; ++i2) {
            var len = clct[i2] & 31;
            wbits(out, p, llm[len]), p += lct[len];
            if (len > 15)
              wbits(out, p, clct[i2] >> 5 & 127), p += clct[i2] >> 12;
          }
        }
      } else {
        lm = flm, ll = flt, dm = fdm, dl = fdt;
      }
      for (var i2 = 0; i2 < li; ++i2) {
        var sym = syms[i2];
        if (sym > 255) {
          var len = sym >> 18 & 31;
          wbits16(out, p, lm[len + 257]), p += ll[len + 257];
          if (len > 7)
            wbits(out, p, sym >> 23 & 31), p += fleb[len];
          var dst = sym & 31;
          wbits16(out, p, dm[dst]), p += dl[dst];
          if (dst > 3)
            wbits16(out, p, sym >> 5 & 8191), p += fdeb[dst];
        } else {
          wbits16(out, p, lm[sym]), p += ll[sym];
        }
      }
      wbits16(out, p, lm[256]);
      return p + ll[256];
    };
    deo = /* @__PURE__ */ new i32([65540, 131080, 131088, 131104, 262176, 1048704, 1048832, 2114560, 2117632]);
    et = /* @__PURE__ */ new u82(0);
    dflt = function(dat, lvl, plvl, pre, post, st) {
      var s = st.z == null ? dat.length : st.z;
      var o = new u82(pre + s + 5 * (1 + Math.ceil(s / 7e3)) + post);
      var w = o.subarray(pre, o.length - post);
      var lst = st.l;
      var pos = (st.r || 0) & 7, wi = st.w || 0;
      if (lvl) {
        if (pos)
          w[0] = st.r >> 3;
        var opt = deo[lvl - 1];
        var n = opt >> 13, c = opt & 8191;
        var msk_1 = (1 << plvl) - 1;
        var prev = st.p || new u16(32768), head = st.h || new u16(msk_1 + 1);
        var bs1_1 = Math.ceil(plvl / 3), bs2_1 = 2 * bs1_1;
        var hsh = function(i3) {
          return (dat[i3] ^ dat[i3 + 1] << bs1_1 ^ dat[i3 + 2] << bs2_1) & msk_1;
        };
        var syms = new i32(25e3);
        var lf = new u16(288), df = new u16(32);
        var lc_1 = 0, eb = 0, i2 = st.i || 0, li = 0, bs = wi;
        for (; i2 + 2 < s; ++i2) {
          var hv = hsh(i2);
          var imod = i2 & 32767, pimod = head[hv];
          prev[imod] = pimod;
          head[hv] = imod;
          if (wi <= i2) {
            var rem = s - i2;
            if ((lc_1 > 7e3 || li > 24576) && (rem > 423 || !lst)) {
              pos = wblk(dat, w, 0, syms, lf, df, eb, li, bs, i2 - bs, pos);
              li = lc_1 = eb = 0, bs = i2;
              for (var j = 0; j < 286; ++j)
                lf[j] = 0;
              for (var j = 0; j < 30; ++j)
                df[j] = 0;
            }
            var l = 2, d = 0, ch_1 = c, dif = imod - pimod & 32767;
            if (rem > 2 && hv == hsh(i2 - dif)) {
              var maxn = Math.min(n, rem) - 1;
              var maxd = Math.min(32767, i2);
              var ml = Math.min(258, rem);
              while (dif <= maxd && --ch_1 && imod != pimod) {
                if (dat[i2 + l] == dat[i2 + l - dif]) {
                  var nl = 0;
                  for (; nl < ml && dat[i2 + nl] == dat[i2 + nl - dif]; ++nl)
                    ;
                  if (nl > l) {
                    l = nl, d = dif;
                    if (nl > maxn)
                      break;
                    var mmd = Math.min(dif, nl - 2);
                    var md = 0;
                    for (var j = 0; j < mmd; ++j) {
                      var ti = i2 - dif + j & 32767;
                      var pti = prev[ti];
                      var cd = ti - pti & 32767;
                      if (cd > md)
                        md = cd, pimod = ti;
                    }
                  }
                }
                imod = pimod, pimod = prev[imod];
                dif += imod - pimod & 32767;
              }
            }
            if (d) {
              syms[li++] = 268435456 | revfl[l] << 18 | revfd[d];
              var lin = revfl[l] & 31, din = revfd[d] & 31;
              eb += fleb[lin] + fdeb[din];
              ++lf[257 + lin];
              ++df[din];
              wi = i2 + l;
              ++lc_1;
            } else {
              syms[li++] = dat[i2];
              ++lf[dat[i2]];
            }
          }
        }
        for (i2 = Math.max(i2, wi); i2 < s; ++i2) {
          syms[li++] = dat[i2];
          ++lf[dat[i2]];
        }
        pos = wblk(dat, w, lst, syms, lf, df, eb, li, bs, i2 - bs, pos);
        if (!lst) {
          st.r = pos & 7 | w[pos / 8 | 0] << 3;
          pos -= 7;
          st.h = head, st.p = prev, st.i = i2;
        }
      } else {
        var z = Math.max(s, wi + lst);
        for (var i2 = wi; i2 < z; i2 += 65535) {
          var e = i2 + 65535;
          if (e >= s) {
            w[pos / 8 | 0] = lst;
            e = s;
          }
          pos = wfblk(w, pos + 1, dat.subarray(i2, e));
        }
        st.i = s;
      }
      return slc(o, 0, pre + shft(pos) + post);
    };
    crct = /* @__PURE__ */ (function() {
      var t = new Int32Array(256);
      for (var i2 = 0; i2 < 256; ++i2) {
        var c = i2, k = 9;
        while (--k)
          c = (c & 1 && -306674912) ^ c >>> 1;
        t[i2] = c;
      }
      return t;
    })();
    crc = function() {
      var c = -1;
      return {
        p: function(d) {
          var cr = c;
          for (var i2 = 0; i2 < d.length; ++i2)
            cr = crct[cr & 255 ^ d[i2]] ^ cr >>> 8;
          c = cr;
        },
        d: function() {
          return ~c;
        }
      };
    };
    dopt = function(dat, opt, pre, post, st) {
      if (!st) {
        st = { l: 1 };
        if (opt.dictionary) {
          var dict = opt.dictionary.subarray(-32768);
          var newDat = new u82(dict.length + dat.length);
          newDat.set(dict);
          newDat.set(dat, dict.length);
          dat = newDat;
          st.w = dict.length;
        }
      }
      return dflt(dat, opt.level == null ? 6 : opt.level, opt.mem == null ? st.l ? Math.ceil(Math.max(8, Math.min(13, Math.log(dat.length))) * 1.5) : 20 : 12 + opt.mem, pre, post, st);
    };
    wbytes = function(d, b, v) {
      for (; v; ++b)
        d[b] = v, v >>>= 8;
    };
    gzh = function(c, o) {
      var fn = o.filename;
      c[0] = 31, c[1] = 139, c[2] = 8, c[8] = o.level < 2 ? 4 : o.level == 9 ? 2 : 0, c[9] = 3;
      if (o.mtime != 0)
        wbytes(c, 4, Math.floor(new Date(o.mtime || Date.now()) / 1e3));
      if (fn) {
        c[3] = 8;
        for (var i2 = 0; i2 <= fn.length; ++i2)
          c[i2 + 10] = fn.charCodeAt(i2);
      }
    };
    gzs = function(d) {
      if (d[0] != 31 || d[1] != 139 || d[2] != 8)
        err(6, "invalid gzip data");
      var flg = d[3];
      var st = 10;
      if (flg & 4)
        st += (d[10] | d[11] << 8) + 2;
      for (var zs = (flg >> 3 & 1) + (flg >> 4 & 1); zs > 0; zs -= !d[st++])
        ;
      return st + (flg & 2);
    };
    gzl = function(d) {
      var l = d.length;
      return (d[l - 4] | d[l - 3] << 8 | d[l - 2] << 16 | d[l - 1] << 24) >>> 0;
    };
    gzhl = function(o) {
      return 10 + (o.filename ? o.filename.length + 1 : 0);
    };
    td = typeof TextDecoder != "undefined" && /* @__PURE__ */ new TextDecoder();
    tds = 0;
    try {
      td.decode(et, { stream: true });
      tds = 1;
    } catch (e) {
    }
  }
});

// src/shims/zlib.js
var zlib_exports = {};
__export(zlib_exports, {
  gunzipSync: () => gunzipSync2,
  gzipSync: () => gzipSync2
});
function gzipSync2(data, opts) {
  const u83 = data instanceof Uint8Array ? data : new TextEncoder().encode(String(data));
  return B().from(gzipSync(u83, { level: opts?.level ?? 6 }));
}
function gunzipSync2(data, opts) {
  const u83 = data instanceof Uint8Array ? data : new TextEncoder().encode(String(data));
  return B().from(gunzipSync(u83, opts?.maxOutputLength ? { maxOutputLength: opts.maxOutputLength } : void 0));
}
var B;
var init_zlib = __esm({
  "src/shims/zlib.js"() {
    init_browser();
    B = () => globalThis.Buffer;
  }
});

// src/shims/timers.js
var timers_exports = {};
__export(timers_exports, {
  default: () => timers_default,
  setTimeout: () => setTimeout2
});
function setTimeout2(ms, value, opts) {
  return new Promise((resolve, reject) => {
    const signal = opts?.signal;
    if (signal?.aborted) {
      const e = new Error("aborted");
      e.name = "AbortError";
      return reject(e);
    }
    const timer = globalThis.setTimeout(() => {
      cleanup();
      resolve(value);
    }, ms);
    const onAbort = () => {
      globalThis.clearTimeout(timer);
      cleanup();
      const e = new Error("aborted");
      e.name = "AbortError";
      reject(e);
    };
    const cleanup = () => {
      if (signal) signal.removeEventListener("abort", onAbort);
    };
    if (signal) signal.addEventListener("abort", onAbort, { once: true });
  });
}
var timers_default;
var init_timers = __esm({
  "src/shims/timers.js"() {
    timers_default = { setTimeout: setTimeout2 };
  }
});

// src/native-src/request-signal.js
var require_request_signal = __commonJS({
  "src/native-src/request-signal.js"(exports, module) {
    function abortError(signal) {
      const timeout = signal?.reason?.name === "TimeoutError";
      return Object.assign(new Error(timeout ? "App \u7247\u6E90\u8BF7\u6C42\u8D85\u65F6" : "\u5DF2\u53D6\u6D88 App \u7247\u6E90\u8BF7\u6C42"), {
        code: timeout ? "ETIMEDOUT" : "ERR_CANCELED"
      });
    }
    function throwIfAborted(signal) {
      if (signal?.aborted) throw abortError(signal);
    }
    function boundedSignal(parent, timeout) {
      const controller = new AbortController();
      const timeoutReason = () => Object.assign(new Error("App \u7247\u6E90\u8BF7\u6C42\u8D85\u65F6"), { name: "TimeoutError" });
      const abort = () => controller.abort(parent?.reason?.name === "TimeoutError" ? timeoutReason() : void 0);
      let timer;
      if (parent?.aborted) abort();
      else {
        parent?.addEventListener("abort", abort, { once: true });
        timer = setTimeout(() => controller.abort(timeoutReason()), timeout);
        timer.unref?.();
      }
      return { signal: controller.signal, dispose() {
        clearTimeout(timer);
        parent?.removeEventListener("abort", abort);
      } };
    }
    function networkFailure(code) {
      if (["ENOTFOUND", "EAI_AGAIN"].includes(code)) return "DNS";
      if (["ECONNRESET", "ECONNREFUSED", "EHOSTUNREACH", "ENETUNREACH", "EPIPE", "ECONNABORTED"].includes(code)) return "CONNECTION";
      if ([
        "CERT_HAS_EXPIRED",
        "CERT_NOT_YET_VALID",
        "DEPTH_ZERO_SELF_SIGNED_CERT",
        "SELF_SIGNED_CERT_IN_CHAIN",
        "UNABLE_TO_VERIFY_LEAF_SIGNATURE",
        "UNABLE_TO_GET_ISSUER_CERT",
        "UNABLE_TO_GET_ISSUER_CERT_LOCALLY",
        "ERR_TLS_CERT_ALTNAME_INVALID",
        "ERR_TLS_CERT_SIGNATURE_ALGORITHM_UNSUPPORTED",
        "ERR_SSL_WRONG_VERSION_NUMBER",
        "EPROTO"
      ].includes(code)) return "TLS";
      return void 0;
    }
    function withAbort(promise, signal) {
      if (!signal) return promise;
      throwIfAborted(signal);
      return new Promise((resolve, reject) => {
        const abort = () => {
          cleanup();
          reject(abortError(signal));
        };
        const cleanup = () => signal.removeEventListener("abort", abort);
        signal.addEventListener("abort", abort, { once: true });
        Promise.resolve(promise).then((value) => {
          cleanup();
          resolve(value);
        }, (error) => {
          cleanup();
          reject(error);
        });
        if (signal.aborted) abort();
      });
    }
    function createAbortController() {
      return new AbortController();
    }
    module.exports = { abortError, throwIfAborted, boundedSignal, networkFailure, withAbort, createAbortController };
  }
});

// src/native-src/playback-device.js
var require_playback_device = __commonJS({
  "src/native-src/playback-device.js"(exports, module) {
    var crypto = (init_crypto(), __toCommonJS(crypto_exports));
    var { gzipSync: gzipSync3 } = (init_zlib(), __toCommonJS(zlib_exports));
    var { abortError, throwIfAborted, boundedSignal, networkFailure, withAbort, createAbortController } = require_request_signal();
    var REGISTER_URL = "https://log5-applog-lf.fqnovel.com/service/2/device_register/?tt_data=a&cronet_version=8d40f833_2026-03-03&ttnet_version=4.2.243.31-douyin&use_store_region_cookie=1";
    var KDF_SALT = Buffer.from("4dd4c2e6b83162090e52b3c7a6733ba41cb2462b829ab58a196b39db57177524f49baf7f08e8d68d26a72e37c1a95a2f1f05a51892aef2949732b62a38aadd58", "hex");
    var registration;
    var registrationState = null;
    var retryAfter = 0;
    var registrationRetryAfter = 0;
    var lastRegistrationFailure;
    var lastNetworkFailure;
    function responseId(response, name) {
      const preferred = response?.[`${name}_str`];
      const value = preferred === void 0 || preferred === null || preferred === "" ? response?.[name] : preferred;
      if (typeof value === "number") return Number.isSafeInteger(value) && value > 0 ? String(value) : "";
      return typeof value === "string" && /^\d{1,30}$/.test(value) && /[1-9]/.test(value) ? value : "";
    }
    async function registerPlaybackDevice(requestJson, { signal } = {}) {
      throwIfAborted(signal);
      if (Date.now() < registrationRetryAfter) throw Object.assign(new Error("\u533F\u540D\u64AD\u653E\u8BBE\u5907\u6CE8\u518C\u5931\u8D25\uFF0C\u8BF7\u68C0\u67E5\u7F51\u7EDC\uFF0C10 \u79D2\u540E\u91CD\u8BD5"), {
        code: "DEVICE_REGISTRATION_FAILED",
        registrationFailure: lastRegistrationFailure,
        ...lastNetworkFailure ? { networkFailure: lastNetworkFailure } : {}
      });
      const request = boundedSignal(signal, 8e3);
      try {
        throwIfAborted(request.signal);
        const now = Date.now();
        const cdid = crypto.randomUUID();
        const header = {
          display_name: "\u7EA2\u679C\u514D\u8D39\u77ED\u5267",
          update_version_code: 73932,
          manifest_version_code: 73932,
          app_version_minor: "7.3.9.32",
          aid: 8662,
          channel: "update_64",
          package: "com.phoenix.read",
          app_version: "7.3.9.32",
          version_code: 73932,
          sdk_version: "3.7.0-rc.34-fanqie-xiaoshuo",
          sdk_target_version: 29,
          git_hash: "3a88f4e",
          os: "Android",
          os_version: "16",
          os_api: 36,
          device_model: "25053RT47C",
          device_brand: "Redmi",
          device_manufacturer: "Redmi",
          cpu_abi: "arm64-v8a",
          release_build: "b5e187f",
          density_dpi: 520,
          display_density: "mdpi",
          resolution: "1280x2772",
          language: "zh",
          timezone: 8,
          access: "wifi",
          not_request_sender: 0,
          carrier: "CHINA MOBILE",
          mcc_mnc: "46000",
          rom: "eng.root.20231116.160340",
          rom_version: "W528JS release-keys",
          cdid,
          sig_hash: "56a962410c494bbaf0b58dba20cae56f",
          openudid: crypto.randomBytes(8).toString("hex"),
          clientudid: crypto.randomUUID(),
          ipv6_list: [],
          region: "CN",
          tz_name: "Asia/Shanghai",
          tz_offset: 28800,
          sim_region: "cn",
          sim_serial_number: [],
          oaid_may_support: false,
          req_id: crypto.randomUUID(),
          device_platform: "android",
          custom: { account_region_src: "fallback", account_region: "cn", host_bit: 64, dragon_device_type: "phone" },
          pre_installed_channel: "",
          apk_first_install_time: now,
          is_system_app: 0,
          sdk_flavor: "china",
          guest_mode: 0
        };
        const compressed = gzipSync3(Buffer.from(JSON.stringify({ magic_tag: "ss_app_log", header, _gen_time: now })));
        const random = crypto.randomBytes(32);
        const derived = crypto.createHash("sha512").update(Buffer.concat([
          crypto.createHash("sha512").update(random).digest(),
          KDF_SALT
        ])).digest();
        const cipher = crypto.createCipheriv("aes-128-cbc", derived.subarray(0, 16), derived.subarray(16, 32));
        const plaintext = Buffer.concat([crypto.createHash("sha512").update(compressed).digest(), compressed]);
        const data = Buffer.concat([Buffer.from("746305100000", "hex"), random, cipher.update(plaintext), cipher.final()]);
        const response = await requestJson(REGISTER_URL, {
          method: "POST",
          headers: {
            "User-Agent": "com.phoenix.read/72232 (Linux; U; Android 16; zh_CN; 25053RT47C; Build/BP2A.250605.031.A3)",
            Accept: "application/json",
            "Content-Type": "application/octet-stream;tt-data=a",
            "log-encode-type": "gzip",
            "x-ss-dp": "8662",
            "x-ss-req-ticket": String(now),
            "x-vc-bdturing-sdk-version": "4.0.3.cn",
            lc: "101",
            "sdk-version": "2",
            "passport-sdk-version": "5051452",
            "x-neptune": "-8|50:51:59:30:40:47:49:39",
            "x-ss-stub": crypto.createHash("md5").update(data).digest("hex").toUpperCase()
          },
          data
        }, Date.now() + 8e3, request.signal);
        throwIfAborted(request.signal);
        const device_id = responseId(response, "device_id");
        const iid = responseId(response, "install_id");
        if (Number(response?.code ?? response?.Code ?? 0) !== 0) throw Object.assign(new Error("Registration rejected"), { code: "BUSINESS_REJECTED" });
        if (!device_id || !iid) throw Object.assign(new Error("Invalid registration"), { code: "INVALID_RESPONSE" });
        registrationRetryAfter = 0;
        return Object.freeze({ device_id, iid, cdid });
      } catch (error) {
        if (request.signal.aborted) error = abortError(request.signal);
        if (error?.code === "ERR_CANCELED") throw abortError();
        const status = Number(error?.status);
        const detail = networkFailure(error?.code);
        const registrationFailure = Number.isInteger(status) && status >= 300 && status <= 599 ? `HTTP_${status}` : ["ECONNABORTED", "ETIMEDOUT"].includes(error?.code) ? "TIMEOUT" : detail || error?.code === "ERR_NETWORK" ? "NETWORK_ERROR" : ["EMPTY_RESPONSE", "INVALID_RESPONSE", "BUSINESS_REJECTED", "SECURITY_BLOCKED"].includes(error?.code) ? error.code : "UNKNOWN";
        registrationRetryAfter = Date.now() + 1e4;
        lastRegistrationFailure = registrationFailure;
        lastNetworkFailure = registrationFailure === "NETWORK_ERROR" ? detail : void 0;
        throw Object.assign(new Error("\u533F\u540D\u64AD\u653E\u8BBE\u5907\u6CE8\u518C\u5931\u8D25\uFF0C\u8BF7\u68C0\u67E5\u7F51\u7EDC\uFF0C10 \u79D2\u540E\u91CD\u8BD5"), {
          code: "DEVICE_REGISTRATION_FAILED",
          registrationFailure,
          ...lastNetworkFailure ? { networkFailure: lastNetworkFailure } : {}
        });
      } finally {
        request.dispose();
      }
    }
    function getPlaybackDevice(requestJson, { signal } = {}) {
      if (signal?.aborted) return Promise.reject(abortError(signal));
      if (retryAfter && Date.now() >= retryAfter) {
        registration = void 0;
        registrationState = null;
        retryAfter = 0;
      }
      if (!registration) {
        const controller = createAbortController();
        const state2 = { controller, waiters: 0, settled: false };
        registrationState = state2;
        registration = Promise.resolve().then(() => registerPlaybackDevice(requestJson, { signal: controller.signal })).then((value) => {
          state2.settled = true;
          return value;
        }, (error) => {
          state2.settled = true;
          if (registrationState === state2) registrationState = null;
          if (error.code === "ERR_CANCELED") registration = void 0;
          else retryAfter = Date.now() + 1e4;
          throw error;
        });
      }
      const state = registrationState;
      if (!signal) {
        if (state && !state.settled) state.waiters++;
        return registration;
      }
      if (!state || state.settled) return withAbort(registration, signal);
      state.waiters++;
      let released = false;
      const releaseWaiter = (aborted) => {
        if (released) return;
        released = true;
        state.waiters = Math.max(0, state.waiters - 1);
        if (aborted && !state.settled && state.waiters === 0) state.controller.abort();
      };
      const onAbort = () => releaseWaiter(true);
      signal.addEventListener("abort", onAbort, { once: true });
      return withAbort(registration, signal).finally(() => {
        signal.removeEventListener("abort", onAbort);
        releaseWaiter(false);
      });
    }
    function resetPlaybackDevice() {
      registrationState?.controller?.abort();
      registration = void 0;
      registrationState = null;
      retryAfter = 0;
      registrationRetryAfter = 0;
      lastRegistrationFailure = void 0;
      lastNetworkFailure = void 0;
    }
    module.exports = { getPlaybackDevice, registerPlaybackDevice, resetPlaybackDevice };
  }
});

// src/shims/sdk-stub.js
var sdk_stub_exports = {};
__export(sdk_stub_exports, {
  default: () => sdk_stub_default,
  resolveSdkAppPlayUrl: () => resolveSdkAppPlayUrl
});
function resolveSdkAppPlayUrl() {
  return Promise.resolve(null);
}
var sdk_stub_default;
var init_sdk_stub = __esm({
  "src/shims/sdk-stub.js"() {
    sdk_stub_default = { resolveSdkAppPlayUrl };
  }
});

// src/native-src/source-policy.js
var require_source_policy = __commonJS({
  "src/native-src/source-policy.js"(exports, module) {
    "use strict";
    var ROUTE_IDS = /* @__PURE__ */ new Set([
      "preload_current",
      "video_tab",
      "player_b",
      "player_a",
      "model_0",
      "model_1",
      "legacy"
    ]);
    var SAFE_HOSTS = ["fqnovel.com", "snssdk.com"];
    var AUTH_MODES = /* @__PURE__ */ new Set(["v5", "player", "none"]);
    var HEADER_NAMES = /* @__PURE__ */ new Set(["user-agent", "accept"]);
    var PROTECTED_QUERY_FIELDS = /* @__PURE__ */ new Set(["iid", "cdid", "device_id", "ts", "_rticket"]);
    var MAX_VALUE_LENGTH = 256;
    var activePolicy = Object.freeze({ revision: 0, routes: Object.freeze([]) });
    function safeUrl(value) {
      const url = new URL(String(value || ""));
      if (url.protocol !== "https:" || url.username || url.password || url.port && url.port !== "443" || url.search || !SAFE_HOSTS.some((host) => url.hostname === host || url.hostname.endsWith(`.${host}`))) {
        throw new Error("\u52A8\u6001\u53D6\u6E90\u5730\u5740\u4E0D\u662F\u53D7\u652F\u6301\u7684\u7EA2\u679C\u5B98\u65B9 HTTPS \u57DF\u540D");
      }
      url.hash = "";
      return url.href;
    }
    function safeMap(value, label) {
      if (value == null) return {};
      if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error(`${label}\u5FC5\u987B\u4E3A\u5BF9\u8C61`);
      const entries = Object.entries(value);
      if (entries.length > 40) throw new Error(`${label}\u5B57\u6BB5\u8FC7\u591A`);
      const result = {};
      for (const [key, raw] of entries) {
        if (!/^[A-Za-z0-9_.-]{1,80}$/.test(key)) throw new Error(`${label}\u5B57\u6BB5\u540D\u65E0\u6548`);
        if (key.split(".").some((part) => ["__proto__", "prototype", "constructor"].includes(part))) {
          throw new Error(`${label}\u5B57\u6BB5\u540D\u65E0\u6548`);
        }
        if (label === "\u67E5\u8BE2\u5B57\u6BB5" && PROTECTED_QUERY_FIELDS.has(key)) throw new Error(`\u4E0D\u5141\u8BB8\u52A8\u6001\u8986\u76D6\u8EAB\u4EFD\u6216\u65F6\u95F4\u5B57\u6BB5 ${key}`);
        if (!["string", "number", "boolean"].includes(typeof raw)) throw new Error(`${label}\u5B57\u6BB5\u503C\u7C7B\u578B\u65E0\u6548`);
        const text = String(raw);
        if (text.length > MAX_VALUE_LENGTH || /[\r\n\0]/.test(text)) throw new Error(`${label}\u5B57\u6BB5\u503C\u65E0\u6548`);
        result[key] = raw;
      }
      return result;
    }
    function safeHeaders(value) {
      const map = safeMap(value, "\u8BF7\u6C42\u5934");
      const result = {};
      for (const [key, raw] of Object.entries(map)) {
        const name = key.toLowerCase();
        if (!HEADER_NAMES.has(name)) throw new Error(`\u4E0D\u5141\u8BB8\u52A8\u6001\u4FEE\u6539\u8BF7\u6C42\u5934 ${key}`);
        result[name] = String(raw);
      }
      return result;
    }
    function normalizePolicy(input = {}) {
      if (!input || typeof input !== "object" || Array.isArray(input)) throw new Error("\u52A8\u6001\u53D6\u6E90\u7B56\u7565\u683C\u5F0F\u65E0\u6548");
      const revision = Number(input.revision);
      if (!Number.isSafeInteger(revision) || revision < 1 || revision > 1e9) throw new Error("\u52A8\u6001\u53D6\u6E90\u7B56\u7565\u7248\u672C\u65E0\u6548");
      const routes = Array.isArray(input.routes) ? input.routes : [];
      if (routes.length > ROUTE_IDS.size) throw new Error("\u52A8\u6001\u53D6\u6E90\u5165\u53E3\u6570\u91CF\u8FC7\u591A");
      const seen = /* @__PURE__ */ new Set();
      const normalized = routes.map((route2) => {
        if (!route2 || typeof route2 !== "object" || !ROUTE_IDS.has(route2.id)) throw new Error("\u52A8\u6001\u53D6\u6E90\u5165\u53E3\u4E0D\u652F\u6301");
        if (seen.has(route2.id)) throw new Error("\u52A8\u6001\u53D6\u6E90\u5165\u53E3\u91CD\u590D");
        seen.add(route2.id);
        const order = Number(route2.order ?? 100);
        if (!Number.isSafeInteger(order) || order < 0 || order > 1e3) throw new Error("\u52A8\u6001\u53D6\u6E90\u5165\u53E3\u987A\u5E8F\u65E0\u6548");
        const auth = String(route2.auth || "v5");
        if (!AUTH_MODES.has(auth)) throw new Error("\u52A8\u6001\u53D6\u6E90\u7B7E\u540D\u65B9\u5F0F\u4E0D\u652F\u6301");
        return {
          id: route2.id,
          enabled: route2.enabled !== false,
          order,
          auth,
          ...route2.url ? { url: safeUrl(route2.url) } : {},
          ...route2.values ? { values: safeMap(route2.values, "\u67E5\u8BE2\u5B57\u6BB5") } : {},
          ...route2.body ? { body: safeMap(route2.body, "\u8BF7\u6C42\u6B63\u6587\u5B57\u6BB5") } : {},
          ...route2.headers ? { headers: safeHeaders(route2.headers) } : {},
          ...route2.field21 != null ? { field21: Math.max(0, Math.min(1e6, Number(route2.field21) || 0)) } : {}
        };
      });
      return Object.freeze({ revision, routes: Object.freeze(normalized) });
    }
    function setPolicy(policy) {
      activePolicy = policy ? normalizePolicy(policy) : Object.freeze({ revision: 0, routes: Object.freeze([]) });
      return activePolicy;
    }
    function getPolicy() {
      return activePolicy;
    }
    function route(id) {
      return activePolicy.routes.find((item) => item.id === id) || null;
    }
    function applyRoutes(defaults) {
      if (!Array.isArray(defaults)) throw new Error("\u9ED8\u8BA4\u53D6\u6E90\u5165\u53E3\u65E0\u6548");
      const defaultsById = new Map(defaults.map((item) => [item.id, item]));
      for (const item of activePolicy.routes) {
        if (defaultsById.has(item.id)) defaultsById.set(item.id, { ...defaultsById.get(item.id), ...item });
      }
      const seen = /* @__PURE__ */ new Set();
      return [...defaultsById.values()].filter((item) => item.enabled !== false).sort((a, b) => Number(a.order ?? 100) - Number(b.order ?? 100)).filter((item) => {
        if (seen.has(item.id)) return false;
        seen.add(item.id);
        return true;
      });
    }
    module.exports = { normalizePolicy, setPolicy, getPolicy, route, applyRoutes, ROUTE_IDS };
  }
});

// src/native-src/sm3.js
var require_sm3 = __commonJS({
  "src/native-src/sm3.js"(exports, module) {
    module.exports = function sm3(input) {
      const source = Buffer.isBuffer(input) ? input : Buffer.from(input);
      const data = Buffer.alloc(Math.ceil((source.length + 9) / 64) * 64);
      source.copy(data);
      data[source.length] = 128;
      data.writeBigUInt64BE(BigInt(source.length) * 8n, data.length - 8);
      const state = new Uint32Array([1937774191, 1226093241, 388252375, 3666478592, 2842636476, 372324522, 3817729613, 2969243214]);
      const words = new Uint32Array(68);
      const rotate = (x2, n) => (x2 << (n & 31) | x2 >>> (32 - n & 31)) >>> 0;
      for (let offset = 0; offset < data.length; offset += 64) {
        for (let i2 = 0; i2 < 16; i2++) words[i2] = data.readUInt32BE(offset + i2 * 4);
        for (let i2 = 16; i2 < 68; i2++) {
          const x2 = words[i2 - 16] ^ words[i2 - 9] ^ rotate(words[i2 - 3], 15);
          words[i2] = x2 ^ rotate(x2, 15) ^ rotate(x2, 23) ^ rotate(words[i2 - 13], 7) ^ words[i2 - 6];
        }
        let [a, b, c, d, e, f, g, h] = state;
        for (let i2 = 0; i2 < 64; i2++) {
          const a12 = rotate(a, 12);
          const s1 = rotate(a12 + e + rotate(i2 < 16 ? 2043430169 : 2055708042, i2) >>> 0, 7);
          const s2 = s1 ^ a12;
          const ff = i2 < 16 ? a ^ b ^ c : a & b | a & c | b & c;
          const gg = i2 < 16 ? e ^ f ^ g : e & f | ~e & g;
          const t1 = ff + d + s2 + (words[i2] ^ words[i2 + 4]) >>> 0;
          const t2 = gg + h + s1 + words[i2] >>> 0;
          d = c;
          c = rotate(b, 9);
          b = a;
          a = t1;
          h = g;
          g = rotate(f, 19);
          f = e;
          e = (t2 ^ rotate(t2, 9) ^ rotate(t2, 17)) >>> 0;
        }
        const next = [a, b, c, d, e, f, g, h];
        for (let i2 = 0; i2 < 8; i2++) state[i2] ^= next[i2];
      }
      const digest = Buffer.alloc(32);
      for (let i2 = 0; i2 < 8; i2++) digest.writeUInt32BE(state[i2], i2 * 4);
      return digest;
    };
  }
});

// src/native-src/playback-signature.js
var require_playback_signature = __commonJS({
  "src/native-src/playback-signature.js"(exports, module) {
    var crypto = (init_crypto(), __toCommonJS(crypto_exports));
    var sm3 = require_sm3();
    var LICENSE_ID = 1611921764n;
    var SIGN_KEY = Buffer.from("fc78e0a9657a0c748ce51559903ccf03510e51d3cff232d71343e88a321c5304", "hex");
    var AES_KEY = Buffer.from("d31e3718288a1027baab59f146a09a9c", "hex");
    var AES_IV = Buffer.from("ea180a0336ed352fcd24e4d50018ae54", "hex");
    var MAGIC8 = Buffer.from("f2f7fcfff2f7fcff", "hex");
    var TAIL9 = Buffer.from("eafb2cfe8568519154", "hex");
    var u64 = (value) => BigInt.asUintN(64, value);
    var rol64 = (value, bits2) => u64(u64(value) << BigInt(bits2) | u64(value) >> BigInt(64 - bits2));
    var ror64 = (value, bits2) => rol64(value, 64 - bits2);
    var integer = (value) => {
      if (typeof value === "bigint") return value;
      if (!Number.isSafeInteger(value)) throw new TypeError("Safe integer or BigInt required");
      return BigInt(value);
    };
    var le64 = (value) => {
      const out = Buffer.alloc(8);
      out.writeBigUInt64LE(u64(value));
      return out;
    };
    function varint(value) {
      let n = BigInt.asUintN(32, integer(value));
      const out = [];
      while (n >= 128n) {
        out.push(Number(n & 127n) | 128);
        n >>= 7n;
      }
      out.push(Number(n));
      return Buffer.from(out);
    }
    var ProtoBuf = class {
      constructor() {
        this.parts = [];
      }
      putVarint(tag, value) {
        this.parts.push(varint(BigInt(tag) << 3n), varint(value));
        return this;
      }
      putBytes(tag, bytes) {
        const value = Buffer.from(bytes);
        this.parts.push(varint(BigInt(tag) << 3n | 2n), varint(value.length), value);
        return this;
      }
      putUtf8(tag, value) {
        return this.putBytes(tag, Buffer.from(value, "utf8"));
      }
      putProtobuf(tag, value) {
        return this.putBytes(tag, value.toBuf());
      }
      toBuf() {
        return Buffer.concat(this.parts);
      }
    };
    var Simon = {
      keyExpansion(key) {
        if (!Array.isArray(key) || key.length !== 4) throw new TypeError("Four Simon key words required");
        const expanded = key.map((value) => u64(integer(value)));
        for (let i2 = 4; i2 < 72; i2++) {
          let tmp = ror64(expanded[i2 - 1], 3) ^ expanded[i2 - 3];
          tmp ^= ror64(tmp, 1);
          const bit = 0x3dc94c3a046d678bn >> BigInt((i2 - 4) % 62) & 1n;
          expanded.push(u64(~expanded[i2 - 4] ^ tmp ^ bit ^ 3n));
        }
        return expanded;
      },
      encrypt(left, right, key) {
        let x2 = u64(integer(left)), y = u64(integer(right));
        for (const roundKey of Simon.keyExpansion(key)) {
          const previous = y;
          y = u64(x2 ^ rol64(y, 1) & rol64(y, 8) ^ rol64(y, 2) ^ roundKey);
          x2 = previous;
        }
        return [x2, y];
      }
    };
    var pad16 = (data) => Buffer.concat([data, Buffer.alloc(16 - data.length % 16, 16 - data.length % 16)]);
    function queryParam(query, name) {
      const decode = (value) => {
        try {
          return decodeURIComponent(value.replace(/\+/g, " "));
        } catch {
          return value;
        }
      };
      for (const part of query.split("&")) {
        const at = part.indexOf("="), key = at < 0 ? part : part.slice(0, at);
        if (decode(key) === name) return decode(at < 0 ? "" : part.slice(at + 1));
      }
      return null;
    }
    var Argus = {
      bodyHash(stubHex) {
        if (!stubHex) return sm3(Buffer.alloc(16)).subarray(0, 6);
        const bytes = /^(?:[a-f\d]{2})+$/i.test(stubHex) ? Buffer.from(stubHex, "hex") : Buffer.alloc(0);
        return sm3(bytes).subarray(0, 6);
      },
      queryHash(query) {
        return sm3(query ? Buffer.from(query, "utf8") : Buffer.alloc(16)).subarray(0, 6);
      },
      sign(query, stubHex, ts, aid, licenseId, deviceId, installId, randField) {
        if (typeof query !== "string" || typeof stubHex !== "string" || typeof deviceId !== "string" || typeof installId !== "string") throw new TypeError("String protocol fields required");
        const bean = new ProtoBuf().putVarint(1, 1077940818).putVarint(2, 2).putVarint(3, randField).putUtf8(4, String(integer(aid) === 0n ? 1967n : integer(aid))).putUtf8(5, deviceId).putUtf8(6, String(integer(licenseId) === 0n ? LICENSE_ID : integer(licenseId))).putUtf8(7, queryParam(query, "version_name") || "").putUtf8(8, "v04.04.05-ov-android").putVarint(9, 134744640).putBytes(10, Buffer.alloc(8)).putVarint(11, 0).putVarint(12, integer(ts) << 1n).putBytes(13, Argus.bodyHash(stubHex)).putBytes(14, Argus.queryHash(query)).putProtobuf(15, new ProtoBuf().putVarint(1, 1).putVarint(2, 1).putVarint(3, 1).putVarint(7, 3348294860)).putUtf8(16, installId).putUtf8(20, "none").putVarint(21, 738).putProtobuf(23, new ProtoBuf().putUtf8(1, "NX551J").putVarint(2, 8196).putVarint(4, 2162219008)).putVarint(25, 2);
        const protobuf = pad16(bean.toBuf()), key = Array.from({ length: 4 }, (_, i2) => SIGN_KEY.readBigUInt64LE(i2 * 8));
        const blocks = [];
        for (let at = 0; at < protobuf.length; at += 16) {
          const encrypted = Simon.encrypt(protobuf.readBigUInt64LE(at), protobuf.readBigUInt64LE(at + 8), key);
          blocks.push(le64(encrypted[0]), le64(encrypted[1]));
        }
        const framed = Buffer.concat([MAGIC8, ...blocks, TAIL9]);
        for (let i2 = 8; i2 < framed.length; i2++) framed[i2] ^= MAGIC8[i2 % 8];
        const padded = pad16(Buffer.concat([framed.reverse(), Buffer.from("ao", "ascii")]));
        const cipher = crypto.createCipheriv("aes-128-cbc", AES_KEY, AES_IV);
        cipher.setAutoPadding(false);
        return Buffer.concat([Buffer.from("f281", "hex"), cipher.update(padded), cipher.final()]).toString("base64");
      }
    };
    var Ladon = {
      encrypt(ts, licenseId, aid, randomBytes2) {
        if (!Buffer.isBuffer(randomBytes2) || randomBytes2.length !== 4) throw new TypeError("Four Ladon random bytes required");
        const aidText = integer(aid).toString();
        const digest = crypto.createHash("md5").update(Buffer.concat([randomBytes2, Buffer.from(aidText)])).digest("hex");
        const ascii = Buffer.from(digest, "ascii"), words = Array.from({ length: 4 }, (_, i2) => ascii.readBigUInt64LE(i2 * 8));
        const table = [words[0]], queue = words.slice(2);
        let b0 = words[0], b8 = words[1];
        for (let i2 = 0; i2 < 34; i2++) {
          let x8 = u64(ror64(b8, 8) + b0) ^ BigInt(i2);
          queue.push(x8);
          x8 ^= rol64(b0, 3);
          table.push(u64(x8));
          b0 = u64(x8);
          b8 = queue.shift();
        }
        const input = pad16(Buffer.from(`${integer(ts)}-${integer(licenseId)}-${aidText}`, "ascii")), out = Buffer.alloc(input.length);
        for (let at = 0; at < input.length; at += 16) {
          let a = input.readBigUInt64LE(at), b = input.readBigUInt64LE(at + 8);
          for (let i2 = 0; i2 < 34; i2++) {
            b = table[i2] ^ u64(a + ror64(b, 8));
            a = b ^ rol64(a, 3);
          }
          out.writeBigUInt64LE(u64(a), at);
          out.writeBigUInt64LE(u64(b), at + 8);
        }
        return Buffer.concat([randomBytes2, out]).toString("base64");
      }
    };
    function signPlayer({ query, body = null, ts, randField, ladonRandom }) {
      if (typeof query !== "string" || body !== null && !Buffer.isBuffer(body)) throw new TypeError("Final query string and raw Buffer body required");
      const aidValue = queryParam(query, "aid");
      let aid = 1967n;
      if (/^[+-]?\d+$/.test(aidValue || "")) {
        const candidate = BigInt(aidValue);
        if (candidate >= -(1n << 63n) && candidate < 1n << 63n) aid = candidate;
      }
      const timestamp = integer(ts), stub = body?.length ? crypto.createHash("md5").update(body).digest("hex") : "";
      if (randField === void 0) randField = crypto.randomBytes(4).readInt32LE();
      if (ladonRandom === void 0) ladonRandom = crypto.randomBytes(4);
      const headers = {
        "x-ss-req-ticket": String(timestamp * 1000n),
        "x-khronos": String(timestamp),
        "x-ladon": Ladon.encrypt(timestamp, LICENSE_ID, aid, ladonRandom),
        "x-argus": Argus.sign(query, stub, timestamp, aid, LICENSE_ID, queryParam(query, "device_id") || "", "", randField)
      };
      if (stub) headers["x-ss-stub"] = stub;
      return headers;
    }
    module.exports = { signPlayer, Argus, Ladon, ProtoBuf, Simon };
  }
});

// src/native-src/playback-profiles.js
var require_playback_profiles = __commonJS({
  "src/native-src/playback-profiles.js"(exports, module) {
    function freeze(value) {
      for (const item of Object.values(value)) if (item && typeof item === "object") freeze(item);
      return Object.freeze(value);
    }
    var MODEL_PROFILE = freeze({
      id: "hongguo-app-74732-medusa369-v1",
      version: "2026-12-03.1",
      schema: 1,
      evidence: { document: "docs/playback-source-2026-12-03.md", date: "2026-12-03", scope: "source-and-media" },
      app: {
        aid: "8662",
        app_name: "novelread",
        version_code: "74732",
        version_name: "7.4.7.32",
        update_version_code: "74732",
        manifest_version_code: "74732",
        os: "android",
        ssmix: "a",
        channel: "update_64",
        device_platform: "android",
        device_type: "25053RT47C",
        device_brand: "Redmi",
        os_version: "16",
        os_api: "36",
        ac: "wifi",
        language: "zh",
        host_abi: "arm64-v8a"
      },
      userAgent: "com.phoenix.read/74732 (Linux; U; Android 16; zh_CN; 25053RT47C; Build/BP2A.250605.031.A3)",
      signature: { scheme: "helios-medusa-v5", medusaField21: 369 },
      headers: { Accept: "application/json", "Content-Type": "application/json; charset=utf-8", "Content-Encoding": "gzip" },
      routes: [
        { id: "preload-primary", endpoint: "https://reading.snssdk.com/novel/player/multi_video_model/preload/v1", method: "POST", evidence: "release-6.28" },
        { id: "preload-alternate", endpoint: "https://api5-normal-sinfonlineb.fqnovel.com/novel/player/multi_video_model/preload/v1", method: "POST", evidence: "release-6.28-compatibility" },
        { id: "video-tab", endpoint: "https://api5-normal-sinfonlineb.fqnovel.com/reading/bookapi/video_tab/multi_video_model/v1/", method: "GET", evidence: "upstream-7.7-compatibility" }
      ],
      body: {
        biz_param: {
          detail_page_version: 0,
          device_level: 2,
          disable_digg_stat: false,
          disable_video_relate_book: false,
          need_all_video_definition: true,
          need_mp4_align: false,
          use_os_player: false,
          use_server_dns: false,
          video_platform: 1024
        },
        dr_scene: "preload"
      },
      tabQuery: {
        video_id_type: "0",
        device_level: "1",
        need_all_video_definition: "1",
        need_mp4_align: "0",
        use_os_player: "0",
        video_platform: "1024",
        source: "0",
        from_video_id: ""
      },
      timeout: { totalMs: 28e3, modelTotalMs: 2e4, requestMs: 12e3, registrationMs: 8e3, minimumRouteMs: 1e3 },
      recovery: { maxNetworkRetries: 1, maxDeviceRefreshes: 1, retryDelayMs: 250, pacingMs: 1e3 }
    });
    var COMPAT_MODEL_DEVICE_LEVEL = 4;
    var UPSTREAM_PLAYBACK_PROFILE = freeze({
      id: "hongguo-app-74332-medusa377-upstream-v8.3",
      version: "2026-11-25.2",
      schema: 1,
      evidence: {
        repository: "jackotom/hongguo-drama",
        tag: "v8.3",
        commit: "f31d87437a77e9b1b3fa8dfd81c9cecee52296eb",
        date: "2026-11-25",
        scope: "source-only",
        mediaVerified: false,
        groupedRoute: {
          repository: "beilunyang/openhongguo",
          pullRequest: 17,
          commit: "068831a1a04ba6ae2f496fef07362f71bdca2d5b",
          scope: "source-only",
          mediaVerified: false
        }
      },
      app: {
        aid: "8662",
        app_name: "novelread",
        version_code: "74332",
        version_name: "7.4.3.32",
        channel: "vivo_8662_64",
        device_platform: "android",
        device_type: "PGT-AN10",
        os_version: "12",
        update_version_code: "74332"
      },
      userAgent: "okhttp/4.12.0",
      signature: { scheme: "helios-medusa-v5", medusaField21: 377 },
      headers: { Accept: "application/json", "Content-Type": "application/json; charset=utf-8", "Content-Encoding": "gzip" },
      routes: [
        { id: "upstream-grouped-b", endpoint: "https://api5-normal-sinfonlineb.fqnovel.com/novel/player/multi_video_model/v1/", method: "POST", kind: "player" },
        { id: "upstream-player-b", endpoint: "https://api5-normal-sinfonlineb.fqnovel.com/novel/player/multi_video_model/player/v1", method: "POST", kind: "player" },
        { id: "upstream-player-a", endpoint: "https://api5-normal-sinfonlinea.fqnovel.com/novel/player/multi_video_model/player/v1", method: "POST", kind: "player" },
        { id: "upstream-model-a", endpoint: "https://api5-normal-sinfonlinea.fqnovel.com/novel/player/video_model/v1/", method: "POST", kind: "model" },
        { id: "upstream-model-c", endpoint: "https://api5-normal-sinfonlinec.fqnovel.com/novel/player/video_model/v1/", method: "POST", kind: "model" }
      ],
      playerBody: {
        biz_param: {
          detail_page_version: 0,
          device_level: 1,
          disable_digg_stat: false,
          disable_video_relate_book: false,
          need_all_video_definition: true,
          need_mp4_align: false,
          use_os_player: false,
          use_server_dns: false,
          video_platform: 1024
        },
        dr_scene: "player"
      },
      modelBody: {
        biz_param: {
          detail_page_version: 0,
          device_level: 3,
          disable_digg_stat: false,
          from_video_id: "",
          need_all_video_definition: true,
          need_mp4_align: false,
          source: 9,
          use_os_player: false,
          use_server_dns: false,
          video_platform: 3
        }
      }
    });
    var VIDEO_MODEL_PROFILE = freeze({
      id: "hongguo-app-74732-video-model-v1",
      version: "2026-12-03.1",
      schema: 1,
      evidence: { document: "docs/playback-source-2026-12-03.md", date: "2026-12-03", scope: "source-and-media" },
      app: MODEL_PROFILE.app,
      userAgent: MODEL_PROFILE.userAgent,
      signature: MODEL_PROFILE.signature,
      headers: MODEL_PROFILE.headers,
      routes: [{
        id: "app-video-model",
        endpoint: "https://reading.snssdk.com/novel/player/video_model/v1/",
        method: "POST",
        kind: "video-model"
      }],
      body: {
        video_id_type: 0,
        device_level: 4,
        need_all_video_definition: true,
        need_mp4_align: false,
        use_os_player: false,
        video_platform: 1024,
        source: 4,
        from_video_id: ""
      },
      timeout: MODEL_PROFILE.timeout,
      recovery: MODEL_PROFILE.recovery
    });
    var signingProfiles = new Map([MODEL_PROFILE, UPSTREAM_PLAYBACK_PROFILE, VIDEO_MODEL_PROFILE].map((profile) => [profile.id, profile]));
    var routeProfiles = new Map([MODEL_PROFILE, UPSTREAM_PLAYBACK_PROFILE, VIDEO_MODEL_PROFILE].flatMap((profile) => profile.routes.map((route) => [route.id, profile])));
    function getPlaybackSigningProfile(profileId = MODEL_PROFILE.id) {
      const profile = typeof profileId === "string" ? signingProfiles.get(profileId) : void 0;
      if (!profile) throw new TypeError("Unknown bundled playback signing profile");
      return profile;
    }
    function getPlaybackRouteProfile(routeId) {
      const profile = typeof routeId === "string" ? routeProfiles.get(routeId) : void 0;
      if (!profile) throw new TypeError("Unknown bundled playback route");
      return profile;
    }
    var LEGACY_PLAYBACK = freeze({
      // The legacy request format is retained for reproducible protocol tests, never
      // selected live after the 6.28 rejection test. A separate V5 candidate can
      // share this endpoint without enabling the legacy format or signer.
      endpoint: "https://api5-normal-sinfonlineb.fqnovel.com/novel/player/multi_video_model/v1/",
      medusaField21: 312,
      argusField21: 738,
      baseDevice: {
        ac: "wifi",
        channel: "update_64",
        aid: "8662",
        app_name: "novelread",
        version_code: "71332",
        version_name: "7.1.3.32",
        device_platform: "android",
        os: "android",
        ssmix: "a",
        device_type: "25053RT47C",
        device_brand: "Redmi",
        language: "zh",
        os_api: "36",
        os_version: "16",
        manifest_version_code: "71332",
        resolution: "1280*2772",
        dpi: "520",
        update_version_code: "71332",
        host_abi: "arm64-v8a",
        dragon_device_type: "phone",
        pv_player: "71332",
        compliance_status: "0",
        need_personal_recommend: "1",
        player_so_load: "1",
        is_android_pad_screen: "0"
      },
      playbackDevice: { version_code: "74332", version_name: "7.4.3.32", manifest_version_code: "74332", update_version_code: "74332", pv_player: "74332" },
      mediaUserAgent: "com.phoenix.read/71532 (Linux; U; Android 9; SM-N9860; Build/PQ3A.190705.10241111;tt-ok/3.12.13.20)",
      videoUserAgent: "com.phoenix.read/71332 (Linux; U; Android 16; zh_CN; 25053RT47C; Build/BP2A.250605.031.A3; Cronet/TTNetVersion:04657795 2026-01-23 QuicVersion:c67e9834 2025-09-08)",
      searchUserAgent: "com.phoenix.read/72232 (Linux; U; Android 16; zh_CN; 25053RT47C; Build/BP2A.250605.031.A3)"
    });
    var DEVICE_REGISTRATION = freeze({
      endpoint: "https://log5-applog-lf.fqnovel.com/service/2/device_register/?tt_data=a&cronet_version=8d40f833_2026-03-03&ttnet_version=4.2.243.31-douyin&use_store_region_cookie=1",
      headers: {
        "User-Agent": LEGACY_PLAYBACK.searchUserAgent,
        Accept: "application/json",
        "Content-Type": "application/octet-stream;tt-data=a",
        "log-encode-type": "gzip",
        "x-ss-dp": "8662",
        "x-vc-bdturing-sdk-version": "4.0.3.cn",
        lc: "101",
        "sdk-version": "2",
        "passport-sdk-version": "5051452",
        "x-neptune": "-8|50:51:59:30:40:47:49:39"
      },
      profile: {
        display_name: "\u7EA2\u679C\u514D\u8D39\u77ED\u5267",
        update_version_code: 73932,
        manifest_version_code: 73932,
        app_version_minor: "7.3.9.32",
        aid: 8662,
        channel: "update_64",
        package: "com.phoenix.read",
        app_version: "7.3.9.32",
        version_code: 73932,
        sdk_version: "3.7.0-rc.34-fanqie-xiaoshuo",
        sdk_target_version: 29,
        git_hash: "3a88f4e",
        os: "Android",
        os_version: "16",
        os_api: 36,
        device_model: "25053RT47C",
        device_brand: "Redmi",
        device_manufacturer: "Redmi",
        cpu_abi: "arm64-v8a",
        release_build: "b5e187f",
        density_dpi: 520,
        display_density: "mdpi",
        resolution: "1280x2772",
        language: "zh",
        timezone: 8,
        access: "wifi",
        not_request_sender: 0,
        carrier: "CHINA MOBILE",
        mcc_mnc: "46000",
        rom: "eng.root.20231116.160340",
        rom_version: "W528JS release-keys",
        sig_hash: "56a962410c494bbaf0b58dba20cae56f",
        ipv6_list: [],
        region: "CN",
        tz_name: "Asia/Shanghai",
        tz_offset: 28800,
        sim_region: "cn",
        sim_serial_number: [],
        oaid_may_support: false,
        device_platform: "android",
        custom: { account_region_src: "fallback", account_region: "cn", host_bit: 64, dragon_device_type: "phone" },
        pre_installed_channel: "",
        is_system_app: 0,
        sdk_flavor: "china",
        guest_mode: 0
      },
      refreshCooldownMs: 6e4,
      failureCooldownMs: 1e4
    });
    function compatibleProfile(value) {
      return value?.schema === 1 && value?.signature?.scheme === "helios-medusa-v5" && value.signature.medusaField21 === 369 && value?.app?.version_code === "74732" && value.app.version_name === "7.4.7.32" && value.app.update_version_code === "74732" && value.app.manifest_version_code === "74732" && value.userAgent === MODEL_PROFILE.userAgent && value?.body?.dr_scene === "preload" && value?.body?.biz_param?.device_level === 2 && value?.headers && Object.keys(value.headers).length === Object.keys(MODEL_PROFILE.headers).length && Object.entries(MODEL_PROFILE.headers).every(([name, expected]) => value.headers[name] === expected) && value?.timeout && Object.values(value.timeout).every((timeout) => Number.isSafeInteger(timeout) && timeout > 0 && timeout <= 3e4) && Array.isArray(value.routes) && value.routes.length === 3 && value.routes.every((route, index) => route.id === MODEL_PROFILE.routes[index].id && route.endpoint === MODEL_PROFILE.routes[index].endpoint && route.method === MODEL_PROFILE.routes[index].method);
    }
    function createRequestProfileManager({ profiles = [MODEL_PROFILE], activeId = MODEL_PROFILE.id, lastVerifiedId = MODEL_PROFILE.id } = {}) {
      const registry = new Map(profiles.map((profile) => [profile.id, profile]));
      const baseline = registry.get(lastVerifiedId);
      if (!compatibleProfile(baseline)) throw new TypeError("A compatible, previously verified bundled profile is required");
      let active = baseline, lastVerified = baseline, fallbackCount = 0;
      let lastShapeFailureAt = 0, lastModelSuccessAt = 0;
      const stats = new Map([...MODEL_PROFILE.routes, ...UPSTREAM_PLAYBACK_PROFILE.routes, ...VIDEO_MODEL_PROFILE.routes].map((route) => [route.id, { requests: 0, succeeded: 0, failed: 0, lastError: "", lastElapsedMs: 0 }]));
      const select = (id) => {
        const candidate = registry.get(id);
        if (compatibleProfile(candidate)) active = candidate;
        else {
          active = lastVerified;
          fallbackCount++;
        }
        return active;
      };
      select(activeId);
      return {
        current: () => active,
        select,
        record({ routeId, code = "", elapsedMs = 0, modelValid = false, at = Date.now() } = {}) {
          const row = stats.get(routeId);
          if (!row) return;
          row.requests++;
          row.lastElapsedMs = Math.min(3e4, Math.max(0, Number(elapsedMs) || 0));
          row.lastError = [
            "EMPTY_RESPONSE",
            "INVALID_RESPONSE",
            "MISSING_MODEL",
            "BUSINESS_REJECTED",
            "ERR_CANCELED",
            "ERR_NETWORK",
            "DRM_UNSUPPORTED",
            "NO_COMPATIBLE_SOURCE",
            "QUALITY_UNAVAILABLE",
            "ETIMEDOUT",
            "ECONNABORTED",
            "ENOTFOUND",
            "EAI_AGAIN",
            "ECONNRESET",
            "ECONNREFUSED",
            "ENETUNREACH",
            "EPIPE",
            "DEVICE_IDENTITY_EXPIRED",
            "SIGNATURE_INVALID",
            "SECURITY_BLOCKED"
          ].includes(code) || /^HTTP_[345]\d{2}$/.test(code) ? code : code ? "UNKNOWN" : "";
          const activeRoute = active.routes.some((route) => route.id === routeId);
          if (modelValid) {
            row.succeeded++;
            if (activeRoute) {
              lastModelSuccessAt = at;
              lastVerified = active;
            }
          } else {
            row.failed++;
            if (activeRoute && ["INVALID_RESPONSE", "MISSING_MODEL"].includes(code)) {
              lastShapeFailureAt = at;
              if (active !== lastVerified) {
                active = lastVerified;
                fallbackCount++;
              }
            }
          }
        },
        status: () => ({
          id: active.id,
          version: active.version,
          appVersion: active.app.version_name,
          lastVerifiedId: lastVerified.id,
          historicalVerificationDate: active.evidence.date,
          state: lastModelSuccessAt ? "verified-this-process" : lastShapeFailureAt ? "incompatible-response" : "historically-verified",
          fallbackCount,
          lastShapeFailureAt,
          lastModelSuccessAt,
          routes: [...stats].map(([routeId, row]) => ({ routeId, ...row }))
        })
      };
    }
    var requestProfiles = createRequestProfileManager();
    var getPlaybackProfile = () => requestProfiles.current();
    var getPlaybackProfileStatus = () => requestProfiles.status();
    module.exports = {
      MODEL_PROFILE,
      UPSTREAM_PLAYBACK_PROFILE,
      VIDEO_MODEL_PROFILE,
      LEGACY_PLAYBACK,
      DEVICE_REGISTRATION,
      COMPAT_MODEL_DEVICE_LEVEL,
      createRequestProfileManager,
      getPlaybackSigningProfile,
      getPlaybackRouteProfile,
      getPlaybackProfile,
      getPlaybackProfileStatus,
      requestProfiles
    };
  }
});

// src/native-src/playback-v5.js
var require_playback_v5 = __commonJS({
  "src/native-src/playback-v5.js"(exports, module) {
    "use strict";
    var crypto = (init_crypto(), __toCommonJS(crypto_exports));
    var { gunzipSync: gunzipSync3 } = (init_zlib(), __toCommonJS(zlib_exports));
    var sm3 = require_sm3();
    var { getPlaybackSigningProfile } = require_playback_profiles();
    var PROCESS_NONCE = crypto.randomBytes(18).toString("base64url");
    var PROCESS_STARTED = Date.now();
    var DEVICE_TOKEN = PROCESS_NONCE.length === 25 && PROCESS_NONCE.startsWith("A") ? PROCESS_NONCE : `A${(PROCESS_NONCE + "AAAAAAAAAAAAAAAAAAAAAAAA").slice(0, 24)}`;
    var MAGIC = Buffer.from("2d4b4fca49750d433fb5ae2c226dcc56", "hex");
    var SIGN_KEY = Buffer.from("b23c2a470a20d105dc3f8c4438f8272ed46d6c89ffdcdedd5108698d26e9489d", "hex");
    var SBOX = Buffer.from("53290fe9e51f316f90f74a7e034d367784ab49237cd0135cdc632c322fd3be0e2624a417ecd9151a7ff64f60730a87f9445ec6ada2f865d22b696c4188f24c0df37b75510b939f6bc2fe6883e68bc8c722181ba0bdb08c9871b50c9a16b46eea8eed20ba4b8a14e0fcf1468dbbef05a93e5a9d7dcf06898635c1fd99f5de287a80c594daaab19b6279fbd75070cb52eb2555c456e39e7839853874e2f0013ac0b64742d8ca10e4b79c955de8b843ce4ed464a6a72ed508091c92e7b3eedd1e1dd12afac321618fa3d65f9167c982f43d66a53c6a1997585b346dbf9672ff37cdbc073b2dae11453304df00815476b2a13fccdb30b957a8acafe127400248591238922563e36406d37a24100b7902a028044e218453c2a399199c9d13dc40c55ba67e502273850ebdc1a2e2188b8f2d9e3cb909b8c46a2a9f4a6dd93007eafa65b7b3a881aa908cc74f0ad76bbbb58617c37012ca05a469fd44e62eecf1e4272ce860c0ae5eadf99b20d8f0234174006f3f110d7657d01645d4eff8f71471cbfe1cb2f52648727bf3c9de55153e031b4d61757db63dbf7782eeafe9018a8891362fb14759ac32bab03b349aeb5a377c5156be4c8dfbe13a684bda39cf836697c894545fe0f2491acea9fc6252f4ff1e0fe72bd2df6e67a7f635e5bcc6d1a5dd951d89960887a18eb40c785cdb1f80ed42299333ab98cdd67f316cd54346585dccd759fb722789b08807cc0fda293f7e5e1819bb0353517020b31d3d00374952bea2c421e862040a9ec892a05b266b7a0d0cc316f483b81af39715657ffe32ad8de0c13077646035236ee5363e5f900e9a7cf850a81cd9960b6df73317226f99eaa6fff15cec34acb98246639b918ab2851466a7cdfc4ad1b52c2ae95a58d3734e47ddd5b7560193f644ef9c408b7dee39b4d6aabf4de761e3252d4c7ba3843187745d55e6a5db05d42b45caed43c0c5d0b64bfa9d94a4a9d8f2f0e1a108dcfd288fd2bc1fc7bd675412138169cb09249875ba3b68cfb11180afae104fc9789571c6dfce02413886796ae21e3c488cc21b9f423a066c2eabf98e2fdeeb5776e4f5d09a515ba58cbbab3e37b09fd4f6d9244df80512e84cd7956be301cf64f1429d58577cc241f3a2c655144f81aaf95a4e108da894b38970561ae9002619fbbac91fa922ed202bfc62cb08e0de2a7f3631435f8b47c8a3c563b4db4071ce74c46da6fa696a9e282d1e825d663b93bfd56c48dce1884bb10fccea063929f746443fd830a4232e53da21a1f2d1bdfebc3a02c10a1b8ad31d04fd616590d272ac737e98eb33af60528716bee78ec0ee8699031177277d9cff32542c67caf5f44591681335ae0e178f3409a7803db83892dde5b9b7f0c750e24aef077badd678a09b850b84ec1597e4963cb5e675df1c0d6fb618496ecd76c35c798325590c2fb27a5e", "hex");
    var HASH_TABLE = [3954593711, 128638146, 3476129727, 3759225087, 1829502207, 1513137086, 3021657656, 873991864, 4063488879, 2980414668, 3435335111, 1204935505, 3579204574, 1890078625, 1464286226, 4151247496, 738688778, 3658336976, 4223168364, 4257533696, 1753874957, 3866543782, 2362848139, 440175886, 3437801579, 1792077067, 2689738519, 3698437251, 579197809, 3585400230, 1936688720, 1700802668, 1635574438, 3827515774, 172024131, 1414414386, 2296380202, 1902910176, 1279687304, 95566771, 3788552294, 3131301048, 2922607827, 3275233872, 386070363, 4268598120, 4038381384, 1309670328, 1923797261, 650459709, 4072464630, 3025499521, 1243971549, 2352054946, 2869640070, 1029569300, 1326462516, 3548074711, 1146027798, 3943314385, 1822977902, 2640807, 137919738, 1605596550];
    var md52 = (value) => crypto.createHash("md5").update(value).digest();
    var random32 = () => crypto.randomBytes(4).readUInt32LE();
    function randomRange(min, max2) {
      const span = max2 - min + 1;
      if (!Number.isSafeInteger(min) || !Number.isSafeInteger(max2) || span <= 0 || span > 4294967296) {
        throw new RangeError("randomRange: invalid bounds");
      }
      const limit = 4294967296 - 4294967296 % span;
      let value = random32();
      while (value >= limit) value = random32();
      return min + value % span;
    }
    var rol32 = (value, count) => (value << (count & 31) | value >>> (32 - count & 31)) >>> 0;
    var ror32 = (value, count) => rol32(value, -count);
    var u64 = (value) => BigInt.asUintN(64, value);
    var ror64 = (value, count) => u64(value >> BigInt(count) | value << BigInt(64 - count));
    function le32(value) {
      const out = Buffer.alloc(4);
      out.writeUInt32LE(value >>> 0);
      return out;
    }
    function xor(a, b) {
      return Buffer.from(a.map((value, i2) => value ^ b[i2]));
    }
    function varint(value) {
      let n = BigInt(value);
      const out = [];
      while (n > 127n) {
        out.push(Number(n & 127n) | 128);
        n >>= 7n;
      }
      out.push(Number(n));
      return Buffer.from(out);
    }
    function proto(fields) {
      return Buffer.concat(fields.map(([tag, value, type]) => {
        if (type === "sint") {
          const n = BigInt(value);
          return Buffer.concat([varint(tag * 8), varint(n < 0n ? -n * 2n - 1n : n * 2n)]);
        }
        if (type === "float") {
          const out = Buffer.alloc(4);
          out.writeFloatLE(Number(value));
          return Buffer.concat([varint(tag * 8 + 5), out]);
        }
        const bytes = Buffer.isBuffer(value) ? value : Buffer.from(value);
        return bytes.length ? Buffer.concat([varint(tag * 8 + 2), varint(bytes.length), bytes]) : Buffer.alloc(0);
      }));
    }
    function getIv(initial, bytes) {
      let value = initial;
      for (let i2 = 0; i2 < bytes.length; i2++) value = (i2 & 1) === 0 ? value >>> 4 ^ value ^ value << 6 ^ bytes[i2] : ~(value >>> 7 ^ value ^ (bytes[i2] | value << 12));
      return value >>> 0;
    }
    function branch(query, body, ts) {
      return getIv(getIv(getIv(539167016, query), body), le32(ts)) & 15;
    }
    function sumMd5(bytes) {
      let check = 539100192;
      for (let i2 = 0; i2 < 12; i2++) {
        const temp = check >>> ((i2 & 1) === 0 ? 3 : 5) ^ check;
        check = ((i2 & 1) === 0 ? bytes[i2] ^ check << 7 : ~(bytes[i2] | check << 11)) ^ temp;
      }
      return ((check | 4) ^ 16777216) >>> 0;
    }
    function hashF13(query, body, ts) {
      if (branch(query, body, ts) !== 12) throw new Error("Unsupported v5 hash branch");
      const seed = 2638911426, count = seed + ts >>> 0;
      const table = HASH_TABLE.map((value) => ror32(value, count + 1));
      const shift = count + 2 & 7;
      const pad = Buffer.from([250, 69, 97, 215].map((value) => (value | value << 8) >>> shift & 255));
      const data = Buffer.concat([query, body, le32(ts), pad, Buffer.from("00000000000001a0", "hex")]);
      const schedule = [];
      for (let i2 = 0; i2 < data.length; i2 += 4) schedule.push(data.readUInt32BE(i2));
      for (let i2 = 0; i2 < 112; i2++) {
        const x2 = schedule[i2 + 1], y = schedule[i2 + 14];
        schedule.push(schedule[i2] + schedule[i2 + 9] + (rol32(x2, 14) ^ rol32(x2, 25) ^ x2 >>> 3) + (rol32(y, 13) ^ rol32(y, 15) ^ y >>> 10) >>> 0);
      }
      const initial = [2059030472, 1729520903, 1677982208, 873419055, 984304912, 3005047866, 2874125293, 2152413264].map((value) => ror32(value, count));
      const state = initial.slice();
      for (let i2 = 0; i2 < 96; i2++) {
        const base = seed + i2;
        const n1 = (state[4] ^ state[0]) & state[1] ^ state[4];
        const n2 = rol32(state[1], 26) ^ rol32(state[1], 21) ^ rol32(state[1], 7);
        const n4 = schedule[base & 127] + n1 + n2 + table[base & 63] + state[6] >>> 0;
        const n5 = rol32(state[3], 30) ^ rol32(state[3], 19) ^ rol32(state[3], 10);
        const n6 = state[3] & state[5] | (state[3] | state[5]) & state[2];
        const old = state[7];
        state.unshift(state.pop());
        state[7] = n5 + n6 + n4 >>> 0;
        state[0] = old + n4 >>> 0;
      }
      const output = Buffer.alloc(32);
      for (let i2 = 0; i2 < 8; i2++) output.writeUInt32BE(state[i2] + initial[i2] >>> 0, i2 * 4);
      const folded = xor(output.subarray(0, 16), output.subarray(16));
      return Buffer.concat([folded, le32(sumMd5(folded) | 32)]);
    }
    var CarrierV5 = class {
      constructor(key, ts) {
        const word = ts & 3;
        this.box = SBOX.subarray(word * 256, (word + 1) * 256);
        this.con = [[2, 0, 3, 1], [1, 3, 2, 0], [3, 2, 1, 0], [2, 3, 1, 0]][word];
        this.order = [
          [0, 9, 14, 15, 4, 13, 2, 7, 8, 1, 6, 3, 12, 5, 10, 11],
          [0, 9, 14, 11, 4, 13, 2, 3, 8, 1, 6, 15, 12, 5, 10, 7],
          [0, 9, 14, 3, 4, 13, 2, 15, 8, 1, 6, 11, 12, 5, 10, 7],
          [0, 9, 14, 15, 4, 13, 2, 3, 8, 1, 6, 11, 12, 5, 10, 7]
        ][word];
        const initial = [3149258354, 3563294043, 2460350267, 2314772937][word];
        const expanded = Buffer.concat([xor(Buffer.concat(Array.from({ length: 4 }, () => le32(initial))), key), Buffer.alloc(32)]);
        let rounds = 8;
        for (let i2 = 4; i2 < 12; i2++) {
          const at = 4 * (i2 - 1);
          let a = expanded[at], b = expanded[at + 1], c = expanded[at + 2], d = expanded[at + 3];
          if ((i2 & 3) === 0) {
            const temp = (initial >> (rounds & 24) ^ this.box[b]) & 255;
            b = this.box[c];
            c = this.box[d];
            d = this.box[a];
            a = temp;
          }
          rounds += 2;
          expanded[at + 4] = a ^ expanded[at - 12];
          expanded[at + 5] = b ^ expanded[at - 11];
          expanded[at + 6] = c ^ expanded[at - 10];
          expanded[at + 7] = d ^ expanded[at - 9];
        }
        this.keys = Array.from({ length: 12 }, (_, i2) => expanded.subarray(i2 * 4, i2 * 4 + 4));
      }
      block(value) {
        let rows = Array.from({ length: 4 }, (_, i2) => Array.from(value.subarray(i2 * 4, i2 * 4 + 4)));
        const add2 = (offset) => {
          for (let i2 = 0; i2 < 4; i2++) for (let j = 0; j < 4; j++) rows[i2][j] ^= this.keys[offset + i2][this.con[j]];
        };
        add2(0);
        for (let round = 1; round <= 2; round++) {
          const before = rows.map((row) => row.map((value2) => this.box[value2]));
          const flat = this.con.flatMap((i2) => before[i2]);
          rows = Array.from({ length: 4 }, (_, i2) => this.order.slice(i2 * 4, i2 * 4 + 4).map((at) => flat[at]));
          if (round === 1) {
            rows = rows.map((row) => this.con.map((at) => row[at]));
            const xt = (x2) => (x2 << 1 ^ (x2 & 128 ? 27 : 0)) & 255;
            for (let i2 = 0; i2 < 4; i2++) {
              const t = rows[0][i2] ^ rows[1][i2] ^ rows[2][i2] ^ rows[3][i2], u = rows[0][i2];
              rows[0][i2] ^= t ^ xt(rows[0][i2] ^ rows[1][i2]);
              rows[1][i2] ^= t ^ xt(rows[1][i2] ^ rows[2][i2]);
              rows[2][i2] ^= t ^ xt(rows[2][i2] ^ rows[3][i2]);
              rows[3][i2] ^= t ^ xt(rows[3][i2] ^ u);
            }
          }
          add2(round * 4);
        }
        for (let i2 = 0; i2 < 4; i2++) for (let j = 0; j < 4; j++) rows[i2][j] ^= this.keys[4 + i2][j];
        return Buffer.from(rows.flat());
      }
      encrypt(source, iv) {
        if (source.length < 248) throw new RangeError("V5 carrier requires at least 248 bytes");
        const wire = [6, 5, 3, 4, 2, 7, 1, 0], compact = [1, 7, 3, 6, 2, 0, 4, 5];
        const plaintext = Buffer.alloc(32);
        for (let i2 = 0; i2 < 31; i2++) for (let j = 0; j < 8; j++) {
          plaintext[i2] |= (source[i2 * 8 + j] >>> wire[j] & 1) << compact[j];
        }
        plaintext[31] = 1;
        const first = this.block(xor(plaintext.subarray(0, 16), iv));
        const key = Buffer.concat([first, this.block(xor(plaintext.subarray(16), first))]);
        const output = Buffer.from(source);
        for (let i2 = 0; i2 < 31; i2++) for (let j = 0; j < 8; j++) {
          const at = i2 * 8 + j;
          output[at] = output[at] & ~(1 << wire[j]) | (key[i2] >>> compact[j] & 1) << wire[j];
        }
        return Buffer.concat([key.subarray(31), output]);
      }
    };
    function xmxor(data, key) {
      const encoded = Buffer.alloc(data.length);
      for (let i2 = 0; i2 < data.length; i2++) {
        const at = i2 * 4 & 28, d0 = key[at], d1 = key[at + 1];
        let value = ~(((data[i2] << 4 | data[i2] >>> 4) & 255) + d0) ^ d1;
        value = ((value & 255) << 3 | (value & 255) >>> 5) & 255;
        encoded[data.length - i2 - 1] = ~(value + d1 & 255 ^ d0) & 255;
      }
      const last = encoded.at(-1) ^ encoded.at(-2), first = encoded[0];
      encoded[0] = ~last + first & 255;
      encoded[1] = (encoded[0] ^ encoded.at(-1) ^ 254) + encoded[1] & 255;
      encoded[2] = encoded[2] + (last - first ^ (encoded[1] << 3 | encoded[1] >>> 5) & 255 ^ 2) & 255;
      for (let i2 = 0; i2 < encoded.length - 4; i2++) {
        const temp = (encoded[i2 + 2] << 3 | encoded[i2 + 2] >>> 5) & 255 ^ encoded[i2 + 1] ^ i2 + 3;
        encoded[i2 + 3] = ~temp + encoded[i2 + 3] & 255;
      }
      encoded[encoded.length - 1] ^= encoded.at(-2);
      let sum = 0;
      for (let i2 = 1; i2 < encoded.length; i2++) sum += encoded[i2];
      encoded[0] = (encoded[0] ^ encoded[1]) + sum & 255;
      return encoded;
    }
    function medusa(query, f13, ts, who, signingProfile) {
      const flags = Buffer.alloc(8);
      const brand = who.device_brand || "HONOR";
      const envLaunch = randomRange(100, 120);
      const envPid = randomRange(10001, 12e3);
      const device = proto([
        [1, 1, "sint"],
        [2, 2, "sint"],
        [3, "8662"],
        [4, who.device_id],
        [5, DEVICE_TOKEN],
        [6, "!noperm!"],
        [7, -888888, "sint"],
        [8, -888888, "sint"],
        [9, 3, "sint"],
        [10, -888888, "sint"],
        [11, "!notset!"],
        [12, "Asia/Shanghai,8"],
        [13, "zh_CN"],
        [14, 4, "sint"],
        [16, 0, "float"],
        [17, 0, "float"],
        [18, 0, "float"],
        [19, 0, "float"],
        [20, 0, "float"],
        [21, 0, "float"],
        [22, who.os_version],
        [23, 41, "sint"],
        [24, 36, "sint"],
        [25, PROCESS_STARTED, "sint"],
        [26, PROCESS_STARTED, "sint"],
        [27, PROCESS_STARTED, "sint"],
        [28, Date.now(), "sint"],
        [29, -1, "sint"],
        [30, who.device_type],
        [31, brand],
        [32, who.device_type],
        [33, who.device_type],
        [34, brand],
        [35, brand],
        [36, brand],
        [38, 31, "sint"]
      ]);
      const env = proto([
        [1, envLaunch, "sint"],
        [2, 247235599, "sint"],
        [3, 247235596, "sint"],
        [5, 7, "sint"],
        [6, "v04.10.03.04-bugfix"],
        [7, envPid, "sint"],
        [8, who.channel],
        [12, device, "message"],
        [13, proto([[1, ts, "sint"], [2, -2, "sint"], [4, 200, "sint"]]), "message"],
        [14, who.version_name]
      ]);
      const message = proto([
        [1, MAGIC],
        [2, 5, "sint"],
        [3, random32(), "sint"],
        [4, "8662"],
        [5, who.device_id],
        [6, "646637794"],
        [7, who.version_name],
        [8, "v04.10.03-ml-android"],
        [9, 67764992, "sint"],
        [10, flags],
        [12, ts, "sint"],
        [13, f13],
        [14, query.subarray(0, 6)],
        [15, proto([[1, 305, "sint"], [2, 4, "sint"], [3, 694367, "sint"], [5, 1621072674, "sint"]])],
        [16, DEVICE_TOKEN],
        [17, ts, "sint"],
        [20, "none"],
        [21, signingProfile.signature.medusaField21, "sint"],
        [23, env],
        [24, '{"cmr":16777216,"cmr2":16777216,"un_h":11,"vpn":0,"kd":0,"dyn":"","do":1,"tk":true}']
      ]);
      const nonce = random32(), high = nonce >>> 16 & 255;
      const hash = sm3(Buffer.concat([SIGN_KEY, le32(nonce), SIGN_KEY]));
      const seed = le32(~((high << 11 | nonce >>> 24) ^ high >>> 5 ^ high));
      const transformed = Buffer.concat([flags, xmxor(message, hash)]).reverse();
      for (let i2 = 0; i2 < transformed.length; i2++) transformed[i2] ^= seed[~i2 & 3];
      const check = 402653185 | (query[0] & 63) << 14 | (f13[0] & 63) << 8;
      const packed = Buffer.concat([
        Buffer.from([202]),
        le32(random32()),
        le32(check),
        transformed,
        Buffer.from([nonce >>> 16, nonce >>> 24])
      ]);
      const encrypted = new CarrierV5(md52(SIGN_KEY.subarray(0, 16)), ts).encrypt(packed, md52(SIGN_KEY.subarray(16)));
      const prefix = Buffer.concat([le32(5), MAGIC]), time = le32(ts);
      for (let i2 = 0; i2 < prefix.length; i2++) prefix[i2] ^= time[i2 & 3];
      return Buffer.concat([prefix, Buffer.from([nonce, nonce >>> 8, 0, 1]), encrypted]).toString("base64");
    }
    function helios(ts) {
      const nonce = le32(random32());
      const ascii = Buffer.from(md52(Buffer.concat([nonce, Buffer.from("8662")])).toString("hex"));
      const words = Array.from({ length: 4 }, (_, i2) => ascii.readBigUInt64LE(i2 * 8));
      const table = [words[0]];
      let b0 = words.shift(), b8 = words.shift();
      for (let i2 = 0; i2 < 34; i2++) {
        let value = u64(ror64(b8, 8) + b0) ^ BigInt(i2);
        words.push(value);
        value = u64(value ^ ror64(b0, 61));
        table.push(value);
        b0 = value;
        b8 = words.shift();
      }
      const text = Buffer.from(`${ts}-646637794-8662`);
      const padding = 16 - text.length % 16;
      const data = Buffer.concat([text, Buffer.alloc(padding, padding)]), output = Buffer.alloc(data.length);
      for (let at = 0; at < data.length; at += 16) {
        let a = data.readBigUInt64LE(at), b = data.readBigUInt64LE(at + 8);
        for (let i2 = 0; i2 < 34; i2++) {
          b = u64(table[i2] ^ a + ror64(b, 8));
          a = u64(b ^ ror64(a, 61));
        }
        output.writeBigUInt64LE(a, at);
        output.writeBigUInt64LE(b, at + 8);
      }
      return Buffer.concat([nonce, output]).toString("base64");
    }
    function plainObject(value) {
      if (!value || typeof value !== "object") return false;
      const prototype = Object.getPrototypeOf(value);
      return prototype === null || Object.getPrototypeOf(prototype) === null;
    }
    function encode(value) {
      return encodeURIComponent(value).replace(/[!'()]/g, (ch) => `%${ch.charCodeAt(0).toString(16).toUpperCase()}`);
    }
    function validatedValues(values) {
      if (!plainObject(values) || Object.getOwnPropertySymbols(values).length) throw new TypeError("V5 values must be a plain string record");
      const result = /* @__PURE__ */ Object.create(null), entries = Object.entries(Object.getOwnPropertyDescriptors(values));
      if (entries.length > 128) throw new RangeError("Too many V5 query fields");
      for (const [key, descriptor] of entries) {
        const value = descriptor.value;
        if (!descriptor.enumerable || !Object.hasOwn(descriptor, "value") || !key || key.length > 128 || typeof value !== "string" || value.length > 8192 || /[\u0000-\u001f\u007f-\u009f]/.test(key + value)) {
          throw new TypeError("V5 query fields must be bounded strings without control characters or accessors");
        }
        try {
          encode(key);
          encode(value);
        } catch {
          throw new TypeError("V5 query fields must be valid Unicode");
        }
        result[key] = value;
      }
      for (const key of ["device_id", "iid"]) {
        if (!/^[1-9]\d{0,29}$/.test(result[key] || "")) throw new TypeError(`V5 ${key} must be a positive decimal string`);
      }
      for (const key of ["cdid", "version_name", "channel", "os_version", "device_type"]) {
        if (!result[key] || !result[key].trim() || result[key].length > 128) throw new TypeError(`V5 ${key} is required and must be bounded`);
      }
      if (result.aid !== void 0 && result.aid !== "8662") throw new TypeError("V5 aid must be 8662");
      return result;
    }
    function signPlaybackV5(input) {
      if (!plainObject(input)) throw new TypeError("V5 signing options are required");
      if (Object.hasOwn(input, "field21") || Object.hasOwn(input, "medusaField21")) {
        throw new TypeError("V5 signing accepts bundled profile IDs, not field21 overrides");
      }
      const { base, values, body, now = Date.now(), profileId } = input;
      const signingProfile = getPlaybackSigningProfile(profileId);
      if (typeof base !== "string" || base.length > 8192 || /[\s?#]/.test(base)) throw new TypeError("V5 base must be an HTTPS URL without query or fragment");
      let parsed;
      try {
        parsed = new URL(base);
      } catch {
        throw new TypeError("V5 base must be a valid HTTPS URL");
      }
      if (parsed.protocol !== "https:" || parsed.username || parsed.password || parsed.port && parsed.port !== "443") {
        throw new TypeError("V5 base must use HTTPS without credentials or a custom port");
      }
      if (!Number.isSafeInteger(now) || now < 0 || Math.floor(now / 1e3) > 2147483647) throw new RangeError("V5 now must be nonnegative integer milliseconds within signed timestamp range");
      const who = validatedValues(values);
      if (body !== null && !Buffer.isBuffer(body)) throw new TypeError("V5 body must be the original gzip Buffer or null");
      const hasBody = body !== null;
      if (hasBody && (body.length < 18 || body.length > 2 * 1024 * 1024 || body[0] !== 31 || body[1] !== 139 || body[2] !== 8)) {
        throw new TypeError("V5 body must be a bounded gzip Buffer");
      }
      if (hasBody) try {
        gunzipSync3(body, { maxOutputLength: 2 * 1024 * 1024 });
      } catch {
        throw new TypeError("V5 body must contain valid bounded gzip data");
      }
      const ts = Math.floor(now / 1e3), bodyHash = hasBody ? md52(body) : md52(Buffer.alloc(0));
      if (Object.hasOwn(who, "ts")) who.ts = String(ts);
      for (let offset = 0; offset < 1024; offset++) {
        const ticket = String(now + offset);
        const query = Object.entries({ ...who, _rticket: ticket }).map(([key, value]) => `${encode(key)}=${encode(value)}`).join("&");
        const queryHash = sm3(Buffer.from(query));
        if (branch(queryHash, bodyHash, ts) !== 12) continue;
        const f13 = hashF13(queryHash, bodyHash, ts);
        return { url: `${parsed.href}?${query}`, headers: {
          "x-khronos": String(ts),
          "x-helios": helios(ts),
          "x-medusa": medusa(queryHash, f13, ts, who, signingProfile),
          ...hasBody ? { "x-ss-stub": bodyHash.toString("hex").toUpperCase() } : {},
          "x-ss-req-ticket": ticket
        } };
      }
      throw new Error("Unable to select V5 playback signature branch within 1024 tickets");
    }
    module.exports = { signPlaybackV5, randomRange };
  }
});

// src/native-src/download-quality.js
var require_download_quality = __commonJS({
  "src/native-src/download-quality.js"(exports, module) {
    var DOWNLOAD_QUALITIES = ["auto", "1080p", "720p"];
    function normalizeDownloadQuality(value = "auto") {
      if (!DOWNLOAD_QUALITIES.includes(value)) throw new Error("\u4E0B\u8F7D\u6E05\u6670\u5EA6\u65E0\u6548\uFF0C\u8BF7\u9009\u62E9\u81EA\u52A8\u30011080p \u6216 720p");
      return value;
    }
    function meetsDownloadQuality({ width, height } = {}, quality = "auto") {
      quality = normalizeDownloadQuality(quality);
      if (quality === "auto") return true;
      const dimensions = [Number(width), Number(height)];
      return dimensions.every((value) => Number.isFinite(value) && value > 0) && Math.min(...dimensions) >= Number.parseInt(quality, 10);
    }
    module.exports = { normalizeDownloadQuality, meetsDownloadQuality };
  }
});

// src/native-src/cover-url.js
var require_cover_url = __commonJS({
  "src/native-src/cover-url.js"(exports, module) {
    function normalizeCoverUrl(value) {
      const raw = String(value || "").trim();
      const text = raw.startsWith("//") ? `https:${raw}` : raw;
      if (!/^https?:\/\//i.test(text)) return "";
      try {
        const url = new URL(text);
        const isHeic = /\.heic$/i.test(url.pathname);
        const isKnownHost = /(^|\.)(fqnovelpic\.com|byteimg\.com)$/i.test(url.hostname);
        const isNovelPic = isKnownHost && url.pathname.startsWith("/novel-pic/") && url.pathname.includes("~");
        const isSignedReadingHost = /-reading-sign\.fqnovelpic\.com$/i.test(url.hostname);
        if (isNovelPic && (isHeic || isSignedReadingHost)) {
          return `https://p3-novel.byteimg.com${url.pathname.split("~", 1)[0]}~tplv-shrink:640:0.image`;
        }
        if (isHeic) return "";
        return text;
      } catch (_) {
        return /\.heic(?:\?|$)/i.test(text) ? "" : text;
      }
    }
    module.exports = { normalizeCoverUrl };
  }
});

// node_modules/@capacitor/core/dist/index.cjs.js
var require_index_cjs = __commonJS({
  "node_modules/@capacitor/core/dist/index.cjs.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    var createCapacitorPlatforms = (win) => {
      const defaultPlatformMap = /* @__PURE__ */ new Map();
      defaultPlatformMap.set("web", { name: "web" });
      const capPlatforms = win.CapacitorPlatforms || {
        currentPlatform: { name: "web" },
        platforms: defaultPlatformMap
      };
      const addPlatform2 = (name, platform) => {
        capPlatforms.platforms.set(name, platform);
      };
      const setPlatform2 = (name) => {
        if (capPlatforms.platforms.has(name)) {
          capPlatforms.currentPlatform = capPlatforms.platforms.get(name);
        }
      };
      capPlatforms.addPlatform = addPlatform2;
      capPlatforms.setPlatform = setPlatform2;
      return capPlatforms;
    };
    var initPlatforms = (win) => win.CapacitorPlatforms = createCapacitorPlatforms(win);
    var CapacitorPlatforms = /* @__PURE__ */ initPlatforms(typeof globalThis !== "undefined" ? globalThis : typeof self !== "undefined" ? self : typeof window !== "undefined" ? window : typeof global !== "undefined" ? global : {});
    var addPlatform = CapacitorPlatforms.addPlatform;
    var setPlatform = CapacitorPlatforms.setPlatform;
    var legacyRegisterWebPlugin = (cap, webPlugin) => {
      var _a2;
      const config = webPlugin.config;
      const Plugins2 = cap.Plugins;
      if (!(config === null || config === void 0 ? void 0 : config.name)) {
        throw new Error(`Capacitor WebPlugin is using the deprecated "registerWebPlugin()" function, but without the config. Please use "registerPlugin()" instead to register this web plugin."`);
      }
      console.warn(`Capacitor plugin "${config.name}" is using the deprecated "registerWebPlugin()" function`);
      if (!Plugins2[config.name] || ((_a2 = config === null || config === void 0 ? void 0 : config.platforms) === null || _a2 === void 0 ? void 0 : _a2.includes(cap.getPlatform()))) {
        Plugins2[config.name] = webPlugin;
      }
    };
    exports.ExceptionCode = void 0;
    (function(ExceptionCode) {
      ExceptionCode["Unimplemented"] = "UNIMPLEMENTED";
      ExceptionCode["Unavailable"] = "UNAVAILABLE";
    })(exports.ExceptionCode || (exports.ExceptionCode = {}));
    var CapacitorException = class extends Error {
      constructor(message, code, data) {
        super(message);
        this.message = message;
        this.code = code;
        this.data = data;
      }
    };
    var getPlatformId = (win) => {
      var _a2, _b2;
      if (win === null || win === void 0 ? void 0 : win.androidBridge) {
        return "android";
      } else if ((_b2 = (_a2 = win === null || win === void 0 ? void 0 : win.webkit) === null || _a2 === void 0 ? void 0 : _a2.messageHandlers) === null || _b2 === void 0 ? void 0 : _b2.bridge) {
        return "ios";
      } else {
        return "web";
      }
    };
    var createCapacitor = (win) => {
      var _a2, _b2, _c, _d, _e;
      const capCustomPlatform = win.CapacitorCustomPlatform || null;
      const cap = win.Capacitor || {};
      const Plugins2 = cap.Plugins = cap.Plugins || {};
      const capPlatforms = win.CapacitorPlatforms;
      const defaultGetPlatform = () => {
        return capCustomPlatform !== null ? capCustomPlatform.name : getPlatformId(win);
      };
      const getPlatform = ((_a2 = capPlatforms === null || capPlatforms === void 0 ? void 0 : capPlatforms.currentPlatform) === null || _a2 === void 0 ? void 0 : _a2.getPlatform) || defaultGetPlatform;
      const defaultIsNativePlatform = () => getPlatform() !== "web";
      const isNativePlatform = ((_b2 = capPlatforms === null || capPlatforms === void 0 ? void 0 : capPlatforms.currentPlatform) === null || _b2 === void 0 ? void 0 : _b2.isNativePlatform) || defaultIsNativePlatform;
      const defaultIsPluginAvailable = (pluginName) => {
        const plugin = registeredPlugins.get(pluginName);
        if (plugin === null || plugin === void 0 ? void 0 : plugin.platforms.has(getPlatform())) {
          return true;
        }
        if (getPluginHeader(pluginName)) {
          return true;
        }
        return false;
      };
      const isPluginAvailable = ((_c = capPlatforms === null || capPlatforms === void 0 ? void 0 : capPlatforms.currentPlatform) === null || _c === void 0 ? void 0 : _c.isPluginAvailable) || defaultIsPluginAvailable;
      const defaultGetPluginHeader = (pluginName) => {
        var _a3;
        return (_a3 = cap.PluginHeaders) === null || _a3 === void 0 ? void 0 : _a3.find((h) => h.name === pluginName);
      };
      const getPluginHeader = ((_d = capPlatforms === null || capPlatforms === void 0 ? void 0 : capPlatforms.currentPlatform) === null || _d === void 0 ? void 0 : _d.getPluginHeader) || defaultGetPluginHeader;
      const handleError = (err2) => win.console.error(err2);
      const pluginMethodNoop = (_target, prop, pluginName) => {
        return Promise.reject(`${pluginName} does not have an implementation of "${prop}".`);
      };
      const registeredPlugins = /* @__PURE__ */ new Map();
      const defaultRegisterPlugin = (pluginName, jsImplementations = {}) => {
        const registeredPlugin = registeredPlugins.get(pluginName);
        if (registeredPlugin) {
          console.warn(`Capacitor plugin "${pluginName}" already registered. Cannot register plugins twice.`);
          return registeredPlugin.proxy;
        }
        const platform = getPlatform();
        const pluginHeader = getPluginHeader(pluginName);
        let jsImplementation;
        const loadPluginImplementation = async () => {
          if (!jsImplementation && platform in jsImplementations) {
            jsImplementation = typeof jsImplementations[platform] === "function" ? jsImplementation = await jsImplementations[platform]() : jsImplementation = jsImplementations[platform];
          } else if (capCustomPlatform !== null && !jsImplementation && "web" in jsImplementations) {
            jsImplementation = typeof jsImplementations["web"] === "function" ? jsImplementation = await jsImplementations["web"]() : jsImplementation = jsImplementations["web"];
          }
          return jsImplementation;
        };
        const createPluginMethod = (impl, prop) => {
          var _a3, _b3;
          if (pluginHeader) {
            const methodHeader = pluginHeader === null || pluginHeader === void 0 ? void 0 : pluginHeader.methods.find((m) => prop === m.name);
            if (methodHeader) {
              if (methodHeader.rtype === "promise") {
                return (options) => cap.nativePromise(pluginName, prop.toString(), options);
              } else {
                return (options, callback) => cap.nativeCallback(pluginName, prop.toString(), options, callback);
              }
            } else if (impl) {
              return (_a3 = impl[prop]) === null || _a3 === void 0 ? void 0 : _a3.bind(impl);
            }
          } else if (impl) {
            return (_b3 = impl[prop]) === null || _b3 === void 0 ? void 0 : _b3.bind(impl);
          } else {
            throw new CapacitorException(`"${pluginName}" plugin is not implemented on ${platform}`, exports.ExceptionCode.Unimplemented);
          }
        };
        const createPluginMethodWrapper = (prop) => {
          let remove;
          const wrapper = (...args) => {
            const p = loadPluginImplementation().then((impl) => {
              const fn = createPluginMethod(impl, prop);
              if (fn) {
                const p2 = fn(...args);
                remove = p2 === null || p2 === void 0 ? void 0 : p2.remove;
                return p2;
              } else {
                throw new CapacitorException(`"${pluginName}.${prop}()" is not implemented on ${platform}`, exports.ExceptionCode.Unimplemented);
              }
            });
            if (prop === "addListener") {
              p.remove = async () => remove();
            }
            return p;
          };
          wrapper.toString = () => `${prop.toString()}() { [capacitor code] }`;
          Object.defineProperty(wrapper, "name", {
            value: prop,
            writable: false,
            configurable: false
          });
          return wrapper;
        };
        const addListener = createPluginMethodWrapper("addListener");
        const removeListener = createPluginMethodWrapper("removeListener");
        const addListenerNative = (eventName, callback) => {
          const call = addListener({ eventName }, callback);
          const remove = async () => {
            const callbackId = await call;
            removeListener({
              eventName,
              callbackId
            }, callback);
          };
          const p = new Promise((resolve) => call.then(() => resolve({ remove })));
          p.remove = async () => {
            console.warn(`Using addListener() without 'await' is deprecated.`);
            await remove();
          };
          return p;
        };
        const proxy = new Proxy({}, {
          get(_, prop) {
            switch (prop) {
              // https://github.com/facebook/react/issues/20030
              case "$$typeof":
                return void 0;
              case "toJSON":
                return () => ({});
              case "addListener":
                return pluginHeader ? addListenerNative : addListener;
              case "removeListener":
                return removeListener;
              default:
                return createPluginMethodWrapper(prop);
            }
          }
        });
        Plugins2[pluginName] = proxy;
        registeredPlugins.set(pluginName, {
          name: pluginName,
          proxy,
          platforms: /* @__PURE__ */ new Set([
            ...Object.keys(jsImplementations),
            ...pluginHeader ? [platform] : []
          ])
        });
        return proxy;
      };
      const registerPlugin2 = ((_e = capPlatforms === null || capPlatforms === void 0 ? void 0 : capPlatforms.currentPlatform) === null || _e === void 0 ? void 0 : _e.registerPlugin) || defaultRegisterPlugin;
      if (!cap.convertFileSrc) {
        cap.convertFileSrc = (filePath) => filePath;
      }
      cap.getPlatform = getPlatform;
      cap.handleError = handleError;
      cap.isNativePlatform = isNativePlatform;
      cap.isPluginAvailable = isPluginAvailable;
      cap.pluginMethodNoop = pluginMethodNoop;
      cap.registerPlugin = registerPlugin2;
      cap.Exception = CapacitorException;
      cap.DEBUG = !!cap.DEBUG;
      cap.isLoggingEnabled = !!cap.isLoggingEnabled;
      cap.platform = cap.getPlatform();
      cap.isNative = cap.isNativePlatform();
      return cap;
    };
    var initCapacitorGlobal = (win) => win.Capacitor = createCapacitor(win);
    var Capacitor = /* @__PURE__ */ initCapacitorGlobal(typeof globalThis !== "undefined" ? globalThis : typeof self !== "undefined" ? self : typeof window !== "undefined" ? window : typeof global !== "undefined" ? global : {});
    var registerPlugin = Capacitor.registerPlugin;
    var Plugins = Capacitor.Plugins;
    var registerWebPlugin = (plugin) => legacyRegisterWebPlugin(Capacitor, plugin);
    var WebPlugin = class {
      constructor(config) {
        this.listeners = {};
        this.retainedEventArguments = {};
        this.windowListeners = {};
        if (config) {
          console.warn(`Capacitor WebPlugin "${config.name}" config object was deprecated in v3 and will be removed in v4.`);
          this.config = config;
        }
      }
      addListener(eventName, listenerFunc) {
        let firstListener = false;
        const listeners = this.listeners[eventName];
        if (!listeners) {
          this.listeners[eventName] = [];
          firstListener = true;
        }
        this.listeners[eventName].push(listenerFunc);
        const windowListener = this.windowListeners[eventName];
        if (windowListener && !windowListener.registered) {
          this.addWindowListener(windowListener);
        }
        if (firstListener) {
          this.sendRetainedArgumentsForEvent(eventName);
        }
        const remove = async () => this.removeListener(eventName, listenerFunc);
        const p = Promise.resolve({ remove });
        return p;
      }
      async removeAllListeners() {
        this.listeners = {};
        for (const listener in this.windowListeners) {
          this.removeWindowListener(this.windowListeners[listener]);
        }
        this.windowListeners = {};
      }
      notifyListeners(eventName, data, retainUntilConsumed) {
        const listeners = this.listeners[eventName];
        if (!listeners) {
          if (retainUntilConsumed) {
            let args = this.retainedEventArguments[eventName];
            if (!args) {
              args = [];
            }
            args.push(data);
            this.retainedEventArguments[eventName] = args;
          }
          return;
        }
        listeners.forEach((listener) => listener(data));
      }
      hasListeners(eventName) {
        return !!this.listeners[eventName].length;
      }
      registerWindowListener(windowEventName, pluginEventName) {
        this.windowListeners[pluginEventName] = {
          registered: false,
          windowEventName,
          pluginEventName,
          handler: (event) => {
            this.notifyListeners(pluginEventName, event);
          }
        };
      }
      unimplemented(msg = "not implemented") {
        return new Capacitor.Exception(msg, exports.ExceptionCode.Unimplemented);
      }
      unavailable(msg = "not available") {
        return new Capacitor.Exception(msg, exports.ExceptionCode.Unavailable);
      }
      async removeListener(eventName, listenerFunc) {
        const listeners = this.listeners[eventName];
        if (!listeners) {
          return;
        }
        const index = listeners.indexOf(listenerFunc);
        this.listeners[eventName].splice(index, 1);
        if (!this.listeners[eventName].length) {
          this.removeWindowListener(this.windowListeners[eventName]);
        }
      }
      addWindowListener(handle) {
        window.addEventListener(handle.windowEventName, handle.handler);
        handle.registered = true;
      }
      removeWindowListener(handle) {
        if (!handle) {
          return;
        }
        window.removeEventListener(handle.windowEventName, handle.handler);
        handle.registered = false;
      }
      sendRetainedArgumentsForEvent(eventName) {
        const args = this.retainedEventArguments[eventName];
        if (!args) {
          return;
        }
        delete this.retainedEventArguments[eventName];
        args.forEach((arg) => {
          this.notifyListeners(eventName, arg);
        });
      }
    };
    var WebView = /* @__PURE__ */ registerPlugin("WebView");
    var encode = (str) => encodeURIComponent(str).replace(/%(2[346B]|5E|60|7C)/g, decodeURIComponent).replace(/[()]/g, escape);
    var decode = (str) => str.replace(/(%[\dA-F]{2})+/gi, decodeURIComponent);
    var CapacitorCookiesPluginWeb = class extends WebPlugin {
      async getCookies() {
        const cookies = document.cookie;
        const cookieMap = {};
        cookies.split(";").forEach((cookie) => {
          if (cookie.length <= 0)
            return;
          let [key, value] = cookie.replace(/=/, "CAP_COOKIE").split("CAP_COOKIE");
          key = decode(key).trim();
          value = decode(value).trim();
          cookieMap[key] = value;
        });
        return cookieMap;
      }
      async setCookie(options) {
        try {
          const encodedKey = encode(options.key);
          const encodedValue = encode(options.value);
          const expires = `; expires=${(options.expires || "").replace("expires=", "")}`;
          const path = (options.path || "/").replace("path=", "");
          const domain = options.url != null && options.url.length > 0 ? `domain=${options.url}` : "";
          document.cookie = `${encodedKey}=${encodedValue || ""}${expires}; path=${path}; ${domain};`;
        } catch (error) {
          return Promise.reject(error);
        }
      }
      async deleteCookie(options) {
        try {
          document.cookie = `${options.key}=; Max-Age=0`;
        } catch (error) {
          return Promise.reject(error);
        }
      }
      async clearCookies() {
        try {
          const cookies = document.cookie.split(";") || [];
          for (const cookie of cookies) {
            document.cookie = cookie.replace(/^ +/, "").replace(/=.*/, `=;expires=${(/* @__PURE__ */ new Date()).toUTCString()};path=/`);
          }
        } catch (error) {
          return Promise.reject(error);
        }
      }
      async clearAllCookies() {
        try {
          await this.clearCookies();
        } catch (error) {
          return Promise.reject(error);
        }
      }
    };
    var CapacitorCookies = registerPlugin("CapacitorCookies", {
      web: () => new CapacitorCookiesPluginWeb()
    });
    var readBlobAsBase64 = async (blob) => new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const base64String = reader.result;
        resolve(base64String.indexOf(",") >= 0 ? base64String.split(",")[1] : base64String);
      };
      reader.onerror = (error) => reject(error);
      reader.readAsDataURL(blob);
    });
    var normalizeHttpHeaders = (headers = {}) => {
      const originalKeys = Object.keys(headers);
      const loweredKeys = Object.keys(headers).map((k) => k.toLocaleLowerCase());
      const normalized = loweredKeys.reduce((acc, key, index) => {
        acc[key] = headers[originalKeys[index]];
        return acc;
      }, {});
      return normalized;
    };
    var buildUrlParams = (params, shouldEncode = true) => {
      if (!params)
        return null;
      const output = Object.entries(params).reduce((accumulator, entry) => {
        const [key, value] = entry;
        let encodedValue;
        let item;
        if (Array.isArray(value)) {
          item = "";
          value.forEach((str) => {
            encodedValue = shouldEncode ? encodeURIComponent(str) : str;
            item += `${key}=${encodedValue}&`;
          });
          item.slice(0, -1);
        } else {
          encodedValue = shouldEncode ? encodeURIComponent(value) : value;
          item = `${key}=${encodedValue}`;
        }
        return `${accumulator}&${item}`;
      }, "");
      return output.substr(1);
    };
    var buildRequestInit = (options, extra = {}) => {
      const output = Object.assign({ method: options.method || "GET", headers: options.headers }, extra);
      const headers = normalizeHttpHeaders(options.headers);
      const type = headers["content-type"] || "";
      if (typeof options.data === "string") {
        output.body = options.data;
      } else if (type.includes("application/x-www-form-urlencoded")) {
        const params = new URLSearchParams();
        for (const [key, value] of Object.entries(options.data || {})) {
          params.set(key, value);
        }
        output.body = params.toString();
      } else if (type.includes("multipart/form-data") || options.data instanceof FormData) {
        const form = new FormData();
        if (options.data instanceof FormData) {
          options.data.forEach((value, key) => {
            form.append(key, value);
          });
        } else {
          for (const key of Object.keys(options.data)) {
            form.append(key, options.data[key]);
          }
        }
        output.body = form;
        const headers2 = new Headers(output.headers);
        headers2.delete("content-type");
        output.headers = headers2;
      } else if (type.includes("application/json") || typeof options.data === "object") {
        output.body = JSON.stringify(options.data);
      }
      return output;
    };
    var CapacitorHttpPluginWeb = class extends WebPlugin {
      /**
       * Perform an Http request given a set of options
       * @param options Options to build the HTTP request
       */
      async request(options) {
        const requestInit = buildRequestInit(options, options.webFetchExtra);
        const urlParams = buildUrlParams(options.params, options.shouldEncodeUrlParams);
        const url = urlParams ? `${options.url}?${urlParams}` : options.url;
        const response = await fetch(url, requestInit);
        const contentType = response.headers.get("content-type") || "";
        let { responseType = "text" } = response.ok ? options : {};
        if (contentType.includes("application/json")) {
          responseType = "json";
        }
        let data;
        let blob;
        switch (responseType) {
          case "arraybuffer":
          case "blob":
            blob = await response.blob();
            data = await readBlobAsBase64(blob);
            break;
          case "json":
            data = await response.json();
            break;
          case "document":
          case "text":
          default:
            data = await response.text();
        }
        const headers = {};
        response.headers.forEach((value, key) => {
          headers[key] = value;
        });
        return {
          data,
          headers,
          status: response.status,
          url: response.url
        };
      }
      /**
       * Perform an Http GET request given a set of options
       * @param options Options to build the HTTP request
       */
      async get(options) {
        return this.request(Object.assign(Object.assign({}, options), { method: "GET" }));
      }
      /**
       * Perform an Http POST request given a set of options
       * @param options Options to build the HTTP request
       */
      async post(options) {
        return this.request(Object.assign(Object.assign({}, options), { method: "POST" }));
      }
      /**
       * Perform an Http PUT request given a set of options
       * @param options Options to build the HTTP request
       */
      async put(options) {
        return this.request(Object.assign(Object.assign({}, options), { method: "PUT" }));
      }
      /**
       * Perform an Http PATCH request given a set of options
       * @param options Options to build the HTTP request
       */
      async patch(options) {
        return this.request(Object.assign(Object.assign({}, options), { method: "PATCH" }));
      }
      /**
       * Perform an Http DELETE request given a set of options
       * @param options Options to build the HTTP request
       */
      async delete(options) {
        return this.request(Object.assign(Object.assign({}, options), { method: "DELETE" }));
      }
    };
    var CapacitorHttp = registerPlugin("CapacitorHttp", {
      web: () => new CapacitorHttpPluginWeb()
    });
    exports.Capacitor = Capacitor;
    exports.CapacitorCookies = CapacitorCookies;
    exports.CapacitorException = CapacitorException;
    exports.CapacitorHttp = CapacitorHttp;
    exports.CapacitorPlatforms = CapacitorPlatforms;
    exports.Plugins = Plugins;
    exports.WebPlugin = WebPlugin;
    exports.WebView = WebView;
    exports.addPlatform = addPlatform;
    exports.buildRequestInit = buildRequestInit;
    exports.registerPlugin = registerPlugin;
    exports.registerWebPlugin = registerWebPlugin;
    exports.setPlatform = setPlatform;
  }
});

// src/shims/axios-shim.cjs
var require_axios_shim = __commonJS({
  "src/shims/axios-shim.cjs"(exports, module) {
    var { Capacitor, CapacitorHttp } = require_index_cjs();
    var isNative = Capacitor.isNativePlatform();
    function buildUrl(url, params) {
      if (!params || !Object.keys(params).length) return url;
      const u = new URL(url, "https://placeholder.local");
      for (const [k, v] of Object.entries(params)) if (v != null) u.searchParams.set(k, String(v));
      return u.toString();
    }
    function bytesToBase64(bytes) {
      let bin = "";
      for (let i2 = 0; i2 < bytes.length; i2++) bin += String.fromCharCode(bytes[i2]);
      return btoa(bin);
    }
    function base64ToBytes(b64) {
      const bin = atob(b64);
      const bytes = new Uint8Array(bin.length);
      for (let i2 = 0; i2 < bin.length; i2++) bytes[i2] = bin.charCodeAt(i2);
      return bytes;
    }
    async function request(config) {
      const method = (config.method || "get").toUpperCase();
      const url = buildUrl(config.url || "", config.params);
      const headers = Object.assign({}, config.headers || {});
      const rawData = config.data;
      const isBinary = rawData != null && (ArrayBuffer.isView(rawData) || rawData instanceof ArrayBuffer);
      let fetchBody;
      if (rawData == null) fetchBody = void 0;
      else if (typeof rawData === "string") fetchBody = rawData;
      else if (isBinary) fetchBody = rawData instanceof Uint8Array ? rawData : new Uint8Array(rawData);
      else if (/application\/x-www-form-urlencoded/i.test(headers["Content-Type"] || headers["content-type"] || "")) {
        fetchBody = Object.entries(rawData).map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join("&");
      } else fetchBody = JSON.stringify(rawData);
      const readTimeout = config.timeout || 3e4;
      let status = 200, raw = "", respHeaders = {}, finalUrl = url;
      if (globalThis.__AXIOS_DEBUG__) console.log("[ax]", method, url.slice(0, 70), "native", isNative, "binary", isBinary);
      if (config.webFetch) {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), readTimeout);
        try {
          const rawFetch = typeof window !== "undefined" && window.CapacitorWebFetch || typeof globalThis !== "undefined" && globalThis.CapacitorWebFetch || (typeof window !== "undefined" ? window.fetch.bind(window) : fetch);
          let res;
          try {
            res = await rawFetch(url, {
              method,
              headers,
              ...fetchBody !== void 0 ? { body: fetchBody } : {},
              signal: ctrl.signal,
              redirect: "follow"
            });
          } catch (e) {
            const safeHeaders = Object.assign({}, headers);
            delete safeHeaders["User-Agent"];
            delete safeHeaders["user-agent"];
            res = await rawFetch(url, {
              method,
              headers: safeHeaders,
              ...fetchBody !== void 0 ? { body: fetchBody } : {},
              signal: ctrl.signal,
              redirect: "follow"
            });
          }
          status = res.status;
          respHeaders = Object.fromEntries(res.headers.entries());
          finalUrl = res.url || url;
          if (config.responseType === "arraybuffer") raw = await res.arrayBuffer();
          else raw = await res.text();
        } finally {
          clearTimeout(timer);
        }
      } else if (isNative && typeof CapacitorHttp.request === "function") {
        const nativeHeaders = Object.assign({}, headers);
        let data2 = fetchBody;
        let dataType;
        if (isBinary) {
          data2 = bytesToBase64(fetchBody);
          dataType = "file";
          const ctKey = Object.keys(nativeHeaders).find((k) => k.toLowerCase() === "content-type");
          if (ctKey && /application\/json/i.test(nativeHeaders[ctKey])) {
            nativeHeaders[ctKey] = "application/octet-stream";
          }
        }
        const res = await CapacitorHttp.request({
          method,
          url,
          headers: nativeHeaders,
          ...data2 !== void 0 ? { data: data2 } : {},
          ...dataType ? { dataType } : {},
          readTimeout,
          connectTimeout: readTimeout,
          responseType: config.responseType === "arraybuffer" ? "arraybuffer" : "text",
          shouldEncodeUrlParams: false
        });
        status = res.status;
        respHeaders = res.headers || {};
        finalUrl = res.url || url;
        const ct = String(respHeaders["Content-Type"] || respHeaders["content-type"] || "");
        let d = res.data;
        if (config.responseType === "arraybuffer") {
          if (typeof d === "string") d = base64ToBytes(d).buffer;
          else if (d && d.buffer) d = d.buffer;
        } else if (typeof d !== "string") {
          d = d == null ? "" : JSON.stringify(d);
        }
        raw = d;
      } else {
        const ctrl = new AbortController();
        if (config.signal) {
          if (config.signal.aborted) ctrl.abort();
          else config.signal.addEventListener("abort", () => ctrl.abort(), { once: true });
        }
        const timer = setTimeout(() => ctrl.abort(), readTimeout);
        try {
          const res = await fetch(url, {
            method,
            headers,
            ...fetchBody !== void 0 ? { body: fetchBody } : {},
            signal: ctrl.signal,
            redirect: "follow"
          });
          status = res.status;
          respHeaders = Object.fromEntries(res.headers.entries());
          finalUrl = res.url || url;
          if (config.responseType === "arraybuffer") raw = await res.arrayBuffer();
          else raw = await res.text();
        } finally {
          clearTimeout(timer);
        }
      }
      const validate = config.validateStatus ? config.validateStatus(status) : status >= 200 && status < 300;
      if (!validate) {
        const err2 = new Error("Request failed with status code " + status);
        err2.response = { status, data: raw, headers: respHeaders, config };
        err2.config = config;
        throw err2;
      }
      let data = raw;
      const rt = config.responseType || "json";
      if (rt === "arraybuffer") {
        data = raw instanceof ArrayBuffer ? raw : raw && raw.buffer ? raw.buffer : raw;
      } else if (rt === "json" && !config.transformResponse) {
        try {
          data = JSON.parse(raw);
        } catch (_) {
          data = raw;
        }
      }
      if (Array.isArray(config.transformResponse)) {
        for (const fn of config.transformResponse) {
          try {
            data = fn(data);
          } catch (_) {
          }
        }
      }
      return { status, statusText: "", data, headers: respHeaders, config, request: {}, url: finalUrl };
    }
    function axios(config) {
      return request(config);
    }
    axios.request = request;
    axios.get = (url, config) => request(Object.assign({}, config || {}, { method: "GET", url }));
    axios.post = (url, data, config) => request(Object.assign({}, config || {}, { method: "POST", url, data }));
    axios.put = (url, data, config) => request(Object.assign({}, config || {}, { method: "PUT", url, data }));
    axios.defaults = { headers: {} };
    module.exports = axios;
  }
});

// src/native-src/app-source.js
var require_app_source = __commonJS({
  "src/native-src/app-source.js"(exports, module) {
    var crypto = (init_crypto(), __toCommonJS(crypto_exports));
    var { gzipSync: gzipSync3 } = (init_zlib(), __toCommonJS(zlib_exports));
    var { setTimeout: delay } = (init_timers(), __toCommonJS(timers_exports));
    var playbackDevice = require_playback_device();
    var sdkPlayback = (init_sdk_stub(), __toCommonJS(sdk_stub_exports));
    var sourcePolicy = require_source_policy();
    var { signPlayer } = require_playback_signature();
    var { signPlaybackV5 } = require_playback_v5();
    var { abortError, throwIfAborted, boundedSignal, networkFailure } = require_request_signal();
    var sm3 = require_sm3();
    var { normalizeDownloadQuality, meetsDownloadQuality } = require_download_quality();
    var { normalizeCoverUrl } = require_cover_url();
    var localId = () => String(1000000000000000n + BigInt("0x" + crypto.randomBytes(6).toString("hex")));
    var PROCESS_NONCE = crypto.randomBytes(18).toString("base64url");
    var PROCESS_STARTED = Date.now();
    var playbackQueue = Promise.resolve();
    var playbackReadyAt = 0;
    var playbackRejection = null;
    var playbackEmptyRounds = 0;
    var playbackIdentityResetAt = 0;
    var preferredPlaybackRoute = "";
    var preferredPlaybackPolicyRevision = 0;
    var playbackV8CooldownUntil = 0;
    var playbackV8Probe = null;
    var V8_EMPTY_COOLDOWN_MS = 8 * 1e3;
    var VIDEO_API = "https://api5-normal-sinfonlineb.fqnovel.com/novel/player/multi_video_model/v1/";
    var VIDEO_DETAIL_API = "https://api5-normal-sinfonlineb.fqnovel.com/novel/player/video_detail/v1/";
    var VIDEO_TAB_API = "https://api5-normal-sinfonlineb.fqnovel.com/reading/bookapi/video_tab/multi_video_model/v1/";
    var PLAYER_API = "https://api5-normal-sinfonlineb.fqnovel.com/novel/player/multi_video_model/player/v1";
    var PRELOAD_API = "https://reading.snssdk.com/novel/player/multi_video_model/preload/v1";
    var MODEL_APIS = [
      "https://api5-normal-sinfonlinea.fqnovel.com/novel/player/video_model/v1/",
      "https://api5-normal-sinfonlinec.fqnovel.com/novel/player/video_model/v1/"
    ];
    var SEARCH_API = "https://api5-normal-sinfonlinea.fqnovel.com/reading/bookapi/search/tab/v";
    var VIDEO_UA = "com.phoenix.read/71332 (Linux; U; Android 16; zh_CN; 25053RT47C; Build/BP2A.250605.031.A3; Cronet/TTNetVersion:04657795 2026-01-23 QuicVersion:c67e9834 2025-09-08)";
    var SEARCH_UA = "com.phoenix.read/72232 (Linux; U; Android 16; zh_CN; 25053RT47C; Build/BP2A.250605.031.A3)";
    var DEVICE = {
      ac: "wifi",
      channel: "update_64",
      aid: "8662",
      app_name: "novelread",
      version_code: "71332",
      version_name: "7.1.3.32",
      device_platform: "android",
      os: "android",
      ssmix: "a",
      device_type: "25053RT47C",
      device_brand: "Redmi",
      language: "zh",
      os_api: "36",
      os_version: "16",
      manifest_version_code: "71332",
      resolution: "1280*2772",
      dpi: "520",
      update_version_code: "71332",
      host_abi: "arm64-v8a",
      dragon_device_type: "phone",
      pv_player: "71332",
      compliance_status: "0",
      need_personal_recommend: "1",
      player_so_load: "1",
      is_android_pad_screen: "0"
    };
    var PLAYBACK_DEVICE = {
      ...DEVICE,
      version_code: "74732",
      version_name: "7.4.7.32",
      manifest_version_code: "74732",
      update_version_code: "74732",
      pv_player: "74732"
    };
    var PLAYBACK_UA = VIDEO_UA.replace(DEVICE.version_code, PLAYBACK_DEVICE.version_code);
    function beginPlaybackV8Probe() {
      if (Date.now() < playbackV8CooldownUntil) return { skip: true };
      if (playbackV8Probe) return { waiting: playbackV8Probe };
      let resolve;
      const promise = new Promise((done) => {
        resolve = done;
      });
      playbackV8Probe = promise;
      return {
        leader: true,
        settle(state) {
          if (playbackV8Probe === promise) playbackV8Probe = null;
          resolve(state);
        }
      };
    }
    function waitForPlaybackV8Probe(promise, signal) {
      if (!signal) return promise;
      throwIfAborted(signal);
      return new Promise((resolve, reject) => {
        const abort = () => {
          cleanup();
          reject(abortError(signal));
        };
        const cleanup = () => signal.removeEventListener("abort", abort);
        signal.addEventListener("abort", abort, { once: true });
        promise.then((value) => {
          cleanup();
          resolve(value);
        }, (error) => {
          cleanup();
          reject(error);
        });
        if (signal.aborted) abort();
      });
    }
    function str(value, fallback = "") {
      return String(value == null ? fallback : value).trim();
    }
    function cleanUrl(value) {
      return str(value).replace(/\\\//g, "/").replace(/\\u0026/g, "&").replace(/&amp;/g, "&");
    }
    function jsonBody(value) {
      try {
        return JSON.parse(value);
      } catch {
        return null;
      }
    }
    function pythonUrlEncode(values) {
      return Object.entries(values).map(([key, value]) => {
        const encode = (item) => encodeURIComponent(String(item == null ? "" : item)).replace(/[!'()]/g, (ch) => `%${ch.charCodeAt(0).toString(16).toUpperCase()}`);
        return `${encode(key)}=${encode(value)}`;
      }).join("&");
    }
    function mergeObject(base, extra) {
      return { ...base || {}, ...extra || {} };
    }
    function applyBodyOverrides(base, extra) {
      const result = JSON.parse(JSON.stringify(base || {}));
      for (const [path, value] of Object.entries(extra || {})) {
        const parts = path.split(".");
        let target = result;
        for (let i2 = 0; i2 < parts.length - 1; i2 += 1) {
          if (!target[parts[i2]] || typeof target[parts[i2]] !== "object" || Array.isArray(target[parts[i2]])) {
            target[parts[i2]] = {};
          }
          target = target[parts[i2]];
        }
        target[parts.at(-1)] = value;
      }
      return result;
    }
    function signedRoute(base, values, body, route = {}, { field21, method = "POST" } = {}) {
      const profile = mergeObject(values, route.values);
      const headers = mergeObject({}, route.headers);
      if ((route.auth || "v5") === "player") {
        const requestTicket = Date.now(), khronos = Math.floor(requestTicket / 1e3);
        const query = pythonUrlEncode({ ...profile, ts: String(khronos), _rticket: String(requestTicket) });
        const signature = signPlayer({ query, body, ts: khronos });
        return {
          url: `${route.url || base}?${query}`,
          body,
          method,
          headers: {
            "User-Agent": headers["user-agent"] || VIDEO_UA,
            Accept: headers.accept || "application/json; charset=utf-8,application/x-protobuf",
            "x-ss-req-ticket": signature["x-ss-req-ticket"],
            "sdk-version": "2",
            "x-xs-from-web": "0",
            "passport-sdk-version": "5051452",
            "x-ss-dp": String(profile.aid || "8662"),
            "x-khronos": signature["x-khronos"],
            "x-ladon": signature["x-ladon"],
            "x-argus": signature["x-argus"],
            "x-ss-stub": signature["x-ss-stub"],
            "Content-Type": "application/json; charset=UTF-8",
            ...body ? { "Content-Encoding": "gzip" } : {}
          }
        };
      }
      if (route.auth === "none") {
        const requestTicket = Date.now(), khronos = Math.floor(requestTicket / 1e3);
        const query = pythonUrlEncode({ ...profile, ts: String(khronos), _rticket: String(requestTicket) });
        return {
          url: `${route.url || base}${query ? `?${query}` : ""}`,
          body,
          method,
          headers: {
            "User-Agent": headers["user-agent"] || VIDEO_UA,
            Accept: headers.accept || "application/json",
            ...body ? { "Content-Type": "application/json; charset=UTF-8", "Content-Encoding": "gzip" } : {}
          }
        };
      }
      const signed = signPlaybackV5({
        base: route.url || base,
        values: profile,
        body,
        now: Date.now()
      });
      return {
        ...signed,
        body,
        method,
        headers: {
          ...signed.headers,
          "User-Agent": headers["user-agent"] || "okhttp/4.12.0",
          Accept: headers.accept || "application/json",
          ...body ? { "Content-Type": "application/json; charset=utf-8", "Content-Encoding": "gzip" } : {}
        }
      };
    }
    function md52(value) {
      return crypto.createHash("md5").update(value).digest("hex").toUpperCase();
    }
    function preserveLargeJsonIntegers(raw, fields) {
      const names = fields.map((field) => String(field).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|");
      const pattern = new RegExp(`("(?:${names})"\\s*:\\s*)(-?\\d{16,})(?=\\s*[,}\\]])`, "g");
      return raw.replace(pattern, '$1"$2"');
    }
    function u322(value) {
      return Number(value) >>> 0;
    }
    function rol32(value, count) {
      const n = count & 31;
      const x2 = u322(value);
      return u322(x2 << n | x2 >>> 32 - n);
    }
    function ror32(value, count) {
      const n = count & 31;
      const x2 = u322(value);
      return u322(x2 >>> n | x2 << 32 - n);
    }
    function ror64(value, count) {
      const n = BigInt(count) & 63n;
      const x2 = BigInt.asUintN(64, BigInt(value));
      return BigInt.asUintN(64, x2 >> n | x2 << 64n - n);
    }
    function le32(value) {
      const b = Buffer.alloc(4);
      b.writeUInt32LE(u322(value));
      return b;
    }
    function be32(value) {
      const b = Buffer.alloc(4);
      b.writeUInt32BE(u322(value));
      return b;
    }
    function zigzag(value) {
      const n = BigInt(value);
      return n < 0n ? -n * 2n - 1n : n * 2n;
    }
    function varint(value) {
      let n = BigInt(value);
      const out = [];
      while (n > 127n) {
        out.push(Number(n & 127n | 128n));
        n >>= 7n;
      }
      out.push(Number(n));
      return Buffer.from(out);
    }
    function protoField(tag, value, type = "string") {
      if (value === void 0 || value === null || value === "") return Buffer.alloc(0);
      if (type === "bytes" || type === "string" || type === "message") {
        const body = type === "bytes" ? Buffer.from(value) : type === "message" ? value : Buffer.from(String(value));
        return Buffer.concat([varint(BigInt(tag) << 3n | 2n), varint(body.length), body]);
      }
      if (type === "float") {
        const body = Buffer.alloc(4);
        body.writeFloatLE(Number(value));
        return Buffer.concat([varint(BigInt(tag) << 3n | 5n), body]);
      }
      return Buffer.concat([varint(BigInt(tag) << 3n), varint(type === "sint" ? zigzag(value) : value)]);
    }
    function proto(fields) {
      return Buffer.concat(fields.map(([tag, value, type]) => protoField(tag, value, type)));
    }
    function getIv(iv, data) {
      let value = u322(iv);
      for (let i2 = 0; i2 < data.length; i2 += 1) {
        if ((i2 & 1) === 0) value = u322(value >>> 4 ^ value ^ value << 6 ^ data[i2]);
        else value = u322(~(value >>> 7 ^ value ^ (data[i2] | value << 12)));
      }
      return value;
    }
    function sumMd5(data) {
      let check = 539100192;
      for (let i2 = 0; i2 < 12; i2 += 1) {
        const temp = (i2 & 1) === 0 ? check >>> 3 ^ check : check >>> 5 ^ check;
        check = (i2 & 1) === 0 ? data[i2] ^ check << 7 : data[i2] | check << 11;
        if ((i2 & 1) !== 0) check = ~check;
        check = u322(check ^ temp);
      }
      return u322((check | 4) ^ 16777216);
    }
    var BRANCH2_SV = [2813263392, 1900671446, 1206176263, 3920990055, 2478384350, 3323252981, 951050479, 2998644083, 3796124867, 2637884571, 3749394404, 3635506496, 4172034488, 1991878923, 836252654, 2503986788, 892704164, 1175044411, 915558408, 2355956005, 1576386935, 486274347, 2320476144, 290235230, 2173958532, 2054850355, 829076693, 1008783305, 2799191123, 974671884, 2039399546, 2544331560, 1724186518, 1366385731, 231930939, 3043585447, 3152755397, 1548997124, 3542485198, 1920580076, 4095250127, 4158100443, 858571921, 2876681749, 2615928615, 413143940, 1542060199, 1603315540, 968254400, 912735363, 2090005780, 2642253015, 3806910890, 1602133673, 2059224401, 1453196762, 1084380722, 1039509925, 3132325248, 1161987804, 1063079544, 64468829, 2986232567, 2779457187];
    var BRANCH2_ORDERS = Buffer.from("0f0704000908030a060b050d0e010c020f05080c0009020103070e060b0a0d04060500070c000a04080f010b0d09020e060b02050403080101070a000d0c090e0d070e0f0b0208030c0509010004060a0d0902060f0b0a040807000c0503010e0c090f07060f030e020d0405010b0a000c050a090e0802040407030f01060b000b0f0408020a0700090d06010e03050c0b060a0508020c03070f0e090d0001040906080f050800040a0b030d01020c0e090d0c0604070a03030f00080105020e01000d0f090a0b0e0402080703060c0501080a0c0f0905060b000304020e070d04080f000c0f0e0d0a01060207090503040205080d0b0a0606000e0f070c09030a08040f000b01060d0c0709030e05020a070b050f00020e0108030d0c0609040d070f08050f06040b0a0e0c090002030d0c020704010b0e0e08060f09050003", "hex");
    function md5V3Step(kind, a, b, c, d, m, shift, constant) {
      let f;
      if (kind === 0) f = b & c | ~b & d;
      else if (kind === 1) f = b & d | c & ~d;
      else if (kind === 2) f = b ^ c ^ d;
      else f = c ^ (b | ~d);
      return u322(b + rol32(u322(a + f + m + constant), shift));
    }
    function md5SumV3(message, countV2, orders, countV1) {
      const sv = BRANCH2_SV.map((value) => ror32(value, countV1));
      const start = [ror32(2044785403, countV2), ror32(3367314800, countV2), ror32(3955423437, countV2), ror32(2081443219, countV2)];
      const endCount = countV2 + 6 & 255;
      const end = [ror32(431900774, endCount), ror32(3898181300, endCount), ror32(3785044590, endCount), ror32(1909577684, endCount)];
      const m = [];
      for (let i2 = 0; i2 < 16; i2 += 1) m.push(message.readUInt32LE(i2 * 4));
      let [a, b, c, d] = start;
      const run = (kind, order, shifts, offset) => {
        for (let i2 = 0; i2 < 16; i2 += 1) {
          const phase = i2 & 3;
          const next = phase === 0 ? md5V3Step(kind, a, b, c, d, m[orders[offset + i2]], shifts[i2], sv[offset + i2]) : phase === 1 ? md5V3Step(kind, d, a, b, c, m[orders[offset + i2]], shifts[i2], sv[offset + i2]) : phase === 2 ? md5V3Step(kind, c, d, a, b, m[orders[offset + i2]], shifts[i2], sv[offset + i2]) : md5V3Step(kind, b, c, d, a, m[orders[offset + i2]], shifts[i2], sv[offset + i2]);
          if (phase === 0) a = next;
          else if (phase === 1) d = next;
          else if (phase === 2) c = next;
          else b = next;
        }
      };
      run(0, orders, [7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22], 0);
      run(1, orders, [5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20], 16);
      run(2, orders, [4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23], 32);
      run(3, orders, [6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21], 48);
      const ret = Buffer.alloc(16);
      ret.writeUInt32LE(u322(start[0] + a ^ end[0]), 0);
      ret.writeUInt32LE(u322(start[1] + b ^ end[1]), 4);
      ret.writeUInt32LE(u322(start[2] + c ^ end[2]), 8);
      ret.writeUInt32LE(u322(start[3] + d ^ end[3]), 12);
      return Buffer.concat([ret, le32(sumMd5(ret))]);
    }
    function branch2F13(iv, querySm3, bodyMd5, tsBytes, khronos) {
      const v = (iv & 13) * 86;
      const ivV0 = (v >>> 15 & 255) + (v >>> 8 & 255);
      const n1 = [2306929307, 3948190847, 2961647323, 3557602790, 3908393444][ivV0];
      const countV1 = n1 + khronos + 1 & 255;
      const countV2 = u322(n1 + khronos);
      const shift = countV2 + 5 & 7;
      const seed = [132, 150, 119, 157, 212, 21, 11, 248];
      const pad = Buffer.from(seed.map((value) => (value | value << 8) >> shift & 255));
      const input = Buffer.concat([querySm3, bodyMd5, tsBytes, pad, Buffer.from("a0010000", "hex")]);
      return md5SumV3(input, countV2, BRANCH2_ORDERS.subarray(ivV0 << 6, ivV0 + 1 << 6), countV1);
    }
    function bxor(a, b) {
      const out = Buffer.alloc(Math.min(a.length, b.length));
      for (let i2 = 0; i2 < out.length; i2 += 1) out[i2] = a[i2] ^ b[i2];
      return out;
    }
    function hashF13(querySm3, bodyMd5, tsBytes, khronos) {
      const iv = getIv(getIv(getIv(539167016, querySm3), bodyMd5), tsBytes);
      const low = iv & 15;
      const ivV0 = low * 171 >> 9;
      const branch = low - ivV0 * 3;
      if (branch === 2) return branch2F13(iv, querySm3, bodyMd5, tsBytes, khronos);
      if (branch !== 0) return Buffer.concat([querySm3.subarray(0, 16), bodyMd5, le32(sumMd5(Buffer.concat([querySm3, bodyMd5])))]);
      const ivV1List = [3299313024, 3015769401, 3314308742, 3383376807, 4121406962, 2520526545];
      const ivV1 = ivV1List[ivV0];
      const countV1 = ivV1 + khronos + 1 & 255;
      const countV2 = u322(ivV1 + khronos);
      const tt02 = [3954593711, 128638146, 3476129727, 3759225087, 1829502207, 1513137086, 3021657656, 873991864, 4063488879, 2980414668, 3435335111, 1204935505, 3579204574, 1890078625, 1464286226, 4151247496, 738688778, 3658336976, 4223168364, 4257533696, 1753874957, 3866543782, 2362848139, 440175886, 3437801579, 1792077067, 2689738519, 3698437251, 579197809, 3585400230, 1936688720, 1700802668, 1635574438, 3827515774, 172024131, 1414414386, 2296380202, 1902910176, 1279687304, 95566771, 3788552294, 3131301048, 2922607827, 3275233872, 386070363, 4268598120, 4038381384, 1309670328, 1923797261, 650459709, 4072464630, 3025499521, 1243971549, 2352054946, 2869640070, 1029569300, 1326462516, 3548074711, 1146027798, 3943314385, 1822977902, 2640807, 137919738, 1605596550];
      const tt = tt02.map((value) => ror32(value, countV1));
      const n0 = countV2 + 2 & 7;
      const seed = [250, 69, 97, 215];
      const pad = Buffer.from(seed.map((value) => (value | value << 8) >> n0 & 255));
      const data = Buffer.concat([querySm3, bodyMd5, tsBytes, pad, Buffer.from("00000000000001a0", "hex")]);
      const di = [];
      for (let i2 = 0; i2 < data.length; i2 += 4) di.push(data.readUInt32BE(i2));
      let di0 = di[0];
      for (let i2 = 0; i2 < 112; i2 += 1) {
        const di1 = di[i2 + 1];
        const di14 = di[i2 + 14];
        const r1 = rol32(di1, 14) ^ rol32(di1, 25) ^ di1 >>> 3;
        const r2 = rol32(di14, 13) ^ rol32(di14, 15) ^ di14 >>> 10;
        di.push(u322(di0 + di[i2 + 9] + r1 + r2));
        di0 = di1;
      }
      const init = [2059030472, 1729520903, 1677982208, 873419055, 984304912, 3005047866, 2874125293, 2152413264].map((v) => ror32(v, countV2 & 31));
      const chosen = [[101, 5, 7, 6, 3, 2, 1, 0, 5, 4, 3], [96, 0, 6, 7, 5, 3, 2, 1, 5, 4, 4], [96, 7, 6, 2, 1, 4, 0, 5, 4, 3, 5], [99, 3, 6, 2, 4, 5, 1, 0, 0, 7, 6], [96, 0, 5, 6, 7, 3, 1, 2, 5, 4, 4], [100, 2, 0, 3, 5, 4, 6, 7, 2, 1, 5]][ivV0];
      let d = init.slice();
      for (let i2 = 0; i2 < chosen[0]; i2 += 1) {
        const base = ivV1 + i2;
        const n0v = di[base & 127];
        const n1 = (d[chosen[3]] ^ d[chosen[4]]) & d[chosen[1]] ^ d[chosen[3]];
        const n2 = rol32(d[chosen[1]], 26) ^ rol32(d[chosen[1]], 21) ^ rol32(d[chosen[1]], 7);
        const n4 = u322(n0v + n1 + n2 + tt[base & 63] + d[chosen[5]]);
        const n5 = rol32(d[chosen[2]], 30) ^ rol32(d[chosen[2]], 19) ^ rol32(d[chosen[2]], 10);
        const n6 = d[chosen[2]] & d[chosen[6]] | (d[chosen[2]] | d[chosen[6]]) & d[chosen[7]];
        const n7 = u322(n5 + n6);
        const old = d[chosen[9]];
        d.unshift(d.pop());
        d[chosen[10]] = u322(n7 + n4);
        d[chosen[8]] = u322(old + n4);
      }
      const ret = Buffer.alloc(32);
      for (let i2 = 0; i2 < 8; i2 += 1) ret.writeUInt32BE(u322(d[i2] + init[i2]), i2 * 4);
      const folded = bxor(ret.subarray(0, 16), ret.subarray(16));
      folded.copy(ret, 0);
      return Buffer.concat([ret.subarray(0, 16), le32(sumMd5(ret.subarray(0, 16)))]);
    }
    function reverseBits(value) {
      let result = 0;
      for (let i2 = 0; i2 < 8; i2 += 1) result = result << 1 | value >> i2 & 1;
      return result;
    }
    function rc4Gorgon(data, key) {
      const s = Array.from({ length: 256 }, (_v, i3) => i3);
      let j = 0;
      for (let i3 = 0; i3 < 256; i3 += 1) {
        j = j + s[i3] + key[i3 % key.length] & 255;
        s[i3] = s[j];
      }
      let i2 = 0;
      j = 0;
      return Buffer.from(data.map((value) => {
        i2 += 1;
        const x2 = s[i2];
        j += x2;
        const y = s[j & 255];
        s[i2] = y;
        return value ^ s[y + y & 255];
      }));
    }
    function xGorgon(query, body, timestamp, random) {
      const sdk = Buffer.alloc(4);
      sdk.writeUInt32LE(67503104);
      const input = Buffer.concat([crypto.createHash("md5").update(query).digest().subarray(0, 4), body ? crypto.createHash("md5").update(body).digest().subarray(0, 4) : Buffer.alloc(4), Buffer.alloc(4), sdk, be32(timestamp)]);
      const key = [74, 64, 22, random >> 8 & 255, 71, 108, 1, random & 255];
      const out = rc4Gorgon([...input], key);
      for (let i2 = 0; i2 < out.length; i2 += 1) {
        let value = out[i2];
        value = (value >> 4 | value << 4) & 255;
        const next = i2 + 1 < out.length ? out[i2 + 1] : out[0];
        out[i2] = ~(reverseBits((next ^ value) & 255) ^ 20) & 255;
      }
      return Buffer.concat([Buffer.from("8404", "hex"), Buffer.from([random & 255, random >> 8 & 255, 64, 1]), out]).toString("hex");
    }
    function deviceProto(deviceId) {
      return proto([[1, 1, "sint"], [2, 2, "sint"], [3, "8662"], [4, deviceId], [5, PROCESS_NONCE], [6, "!noperm!"], [7, -888888, "sint"], [8, -888888, "sint"], [9, 3, "sint"], [10, -888888, "sint"], [11, "!notset!"], [12, "Asia/Shanghai,8"], [13, "zh_CN"], [14, 4, "sint"], [16, 0, "float"], [17, 0, "float"], [18, 0, "float"], [19, 0, "float"], [20, 0, "float"], [21, 0, "float"], [22, "16"], [23, 41, "sint"], [24, 36, "sint"], [25, PROCESS_STARTED, "sint"], [26, PROCESS_STARTED, "sint"], [27, PROCESS_STARTED, "sint"], [28, PROCESS_STARTED, "sint"], [29, -1, "sint"], [30, "25053RT47C"], [31, "Redmi"], [32, "25053RT47C"], [33, "25053RT47C"], [34, "Xiaomi"], [35, "Redmi"], [36, "Redmi"], [38, 31, "sint"]]);
    }
    var SBOX = Buffer.from("+n0Ia5xZs0sEXznQOEqRmQBnpiCf9U2Ccybu3xhmgzOAAxn72f6uqqmwUsYL83klTni0NqxdGieeiNu9PGPsSRXBMB/cuFbUbM3KCUPINaPvHvSW0vwOcnuUhNHqRVpiAj/TEoE0K91+5ijypUYTATsh9mE3KSoN7Yyvv51cuyR2D3XkU4nhmI2xmmVwT1RMWKtub4sjxAcRDLrPoKSO2AU9FLLadMPX577Wf95IFj6FkKFVt3dCIsmGUC4X+WQxLJvxbRxEaOPpqJOXyzJX6+Vxaq3AzMfF/WAdoi1Hp+JRaV56zgpBtpWP97mH4DoGEIq1+FvV8LyS/3wvwugbQOwb2r26mJEMsiuDQTRn+wrYdrVGBVlhI3WQhyrjUBVMrLF5667llUcEaPCGPVGLD8qO5LlO8hKCvA7V9+8oJc9bXelqVQLhM76T5/WtnT45JKji+hdX0HoNCDDWuKON/QeaxB5uImSX0h2wv0VmP2zd2yeApxHcpsVS+MC2yFwAc2B7oBkTqsk1SEvTpM2fmfMQREBUfin0Bh+iq6EvPPavhWI2IX9e3yAas7Tm/3KEj2UmlFp36kN4x0rMLBRrxuh0U/zUHM4xcAMYjJY4MonxOl/X+alpt2M3WMI7w3HLnpIBigtNiJu7T21v4P6lSd5WFgntnMEt7oF92XzRLkJbTcGmXepE/UVOG6E/0YnhfS+q26utWcuxzpooyeD2cDlK1/8w9d28VzsRjbLuALbmGlp8+d7EzS6Au7lMpZ+ECMZvQmzwJ+eLOpxR+2chdUExp8ogQyq3v9l68rX4jCwjg0+PYKAEEzcU4wHFY2ZcdIHfWL1okD3SszT0GZMyKdZJrg1L2AeerB4tC0C4crp2EHGo5FYdSP7lwkeR2ocmnR+Ia8CYviUJlzOjhRZef9xuVOn3qcjow3fQgivsAmKKkg4+sA8F8/GWeDiGNhg8JM8KtFPMYWWkx5TVFX5t73kiNRJqjlIGVXtGZFCV4gzt0xcDopuZ6xz8r9Rzafpf9ywev8jh8592gHFIqpStZPuJxmDDMrNN0uBE3V+oscdoIzTJbRJ/t+sVvqnReJOgDJKk10fjisJwqyZBmnmn2BSFj8BvVtCMEbkuPOKdzw7eA11GPs04Qw8zWtkaZWwiO/wwpojqN6K0jY5RnNZA7vn4hPSul+nKCkVnVwQvg1zVxcSCtqORmB9KrJaBbssbCQivGJVJfVTt+hYxOtq4ZvWl8f4QAQZ0zGPffCgl9s6yT4vlvIdpu4YhBwA25wtQWZsc6GJYGWHyvSdeuh3mmUI9DSq13Fsp8C1MU3tqc04/df9LoTUXVXI5INOw/e8C7Hd+5CvbkMEFnnrUUmskEw==", "base64");
    function xorBytes(a, b) {
      const out = Buffer.from(a);
      for (let i2 = 0; i2 < out.length; i2 += 1) out[i2] ^= b[i2 % b.length];
      return out;
    }
    function matrix(bytes) {
      return Array.from({ length: 4 }, (_v, i2) => Array.from(bytes.subarray(i2 * 4, i2 * 4 + 4)));
    }
    function flat(rows) {
      return Buffer.from(rows.flat());
    }
    function aesMix(rows) {
      for (let i2 = 0; i2 < 4; i2 += 1) {
        const t = rows[0][i2] ^ rows[1][i2] ^ rows[2][i2] ^ rows[3][i2];
        const u = rows[0][i2];
        const xt = (x2) => (x2 << 1 ^ (x2 & 128 ? 27 : 0)) & 255;
        rows[0][i2] ^= t ^ xt(rows[0][i2] ^ rows[1][i2]);
        rows[1][i2] ^= t ^ xt(rows[1][i2] ^ rows[2][i2]);
        rows[2][i2] ^= t ^ xt(rows[2][i2] ^ rows[3][i2]);
        rows[3][i2] ^= t ^ xt(rows[3][i2] ^ u);
      }
    }
    var AesV3 = class {
      constructor(key, khronos) {
        this.wordSize = khronos & 3;
        this.box = SBOX.subarray(this.wordSize * 256, (this.wordSize + 1) * 256);
        this.con = [[1, 0, 2, 3], [1, 3, 0, 2], [0, 1, 3, 2], [1, 0, 2, 3]][this.wordSize];
        this.con2 = [[1, 0, 2, 3], [2, 0, 3, 1], [0, 1, 3, 2], [1, 0, 2, 3]][this.wordSize];
        this.order = [[0, 9, 14, 11, 4, 13, 2, 7, 8, 1, 6, 15, 12, 5, 10, 3], [0, 9, 14, 15, 4, 13, 2, 7, 8, 1, 6, 3, 12, 5, 10, 11], [0, 9, 14, 7, 4, 13, 2, 11, 8, 1, 6, 3, 12, 5, 10, 15], [0, 9, 14, 11, 4, 13, 2, 7, 8, 1, 6, 15, 12, 5, 10, 3]][this.wordSize];
        const init = [3389152732, 2185086278, 3376547203, 3264750175][this.wordSize];
        const initial = Buffer.alloc(16);
        for (let i2 = 0; i2 < 4; i2 += 1) initial.writeUInt32LE(init, i2 * 4);
        const mk = xorBytes(initial, key);
        const expanded = Buffer.concat([mk, Buffer.alloc(32)]);
        let rounds = 8;
        for (let i2 = 4; i2 < 12; i2 += 1) {
          let at = 4 * (i2 - 1);
          let a = expanded[at], b = expanded[at + 1], c = expanded[at + 2], d = expanded[at + 3];
          if ((i2 & 3) === 0) {
            const t = (u322(init >> (rounds & 24)) ^ this.box[b]) & 255;
            b = this.box[c];
            c = this.box[d];
            d = this.box[a];
            a = t;
          }
          rounds += 2;
          expanded[at + 4] = a ^ expanded[at - 12];
          expanded[at + 5] = b ^ expanded[at - 11];
          expanded[at + 6] = c ^ expanded[at - 10];
          expanded[at + 7] = d ^ expanded[at - 9];
        }
        this.keys = Array.from({ length: 12 }, (_v, i2) => Array.from(expanded.subarray(i2 * 4, i2 * 4 + 4)));
      }
      add(rows, key) {
        for (let i2 = 0; i2 < 4; i2 += 1) for (let j = 0; j < 4; j += 1) rows[i2][j] ^= key[i2][j];
      }
      addCon(rows, keys) {
        for (let i2 = 0; i2 < 4; i2 += 1) for (let j = 0; j < 4; j += 1) rows[i2][j] ^= keys[i2][this.con2[j]];
      }
      sub(rows) {
        for (let i2 = 0; i2 < 4; i2 += 1) for (let j = 0; j < 4; j += 1) rows[i2][j] = this.box[rows[i2][j]];
        const old = rows.map((x2) => x2.slice());
        for (let i2 = 0; i2 < 4; i2 += 1) rows[i2] = old[this.con2[i2]];
      }
      shift(rows) {
        const b = flat(rows);
        for (let i2 = 0; i2 < 16; i2 += 1) rows[Math.floor(i2 / 4)][i2 % 4] = b[this.order[i2]];
      }
      shiftCon(rows) {
        const old = rows.map((x2) => x2.slice());
        for (let i2 = 0; i2 < 4; i2 += 1) rows[i2] = this.con2.map((x2) => old[i2][x2]);
      }
      block(value) {
        const rows = matrix(value);
        this.addCon(rows, this.keys.slice(0, 4));
        for (let i2 = 1; i2 < 3; i2 += 1) {
          this.sub(rows);
          this.shift(rows);
          if (i2 === 1) {
            this.shiftCon(rows);
            aesMix(rows);
          }
          this.addCon(rows, this.keys.slice(i2 * 4));
        }
        this.add(rows, this.keys.slice(4));
        return flat(rows);
      }
      encrypt(data, iv) {
        const source = Buffer.from(data);
        const plaintext = Buffer.alloc(32);
        for (let i2 = 0; i2 < 31; i2 += 1) {
          const at = i2 * 8;
          const n0 = source[at] >> 4 & 2;
          const n1 = n0 | source[at + 1] & 64;
          const n2 = n1 | source[at + 2] >> 2 & 1;
          const n3 = n2 | source[at + 3] << 3 & 128;
          const n4 = n3 | source[at + 4] >> 1 & 4;
          const n5 = n4 | source[at + 5] << 3 & 16;
          const n6 = n5 | source[at + 6] << 5 & 32;
          plaintext[i2] = n6 | source[at + 7] >> 4 & 8;
        }
        plaintext[31] = 1;
        const blocks = [];
        let previous = Buffer.from(iv);
        for (let i2 = 0; i2 < plaintext.length; i2 += 16) {
          const value = this.block(xorBytes(plaintext.subarray(i2, i2 + 16), previous));
          blocks.push(value);
          previous = value;
        }
        const key = Buffer.concat(blocks);
        const out = Buffer.from(source);
        for (let i2 = 0; i2 < 31; i2 += 1) {
          const at = i2 * 8;
          const k = key[i2];
          out[at] &= 223;
          out[at] |= k << 4 & 32;
          out[at + 1] &= 191;
          out[at + 1] |= k & 64;
          out[at + 2] &= 251;
          out[at + 2] |= k << 2 & 4;
          out[at + 3] &= 239;
          out[at + 3] |= k >> 3 & 16;
          out[at + 4] &= 247;
          out[at + 4] |= k + k & 8;
          out[at + 5] &= 253;
          out[at + 5] |= k >> 3 & 2;
          out[at + 6] &= 254;
          out[at + 6] |= k >> 5 & 1;
          out[at + 7] &= 127;
          out[at + 7] |= k << 4 & 128;
        }
        return Buffer.concat([key.subarray(-1), out]);
      }
    };
    function xmxor(data, key) {
      const encoded = Buffer.alloc(data.length);
      for (let i2 = 0; i2 < data.length; i2 += 1) {
        const at = i2 * 4 & 28;
        const d0 = key[at], d1 = key[at + 1];
        let d2 = ((data[i2] << 4 | data[i2] >>> 4) & 255) + d0;
        d2 = ~d2 ^ d1;
        d2 = ((d2 & 255) << 3 | (d2 & 255) >>> 5) & 255;
        d2 = d2 + d1 & 255;
        d2 = (d2 ^ d0) & 255;
        encoded[data.length - i2 - 1] = ~d2 & 255;
      }
      let last = encoded[encoded.length - 1] ^ encoded[encoded.length - 2];
      const first = encoded[0];
      encoded[0] = ~last + first & 255;
      encoded[1] = (encoded[0] ^ encoded[encoded.length - 1] ^ 254) + encoded[1] & 255;
      encoded[2] = encoded[2] + (last - first ^ (encoded[1] << 3 | encoded[1] >>> 5) & 255 ^ 2) & 255;
      for (let i2 = 0; i2 < encoded.length - 4; i2 += 1) {
        const temp = (encoded[i2 + 2] << 3 | encoded[i2 + 2] >>> 5) & 255 ^ encoded[i2 + 1] ^ i2 + 3;
        encoded[i2 + 3] = ~temp + encoded[i2 + 3] & 255;
      }
      encoded[encoded.length - 1] ^= encoded[encoded.length - 2];
      let sum = 0;
      for (let i2 = 0; i2 < encoded.length - 1; i2 += 1) sum += encoded[i2 + 1];
      encoded[0] = (encoded[0] ^ encoded[1]) + sum & 255;
      return encoded;
    }
    function keyHash(signKey, random) {
      const input = Buffer.concat([signKey, le32(random), signKey]);
      const hash = sm3(input);
      const d1 = random >> 16 & 255;
      let d2 = (d1 << 11 | random >>> 24) ^ d1 >> 5 ^ d1;
      d2 = ~d2 >>> 0;
      return [hash, le32(d2)];
    }
    function buildMedusa(url, body, khronos, device) {
      const bodyMd5 = body ? crypto.createHash("md5").update(body).digest() : Buffer.alloc(16);
      const querySm3 = sm3(url.split("?")[1]);
      const ts = le32(khronos);
      const queryBodyTs = hashF13(querySm3, bodyMd5, ts, khronos);
      const nested = proto([[1, 111, "sint"], [2, 10, "sint"], [3, 694367, "sint"], [5, 586952199, "sint"]]);
      const messageRand = Math.floor(Math.random() * 4294967296);
      const envLaunch = Math.floor(Math.random() * 21) + 100;
      const envPid = Math.floor(Math.random() * 2e3) + 10001;
      const env = proto([[1, envLaunch, "sint"], [2, 146331399, "sint"], [3, 146331396, "sint"], [5, 7, "sint"], [6, "v04.06.04.03-bugfix"], [7, envPid, "sint"], [12, deviceProto(device.device_id), "message"], [13, proto([[1, Math.floor(Date.now() / 1e3), "sint"], [2, -2, "sint"], [4, 200, "sint"]]), "message"], [14, device.version_name]]);
      const queryHash = sm3(Buffer.concat([Buffer.from(url.split("?")[1]), bodyMd5, Buffer.from("none")]));
      const message = proto([[1, Buffer.from("f7e85ffad7d7dc3bd62ac87057cf6118", "hex"), "bytes"], [2, 3, "sint"], [3, messageRand, "sint"], [4, "8662"], [5, device.device_id], [6, "1588093228"], [7, device.version_name], [8, "v04.06.04-ml-android"], [9, 67503104, "sint"], [10, Buffer.from("4001000000000000", "hex"), "bytes"], [12, khronos, "sint"], [13, queryBodyTs, "bytes"], [14, querySm3.subarray(0, 6), "bytes"], [15, nested, "message"], [16, PROCESS_NONCE], [17, khronos, "sint"], [19, queryHash, "bytes"], [20, "none"], [21, 312, "sint"], [23, env, "message"], [24, '{"cmr":16777216,"cmr2":16777216,"un_h":1879194040,"vpn":0,"kd":0,"fkd":3672518972,"pd":-1872573247,"dyn":"","do":0,"tk":true}']]);
      const random = Math.floor(Math.random() * 4294967296);
      const [hash, seed] = keyHash(Buffer.from("8ebdfa3806ecc5cee79423e6029ed82540bc2218bb7eae f71cb691f7aa8aa2f5".replace(/ /g, ""), "hex"), random);
      let transformed = xmxor(message, hash);
      transformed = Buffer.concat([Buffer.from("4001000000000000", "hex"), transformed]).reverse();
      for (let i2 = 0; i2 < transformed.length; i2 += 1) transformed[i2] ^= seed[~i2 & 3];
      const check = (querySm3[0] & 63) << 14 | 402653185 | (queryBodyTs[0] & 63) << 8;
      const xmRand = Math.floor(Math.random() * 4294967296);
      const packed = Buffer.concat([Buffer.from([53]), le32(xmRand), le32(check), transformed, Buffer.from([random >> 16, random >> 24])]);
      const encrypted = new AesV3(Buffer.from("f1593376766ea98d34f31b057a9d5be4", "hex"), khronos).encrypt(packed, Buffer.from("1fe109a4125283f418de9e051a969e12", "hex"));
      const version = Buffer.from("03000000f7e85ffad7d7dc3bd62ac87057cf6118", "hex");
      const prefix = Buffer.alloc(20);
      for (let i2 = 0; i2 < 20; i2 += 4) prefix.writeUInt32LE(u322(version.readUInt32LE(i2) ^ khronos), i2);
      return Buffer.concat([prefix, Buffer.from([random & 255, random >> 8 & 255, 0, 1]), encrypted]).toString("base64");
    }
    function helios(khronos) {
      const random = Math.floor(Math.random() * 4294967296);
      const data = Buffer.concat([le32(random), Buffer.from("8662")]);
      const digest = crypto.createHash("md5").update(data).digest();
      const ascii = Buffer.from(digest.toString("hex"), "ascii");
      const words = [];
      for (let i2 = 0; i2 < 4; i2 += 1) words.push(ascii.readBigUInt64LE(i2 * 8));
      const table = [words[0]];
      let b0 = words[0];
      let b8 = words[1];
      words.splice(0, 2);
      for (let i2 = 0; i2 < 34; i2 += 1) {
        let x8 = BigInt.asUintN(64, ror64(b8, 8) + b0);
        x8 = BigInt.asUintN(64, x8 ^ BigInt(i2));
        words.push(x8);
        x8 = BigInt.asUintN(64, x8 ^ ror64(b0, 61));
        table.push(x8);
        b0 = x8;
        b8 = words.shift();
      }
      const text = Buffer.from(`${khronos}-1588093228-8662`);
      const pad = Buffer.alloc(Math.ceil((text.length + 1) / 16) * 16, 16 - text.length % 16);
      text.copy(pad);
      const output = [];
      for (let at = 0; at < pad.length; at += 16) {
        let a = pad.readBigUInt64LE(at);
        let b = pad.readBigUInt64LE(at + 8);
        for (let i2 = 0; i2 < 34; i2 += 1) {
          b = BigInt.asUintN(64, table[i2] ^ a + ror64(b, 8));
          a = BigInt.asUintN(64, b ^ ror64(a, 61));
        }
        const block = Buffer.alloc(16);
        block.writeBigUInt64LE(a);
        block.writeBigUInt64LE(b, 8);
        output.push(block);
      }
      return Buffer.concat([le32(random), ...output]).toString("base64");
    }
    function branchOf(url, body, khronos) {
      const bodyMd5 = body ? crypto.createHash("md5").update(body).digest() : Buffer.alloc(16);
      const q = sm3(url.split("?")[1]);
      const iv = getIv(getIv(getIv(539167016, q), bodyMd5), le32(khronos));
      const low = iv & 15;
      return low - (low * 171 >> 9) * 3;
    }
    function playbackRequest(payload, identity, videoId = "", routeId = "legacy") {
      const route = { ...routeId === "legacy" ? { auth: "player" } : {}, ...sourcePolicy.route(routeId) || {} };
      const body = gzipSync3(Buffer.from(payload));
      const values = videoId ? {
        aid: "8662",
        app_name: "novelread",
        version_code: "74732",
        version_name: "7.4.7.32",
        channel: "vivo_8662_64",
        device_platform: "android",
        device_type: "PGT-AN10",
        os_version: "12",
        update_version_code: "74732",
        iid: identity.iid,
        cdid: identity.cdid,
        device_id: identity.device_id
      } : { ...PLAYBACK_DEVICE, ...identity };
      const base = videoId ? routeId === "player_a" ? PLAYER_API.replace("sinfonlineb.", "sinfonlinea.") : PLAYER_API : VIDEO_API;
      return signedRoute(base, values, body, route);
    }
    function playbackModelRequest(identity, videoId, base, contentType = "1004", routeId = "model_0") {
      const route = sourcePolicy.route(routeId) || {};
      const payload = JSON.stringify(applyBodyOverrides({
        biz_param: {
          detail_page_version: 0,
          device_level: 3,
          disable_digg_stat: false,
          from_video_id: "",
          need_all_video_definition: true,
          need_mp4_align: false,
          source: 9,
          use_os_player: false,
          use_server_dns: false,
          video_platform: 3
        },
        content_type: Number(contentType),
        video_id: String(videoId)
      }, route.body));
      const body = gzipSync3(Buffer.from(payload));
      return signedRoute(base, {
        aid: "8662",
        app_name: "novelread",
        version_code: "74732",
        version_name: "7.4.7.32",
        channel: "vivo_8662_64",
        device_platform: "android",
        device_type: "PGT-AN10",
        os_version: "12",
        update_version_code: "74732",
        iid: identity.iid,
        cdid: identity.cdid,
        device_id: identity.device_id
      }, body, route);
    }
    function preloadRequest(identity, videoId, contentType = "1004", routeId = "preload_current") {
      const route = sourcePolicy.route(routeId) || {};
      const payload = JSON.stringify(applyBodyOverrides({
        biz_param: {
          detail_page_version: 0,
          device_level: 2,
          disable_digg_stat: false,
          disable_video_relate_book: false,
          need_all_video_definition: true,
          need_mp4_align: false,
          use_os_player: false,
          use_server_dns: false,
          video_platform: 1024
        },
        mixed_video_id_map: { [contentType]: [String(videoId)] },
        dr_scene: "preload"
      }, route.body));
      const body = gzipSync3(Buffer.from(payload));
      return signedRoute(PRELOAD_API, {
        aid: "8662",
        app_name: "novelread",
        version_code: "74732",
        version_name: "7.4.7.32",
        update_version_code: "74732",
        manifest_version_code: "74732",
        os: "android",
        ssmix: "a",
        channel: "update_64",
        device_platform: "android",
        device_type: "25053RT47C",
        device_brand: "Redmi",
        os_version: "16",
        os_api: "36",
        ac: "wifi",
        language: "zh",
        host_abi: "arm64-v8a",
        iid: identity.iid,
        cdid: identity.cdid,
        device_id: identity.device_id
      }, body, route);
    }
    function videoTabRequest(identity, videoId, routeId = "video_tab") {
      const route = sourcePolicy.route(routeId) || {};
      const signed = signedRoute(VIDEO_TAB_API, {
        aid: "8662",
        app_name: "novelread",
        version_code: "74732",
        version_name: "7.4.7.32",
        channel: "vivo_8662_64",
        device_platform: "android",
        device_type: "PGT-AN10",
        os_version: "12",
        update_version_code: "74732",
        iid: identity.iid,
        cdid: identity.cdid,
        device_id: identity.device_id,
        video_id: String(videoId),
        video_id_type: "0",
        device_level: "1",
        need_all_video_definition: "1",
        need_mp4_align: "0",
        use_os_player: "0",
        video_platform: "1024",
        source: "0",
        from_video_id: ""
      }, null, route, { method: "GET" });
      return { ...signed, body: null, method: "GET" };
    }
    function parseSearchInteger(value) {
      if (typeof value !== "number" && (typeof value !== "string" || !/^\d+$/.test(value.trim()))) return null;
      const number = Number(value);
      return Number.isSafeInteger(number) && number >= 0 ? number : null;
    }
    function signedSearchRequest({ keyword, page = 1, cursor = null, identity } = {}) {
      const pg = parseSearchInteger(page);
      if (pg === null || pg < 1 || pg > 50) throw Object.assign(new Error("App \u641C\u7D22\u9875\u7801\u9700\u4E3A 1 \u81F3 50 \u7684\u6574\u6570"), { code: "APP_INPUT" });
      if (![identity?.device_id, identity?.iid].every((value) => typeof value === "string" && /^\d{1,30}$/.test(value) && /[1-9]/.test(value)) || typeof identity?.cdid !== "string" || !/^[a-f0-9-]{36}$/i.test(identity.cdid)) {
        throw Object.assign(new Error("App \u641C\u7D22\u8BBE\u5907\u8EAB\u4EFD\u65E0\u6548"), { code: "APP_INPUT" });
      }
      const device = {
        ...DEVICE,
        version_code: "72232",
        version_name: "7.2.2.32",
        manifest_version_code: "72232",
        update_version_code: "72232",
        pv_player: "72232",
        iid: identity.iid,
        device_id: identity.device_id,
        cdid: identity.cdid
      };
      const khronos = Math.floor(Date.now() / 1e3), ticketBase = Date.now();
      const base = {
        ...device,
        query: String(keyword || "").slice(0, 80),
        count: "20",
        tab_type: "11",
        bookshelf_search_plan: "4",
        use_correct: "true",
        user_is_login: "0"
      };
      if (cursor?.search_id) base.search_id = cursor.search_id;
      if (cursor?.passback) base.passback = cursor.passback;
      const offset = parseSearchInteger(cursor?.next_offset) ?? (pg - 1) * 20;
      base.offset = String(offset);
      let requestTicket = ticketBase, query = "", url = "";
      for (let n = 0; n < 128; n += 1) {
        requestTicket = ticketBase + n;
        query = pythonUrlEncode({ ...base, ts: String(khronos), _rticket: String(requestTicket) });
        url = `${SEARCH_API}?${query}`;
        if (branchOf(url, null, khronos) === 0) break;
        if (n === 127) throw new Error("\u65E0\u6CD5\u751F\u6210\u641C\u7D22\u8BF7\u6C42\u7B7E\u540D");
      }
      const random = Math.floor(Math.random() * 65536);
      const headers = {
        "User-Agent": SEARCH_UA,
        Accept: "application/json; charset=utf-8,application/x-protobuf",
        "x-ss-req-ticket": String(requestTicket),
        "x-tt-request-tag": "t=0;n=0",
        "sdk-version": "2",
        "passport-sdk-version": "50561",
        "x-xs-from-web": "0",
        "x-khronos": String(khronos),
        "x-ladon": be32(khronos).toString("base64"),
        "x-argus": le32(khronos).toString("base64"),
        "x-gorgon": xGorgon(query, null, khronos, random),
        "x-helios": helios(khronos),
        "x-medusa": buildMedusa(url, null, khronos, device),
        "x-tt-dt": ""
      };
      return { url, headers };
    }
    var metadataDevice = {
      ...DEVICE,
      version_code: "73532",
      version_name: "7.3.5.32",
      manifest_version_code: "73532",
      update_version_code: "73532",
      pv_player: "73532",
      iid: localId(),
      device_id: localId()
    };
    function signedMetadataRequest(apiPath, values = {}, payload = null) {
      if (![
        "/reading/distribution/category/landpage/v/",
        "/reading/bookapi/bookmall/cell/change/v",
        "/novel/player/album_detail/v1/"
      ].includes(apiPath)) {
        throw new Error("\u4E0D\u652F\u6301\u7684 App \u76EE\u5F55\u63A5\u53E3");
      }
      const device = apiPath === "/novel/player/album_detail/v1/" ? { ...metadataDevice, iid: localId(), device_id: localId() } : metadataDevice;
      const body = payload === null ? null : Buffer.from(JSON.stringify(payload));
      const khronos = Math.floor(Date.now() / 1e3), ticketBase = Date.now();
      let query, url, requestTicket;
      for (let n = 0; n < 128; n += 1) {
        requestTicket = ticketBase + n;
        query = pythonUrlEncode({ ...values, ...device, ts: String(khronos), _rticket: String(requestTicket) });
        url = `https://api5-normal-sinfonlineb.fqnovel.com${apiPath}?${query}`;
        if (branchOf(url, body, khronos) === 0) break;
        if (n === 127) throw new Error("\u65E0\u6CD5\u751F\u6210 App \u76EE\u5F55\u8BF7\u6C42\u7B7E\u540D");
      }
      const headers = {
        "User-Agent": VIDEO_UA.replace("71332", "73532"),
        Accept: "application/json",
        "Accept-Encoding": "identity",
        "x-xs-from-web": "0",
        "sdk-version": "2",
        "x-ss-dp": "8662",
        "x-tt-store-region": "cn",
        "x-tt-store-region-src": "did",
        "x-ss-req-ticket": String(requestTicket),
        "x-khronos": String(khronos),
        "x-gorgon": xGorgon(query, body, khronos, Math.floor(Math.random() * 65536)),
        "x-ladon": be32(khronos).toString("base64"),
        "x-argus": le32(khronos).toString("base64"),
        "x-helios": helios(khronos),
        "x-medusa": buildMedusa(url, body, khronos, device),
        "x-tt-dt": ""
      };
      if (body) {
        headers["Content-Type"] = "application/json; charset=utf-8";
        headers["x-ss-stub"] = md52(body);
      }
      return { url, headers, body };
    }
    function signedAccountRequest(apiPath, values = {}, identity, host = "api5-normal-sinfonlinea.fqnovel.com", options = {}) {
      const passport = options.passport === true;
      const allowed = passport ? ["/passport/mobile/send_code/v1/", "/passport/mobile/sms_login/", "/passport/upsms/verify/"] : [
        "/reading/user/info/v1/",
        "/reading/bookapi/read_history/list/v1/",
        "/reading/bookapi/read_progress/list/v1/",
        "/reading/bookapi/multi-detail/v1/",
        "/reading/bookapi/bookshelf/video/info/v1/",
        "/reading/bookapi/bookshelf/video/list/v",
        "/reading/bookapi/bookshelf/video/update/v",
        "/reading/bookapi/read_history/update/v",
        "/reading/bookapi/read_progress/upload/v",
        "/novel/articleapi/relation/get_user_action/v1/",
        "/reading/user/subscribe/list/v1/"
      ];
      if (!allowed.includes(apiPath)) throw new Error("\u4E0D\u652F\u6301\u7684\u8D26\u53F7\u63A5\u53E3");
      if (![identity?.device_id, identity?.iid].every((value) => typeof value === "string" && /^\d{1,30}$/.test(value) && /[1-9]/.test(value)) || typeof identity?.cdid !== "string" || !/^[a-f0-9-]{36}$/i.test(identity.cdid)) {
        throw new Error("\u8D26\u53F7\u8BBE\u5907\u8EAB\u4EFD\u65E0\u6548");
      }
      const device = {
        ...DEVICE,
        version_code: "72232",
        version_name: "7.2.2.32",
        manifest_version_code: "72232",
        update_version_code: "72232",
        pv_player: "72232",
        iid: identity.iid,
        device_id: identity.device_id,
        cdid: identity.cdid
      };
      const form = options.form && typeof options.form === "object" ? options.form : null;
      const body = options.body != null ? Buffer.from(options.body) : form ? pythonUrlEncode(Object.fromEntries(Object.entries(form).sort(([a], [b]) => a.localeCompare(b)))) : null;
      const branch = Number.isInteger(options.branch) ? options.branch : 0;
      const khronos = Math.floor(Date.now() / 1e3), ticketBase = Date.now();
      let query, url, requestTicket;
      for (let n = 0; n < 128; n += 1) {
        requestTicket = ticketBase + n;
        query = pythonUrlEncode({ ...values, ...device, ts: String(khronos), _rticket: String(requestTicket) });
        url = `https://${host}${apiPath}?${query}`;
        if (branchOf(url, body, khronos) === branch) break;
        if (n === 127) throw new Error("\u65E0\u6CD5\u751F\u6210\u8D26\u53F7\u8BF7\u6C42\u7B7E\u540D");
      }
      const headers = {
        "User-Agent": SEARCH_UA,
        Accept: "application/json; charset=utf-8,application/x-protobuf",
        "x-ss-req-ticket": String(requestTicket),
        "x-tt-request-tag": passport ? "t=0;n=1" : "t=0;n=0",
        "sdk-version": "2",
        "passport-sdk-version": passport ? "5051452" : "50561",
        "x-xs-from-web": "0",
        "x-khronos": String(khronos),
        "x-ladon": be32(khronos).toString("base64"),
        "x-argus": le32(khronos).toString("base64"),
        "x-gorgon": xGorgon(query, body, khronos, Math.floor(Math.random() * 65536)),
        "x-helios": helios(khronos),
        "x-medusa": buildMedusa(url, body, khronos, device),
        "x-tt-dt": "",
        ...body ? {
          "Content-Type": options.contentType || "application/x-www-form-urlencoded; charset=UTF-8",
          ...options.contentEncoding ? { "Content-Encoding": options.contentEncoding } : {},
          "X-SS-DP": "8662"
        } : {}
      };
      return { url, headers, body, method: body ? "POST" : "GET" };
    }
    function parseFallback(value) {
      if (typeof value === "string") {
        const parsed = jsonBody(value);
        return parsed?.fallback_api || value;
      }
      if (Array.isArray(value)) return str(value[0]);
      return str(value?.fallback_api);
    }
    function deriveContentKey(value) {
      const raw = Buffer.from(str(value).replace(/-/g, "+").replace(/_/g, "/"), "base64");
      if (raw.length < 3) throw new Error("spade_a too short");
      let v8 = raw.length - (raw[0] ^ raw[1] ^ raw[2]) + 47;
      v8 = Math.min(v8, raw.length - 1);
      if (v8 < 33) throw new Error("spade_a key length invalid");
      const work = Buffer.from(raw.subarray(1, 1 + v8));
      let a = 85;
      let b = 246;
      for (let i2 = 0; i2 < v8; i2 += 1) {
        const old = work[i2];
        const previous = i2 & 1 ? a : b;
        if (i2 & 1) a = old;
        else b = old;
        const pop = i2.toString(2).split("1").length - 1;
        work[i2] = -21 - pop + (previous ^ old) & 255;
      }
      const hex = work.subarray(1, 33).toString("ascii");
      if (!/^[0-9a-f]{32}$/i.test(hex)) throw new Error("App \u89C6\u9891\u5BC6\u94A5\u683C\u5F0F\u65E0\u6548");
      return Buffer.from(hex, "hex");
    }
    function decryptSpadeUrl(value, seed) {
      const encoded = str(value);
      if (!encoded) return "";
      const raw = Buffer.from(encoded, "base64");
      if (raw.length < 5) throw new Error("spade URL ciphertext too short");
      if (raw[0] !== 168 || raw[2] !== 1 || raw[3] !== 0) throw new Error("spade URL header format error");
      const cipherLength = Math.floor((raw.length - 4) / 16) * 16;
      if (!cipherLength) throw new Error("spade URL ciphertext has no complete block");
      const constants = Buffer.from("4dd4c2e6b83162090e52b3c7a6733ba41cb2462b829ab58a196b39db57177524f49baf7f08e8d68d26a72e37c1a95a2f1f05a51892aef2949732b62a38aadd58", "hex");
      const h1 = crypto.createHash("sha512").update(seed).digest();
      const h2 = crypto.createHash("sha512").update(Buffer.concat([h1, constants])).digest();
      const decipher = crypto.createDecipheriv("aes-128-cbc", h2.subarray(0, 16), h2.subarray(16, 32));
      decipher.setAutoPadding(false);
      let plaintext = Buffer.concat([decipher.update(raw.subarray(4, 4 + cipherLength)), decipher.final()]);
      if (plaintext.length) {
        const padding = plaintext[plaintext.length - 1];
        if (padding >= 1 && padding <= 16 && padding <= plaintext.length) plaintext = plaintext.subarray(0, plaintext.length - padding);
      }
      while (plaintext.length && plaintext[plaintext.length - 1] === 0) plaintext = plaintext.subarray(0, plaintext.length - 1);
      return plaintext.toString("utf8");
    }
    function checkedUrl(value, domains) {
      let url;
      try {
        url = new URL(value);
      } catch (_) {
        throw Object.assign(new Error("App \u7247\u6E90\u5730\u5740\u683C\u5F0F\u65E0\u6548"), { code: "INVALID_RESPONSE" });
      }
      if (url.protocol !== "https:" || url.username || url.password || url.port && url.port !== "443" || !domains.some((domain) => url.hostname === domain || url.hostname.endsWith(`.${domain}`))) {
        throw Object.assign(new Error("App \u7247\u6E90\u8FD4\u56DE\u4E86\u4E0D\u53D7\u652F\u6301\u7684\u670D\u52A1\u5730\u5740"), { code: "SECURITY_BLOCKED" });
      }
      return url.href;
    }
    async function requestJson(url, options, deadline, signal) {
      const axios = require_axios_shim();
      const preserveFields = Array.isArray(options?.preserveLargeIntegerFields) ? options.preserveLargeIntegerFields : null;
      const requestOptions = { ...options };
      delete requestOptions.preserveLargeIntegerFields;
      for (let redirects = 0; redirects < 4; redirects++) {
        throwIfAborted(signal);
        url = checkedUrl(url, ["fqnovel.com", "snssdk.com"]);
        const timeout = deadline - Date.now();
        if (timeout <= 0) throw Object.assign(new Error("App \u7247\u6E90\u8BF7\u6C42\u8D85\u65F6"), { code: "ETIMEDOUT" });
        let response;
        try {
          response = await axios({
            ...requestOptions,
            url,
            timeout,
            signal,
            maxRedirects: 0,
            responseType: "text",
            transformResponse: [(data) => data],
            maxContentLength: 2 * 1024 * 1024,
            maxBodyLength: 1024 * 1024,
            validateStatus: () => true
          });
        } catch (error) {
          if (signal?.aborted) throw abortError(signal);
          if (error?.code === "ERR_CANCELED") throw abortError();
          const detail = networkFailure(error?.code);
          const code = detail || ["ECONNABORTED", "ETIMEDOUT"].includes(error?.code) ? error.code : "ERR_NETWORK";
          throw Object.assign(new Error(["ECONNABORTED", "ETIMEDOUT"].includes(code) ? "App \u7247\u6E90\u8BF7\u6C42\u8D85\u65F6" : "App \u7247\u6E90\u7F51\u7EDC\u8BF7\u6C42\u5931\u8D25\uFF0C\u8BF7\u7A0D\u540E\u91CD\u8BD5"), {
            code,
            ...detail && code !== "ECONNABORTED" ? { networkFailure: detail } : {}
          });
        }
        throwIfAborted(signal);
        if ([301, 302, 303, 307, 308].includes(response.status)) {
          const bound = Object.keys(requestOptions.headers || {}).some((name) => /^(?:x-argus|x-ladon|x-gorgon|x-medusa|cookie|authorization)$/i.test(name));
          if (requestOptions.method === "POST" || bound || !response.headers.location) throw Object.assign(new Error("App \u63A5\u53E3\u53D1\u751F\u4E0D\u652F\u6301\u7684\u8DF3\u8F6C"), { code: "SECURITY_BLOCKED" });
          url = checkedUrl(new URL(response.headers.location, url).href, ["fqnovel.com", "snssdk.com"]);
          continue;
        }
        if (response.status !== 200) throw Object.assign(new Error(`App \u7247\u6E90\u8BF7\u6C42\u5931\u8D25\uFF08HTTP ${response.status}\uFF09`), { status: response.status });
        const raw = typeof response.data === "string" ? response.data : "";
        if (!raw.trim()) {
          let tag = "";
          try {
            tag = new URL(url).pathname;
          } catch (_) {
            tag = String(url).slice(0, 80);
          }
          throw Object.assign(new Error(`App \u63A5\u53E3\u8FD4\u56DE\u7A7A\u54CD\u5E94\uFF08HTTP 200\uFF0C${tag}\uFF09`), {
            code: "EMPTY_RESPONSE",
            status: response.status
          });
        }
        const normalized = preserveFields?.length ? preserveLargeJsonIntegers(raw, preserveFields) : raw;
        const parsed = typeof response.data === "string" ? jsonBody(normalized) : response.data;
        if (!parsed || typeof parsed !== "object") throw Object.assign(new Error("App \u63A5\u53E3\u672A\u8FD4\u56DE\u6709\u6548\u6570\u636E"), { code: "INVALID_RESPONSE" });
        return parsed;
      }
      throw Object.assign(new Error("App \u7247\u6E90\u8DF3\u8F6C\u6B21\u6570\u8FC7\u591A"), { code: "SECURITY_BLOCKED" });
    }
    async function fetchAppPlayUrl(vid, options = {}) {
      throwIfAborted(options.signal);
      normalizeDownloadQuality(options.quality);
      vid = String(vid || "");
      if (!/^\d{1,30}$/.test(vid)) throw new Error("\u5206\u96C6\u7F16\u53F7\u65E0\u6548");
      options = { ...options, contentType: ["1001", "1004"].includes(String(options.contentType)) ? String(options.contentType) : "1004" };
      const allowV8 = options.allowV8 !== false;
      const allowSdk = options.allowSdk !== false;
      let sdkFailure = null;
      const trySdk = async () => allowSdk ? resolveSdkAppPlayUrl2(vid, options, (error) => {
        sdkFailure = error;
      }) : null;
      if (!allowV8) {
        const preferred = await trySdk();
        if (preferred) return preferred;
        throw sdkFailure || Object.assign(new Error("SDK \u53D6\u6E90\u4E0D\u53EF\u7528"), { code: "SDK_UNAVAILABLE" });
      }
      const parallelSdk = allowSdk && options.preferSdk && options.parallelSdk === true;
      if (parallelSdk) {
        const preferred = await trySdk();
        if (preferred) return preferred;
      }
      const previousRejection = playbackRejection;
      const v8Probe = options.preferSdk || !allowSdk ? null : beginPlaybackV8Probe();
      let v8ProbeSettled = false;
      const settleV8Probe = (state) => {
        if (v8ProbeSettled || !v8Probe?.settle) return;
        v8ProbeSettled = true;
        v8Probe.settle(state);
      };
      let skipV8 = v8Probe?.skip === true;
      if (v8Probe?.waiting) {
        skipV8 = await waitForPlaybackV8Probe(v8Probe.waiting, options.signal) === "skip";
      }
      if (skipV8) {
        const preferred = await trySdk();
        if (preferred) return preferred;
      }
      const v8Options = allowSdk ? options : { ...options, v8Fallback: true };
      const pending = playbackQueue.then(async () => {
        throwIfAborted(options.signal);
        if (playbackRejection !== previousRejection) throw playbackRejection;
        const wait = playbackReadyAt - Date.now();
        if (wait > 0) {
          try {
            await delay(wait, void 0, { signal: options.signal });
          } catch (error) {
            throwIfAborted(options.signal);
            throw error;
          }
        }
        throwIfAborted(options.signal);
        let identityRotated = false;
        try {
          if (options.preferSdk && !parallelSdk) {
            const preferred = await trySdk();
            if (preferred) return preferred;
          }
          for (; ; ) {
            try {
              const result = await fetchAppPlayUrlFresh(vid, v8Options);
              if (sdkFailure) result.sdkFailure = sdkFailure;
              return result;
            } catch (error) {
              throwIfAborted(options.signal);
              const empty = error.code === "EMPTY_RESPONSE";
              const rejected = error.code === "BUSINESS_REJECTED" && Number(error.businessCode) === 110001;
              if (error.v8CircuitBreak) {
                settleV8Probe("skip");
                throw error;
              }
              if (empty && !allowSdk) throw error;
              if (identityRotated || !empty && !rejected) throw error;
              if (empty && Date.now() - playbackIdentityResetAt < 3e4) throw error;
              playbackDevice.resetPlaybackDevice?.();
              playbackIdentityResetAt = Date.now();
              playbackEmptyRounds = 0;
              identityRotated = true;
            }
          }
        } catch (error) {
          throwIfAborted(options.signal);
          const retryIdentity = ["EMPTY_RESPONSE", "ETIMEDOUT", "ECONNABORTED"].includes(error.code) || error.code === "BUSINESS_REJECTED" && Number(error.businessCode) === 110001;
          if (retryIdentity) {
            playbackEmptyRounds++;
            const now = Date.now();
            if (error.code === "BUSINESS_REJECTED" && Number(error.businessCode) === 110001 || playbackEmptyRounds >= 2 && now - playbackIdentityResetAt >= 3e4) {
              playbackDevice.resetPlaybackDevice?.();
              playbackIdentityResetAt = now;
              playbackEmptyRounds = 0;
            }
          }
          if (!options.preferSdk && allowSdk) {
            const preferred = await trySdk();
            if (preferred) return preferred;
          }
          const sdkCannotRun = !sdkFailure || ["SDK_UNAVAILABLE", "SDK_INIT_FAILED", "SDK_SPAWN_FAILED"].includes(sdkFailure.code);
          if (error.v8CircuitBreak && !options.v8Fallback && sdkCannotRun && allowV8) {
            const result = await fetchAppPlayUrlFresh(vid, { ...options, v8Fallback: true });
            if (sdkFailure) result.sdkFailure = sdkFailure;
            return result;
          }
          if (sdkFailure) error.sdkFailure = sdkFailure;
          if ([403, 429].includes(error.status) || error.code === "BUSINESS_REJECTED" && Number(error.businessCode) !== 110001 || error.code === "DEVICE_REGISTRATION_FAILED" && ["BUSINESS_REJECTED", "HTTP_403", "HTTP_429"].includes(error.registrationFailure)) playbackRejection = error;
          throw error;
        } finally {
          playbackReadyAt = Math.max(playbackReadyAt, Date.now() + 1e3);
        }
      }).finally(() => settleV8Probe("ok"));
      playbackQueue = pending.catch(() => {
      });
      if (!options.signal) return pending;
      let cancel;
      try {
        return await Promise.race([pending, new Promise((resolve, reject) => {
          cancel = () => reject(abortError(options.signal));
          options.signal.addEventListener("abort", cancel, { once: true });
          if (options.signal.aborted) cancel();
        })]);
      } finally {
        options.signal.removeEventListener("abort", cancel);
      }
    }
    async function fetchAppPlayUrlFresh(vid, options) {
      const contentType = options.contentType || "1004";
      const payload = JSON.stringify({
        biz_param: { detail_page_version: 0, device_level: 1, disable_digg_stat: false, disable_video_relate_book: false, need_all_video_definition: true, need_mp4_align: false, use_os_player: false, use_server_dns: false, video_platform: 1024 },
        mixed_video_id_map: { [contentType]: [vid] },
        dr_scene: "player"
      });
      const getIdentity = playbackDevice.getPlaybackDevice || playbackDevice.registerPlaybackDevice;
      const identity = await getIdentity(requestJson, { signal: options.signal });
      throwIfAborted(options.signal);
      const deadline = Date.now() + 12e3;
      const request = boundedSignal(options.signal, 12e3);
      const { signal } = request;
      try {
        const policyRevision = sourcePolicy.getPolicy().revision;
        if (policyRevision !== preferredPlaybackPolicyRevision) {
          preferredPlaybackRoute = "";
          preferredPlaybackPolicyRevision = policyRevision;
        }
        const candidates = sourcePolicy.applyRoutes([
          { id: "preload_current", order: 10, auth: "v5", create: () => preloadRequest(identity, vid, contentType, "preload_current") },
          { id: "video_tab", order: 20, auth: "v5", create: () => videoTabRequest(identity, vid, "video_tab") },
          { id: "player_b", order: 30, auth: "v5", create: () => playbackRequest(payload, identity, vid, "player_b") },
          { id: "player_a", order: 40, auth: "v5", create: () => playbackRequest(payload, identity, vid, "player_a") },
          ...MODEL_APIS.map((base, index) => ({
            id: `model_${index}`,
            order: 50 + index * 10,
            auth: "v5",
            create: () => playbackModelRequest(identity, vid, base, contentType, `model_${index}`)
          })),
          { id: "legacy", order: 70, auth: "player", create: () => {
            const legacy = playbackRequest(payload, identity, "", "legacy");
            legacy.headers.Connection = "close";
            return legacy;
          } }
        ]);
        const preferred = candidates.find((route) => route.id === preferredPlaybackRoute);
        const routes = preferred ? [preferred, ...candidates.filter((route) => route !== preferred)] : candidates;
        let response, lastError, successfulRoute = "", model = null;
        const rememberPreferredRoute = () => Promise.resolve().then(() => {
          if (!signal.aborted && successfulRoute) preferredPlaybackRoute = successfulRoute;
        });
        for (const routeCandidate of routes) {
          throwIfAborted(signal);
          const route = routeCandidate.create();
          for (let attempt = 0; attempt < 2; attempt++) {
            try {
              response = await requestJson(route.url, { method: route.method, headers: route.headers, data: route.body }, deadline, signal);
              lastError = void 0;
              break;
            } catch (error) {
              throwIfAborted(signal);
              lastError = error;
              if (error.code !== "EMPTY_RESPONSE") throw error;
              if (attempt || deadline - Date.now() < 1e3) break;
              try {
                await delay(250, void 0, { signal });
              } catch (waitError) {
                throwIfAborted(signal);
                throw waitError;
              }
            }
          }
          if (!response) continue;
          const businessCode = Number(response.Code ?? response.code ?? 0);
          if (businessCode !== 0) {
            lastError = Object.assign(new Error(`App \u63A5\u53E3\u6682\u672A\u63D0\u4F9B\u672C\u96C6\u64AD\u653E\u4FE1\u606F\uFF08Code ${businessCode}\uFF09`), {
              code: "BUSINESS_REJECTED",
              businessCode
            });
            response = null;
            continue;
          }
          const entries = response.data?.[contentType] ?? response.data?.video_model_data ?? response.data;
          const entry = entries?.[vid];
          const candidate = typeof entry?.video_model === "string" ? jsonBody(entry.video_model) : entry?.video_model;
          if (!candidate || typeof candidate !== "object" || Array.isArray(candidate)) {
            throw Object.assign(new Error("App \u63A5\u53E3\u672A\u8FD4\u56DE\u6240\u9009\u5206\u96C6\uFF0C\u5DF2\u505C\u6B62\u53D6\u5740"), {
              code: entry?.video_model ? "INVALID_RESPONSE" : "MISSING_MODEL"
            });
          }
          model = candidate;
          successfulRoute = routeCandidate.id;
          break;
        }
        if (!response || !model) {
          throw lastError || Object.assign(new Error("App \u63A5\u53E3\u8FD4\u56DE\u7A7A\u54CD\u5E94\uFF08HTTP 200\uFF09\uFF0C\u539F\u56E0\u5C1A\u672A\u786E\u8BA4"), {
            code: "EMPTY_RESPONSE",
            status: 200,
            emptyResponse: true
          });
        }
        playbackV8CooldownUntil = 0;
        playbackEmptyRounds = 0;
        const inline = model.video_list && typeof model.video_list === "object" && Object.keys(model.video_list).length > 0;
        const readFallback = async ({ codec = "", forceCodec = "" } = {}) => {
          let fallback = parseFallback(model.fallback_api);
          if (!fallback) throw Object.assign(new Error("App \u63A5\u53E3\u672A\u8FD4\u56DE\u672C\u96C6\u7247\u6E90\u5730\u5740"), { code: "MISSING_MODEL" });
          if (codec) {
            const target = new URL(fallback);
            target.searchParams.set("codec_type", codec);
            if (forceCodec) target.searchParams.set("force_codec", forceCodec);
            fallback = target.href;
          }
          const outer = await requestJson(fallback, { headers: { "User-Agent": VIDEO_UA } }, deadline, signal);
          throwIfAborted(signal);
          if ([outer, outer.video_info].some((value) => Number(value?.Code || value?.code || 0) !== 0)) {
            throw Object.assign(new Error("App \u63A5\u53E3\u6682\u672A\u63D0\u4F9B\u672C\u96C6\u64AD\u653E\u4FE1\u606F"), { code: "BUSINESS_REJECTED" });
          }
          return outer?.video_info?.data;
        };
        if (!inline) {
          const info = await readFallback();
          throwIfAborted(signal);
          const parsed = parseAppPlayModel(info, vid, options, false);
          rememberPreferredRoute();
          return parsed;
        }
        try {
          const parsed = parseAppPlayModel(model, vid, options, true);
          rememberPreferredRoute();
          return parsed;
        } catch (error) {
          const duration = Number(model.video_duration);
          const codecFallback = ["NO_COMPATIBLE_SOURCE", "QUALITY_UNAVAILABLE"].includes(error.code);
          if ((error.incompleteEncryptionMetadata ? !error.minimumPixels : !codecFallback) || typeof model.video_id !== "string" || !model.video_id.trim() || !Number.isFinite(duration) || duration <= 0 || !model.fallback_api) throw error;
          const validateFallback = (info) => {
            const fallbackDuration = Number(info?.video_duration);
            if (info?.video_id !== model.video_id || !Number.isFinite(fallbackDuration) || fallbackDuration <= 0 || Math.abs(fallbackDuration - duration) > 0.5) {
              throw Object.assign(new Error("\u5907\u7528\u7247\u6E90\u7F16\u53F7\u6216\u5B8C\u6574\u65F6\u957F\u65E0\u6CD5\u786E\u8BA4\uFF0C\u5DF2\u505C\u6B62\u53D6\u5740"), { code: "INVALID_RESPONSE" });
            }
            return info;
          };
          if (error.incompleteEncryptionMetadata) {
            const info = validateFallback(await readFallback());
            throwIfAborted(signal);
            const parsed = parseAppPlayModel(info, vid, options, false, true, error.minimumPixels);
            rememberPreferredRoute();
            return parsed;
          }
          let lastError2 = error;
          for (const attempt of [{ codec: "1" }, { codec: "0", forceCodec: "h264" }]) {
            try {
              const info = validateFallback(await readFallback(attempt));
              throwIfAborted(signal);
              const parsed = parseAppPlayModel(info, vid, options, false);
              rememberPreferredRoute();
              return parsed;
            } catch (fallbackError) {
              throwIfAborted(signal);
              lastError2 = fallbackError;
            }
          }
          throw lastError2;
        }
      } finally {
        request.dispose();
      }
    }
    async function resolveSdkAppPlayUrl2(vid, options, onFailure) {
      const sdkResult = await sdkPlayback.resolveSdkPlayback(vid, {
        signal: options.signal,
        contentType: options.contentType,
        onError: onFailure,
        priority: options.sdkPriority === true,
        batchVids: options.sdkBatchVids,
        fresh: options.sdkFresh === true
      });
      throwIfAborted(options.signal);
      if (!sdkResult) return null;
      try {
        const parsed = parseAppPlayModel(sdkResult.model, vid, { ...options, sourceProvider: "sdk" }, false);
        parsed.userAgent = sdkResult.userAgent;
        for (const variant of parsed.variants || []) variant.userAgent = sdkResult.userAgent;
        return parsed;
      } catch (error) {
        onFailure?.({ code: error.code || "SDK_INVALID_RESPONSE", message: error.message });
        return null;
      }
    }
    function parseAppPlayModel(info, vid, options, inline, requireEncryptionMetadata = inline, minimumPixels = 0) {
      const requestedQuality = normalizeDownloadQuality(options.quality);
      const allowLowerQuality = options.allowLowerQuality === true && requestedQuality !== "auto";
      if (!info) throw Object.assign(new Error("App \u63A5\u53E3\u672A\u8FD4\u56DE\u672C\u96C6\u7247\u6E90\u6A21\u578B"), { code: "MISSING_MODEL" });
      const compatibleRows = Object.values(info?.video_list || {}).filter((item) => item && (item.main_url || item.backup_url || Array.isArray(item.backup_url_list))).map((item) => {
        const codec = str(item.codec_type || item.video_meta?.codec_type).toLowerCase();
        const codecRank = ["h264", "avc", "avc1"].includes(codec) ? 0 : ["hevc", "h265", "hvc1", "hev1", "bytevc1"].includes(codec) ? 1 : codec === "bytevc2" ? 2 : 3;
        const quality = str(item.quality_desc || item.definition || item.video_meta?.definition || item.height || item.vheight);
        const meta = item.video_meta || {};
        const [width, height] = [[item.vwidth, item.vheight], [item.width, item.height], [meta.vwidth, meta.vheight], [meta.width, meta.height]].map((pair) => pair.map(Number)).find((pair) => pair.every((value) => Number.isFinite(value) && value > 0)) || [0, 0];
        const pixels = width && height ? Math.min(width, height) : Number(quality.match(/\d+/)?.[0] || 0);
        return { item, codec, codecRank, quality, pixels, width, height };
      }).filter((row) => row.codecRank < 3 && (!minimumPixels || Math.min(row.width, row.height) >= minimumPixels) && (row.codecRank !== 2 || row.width > 0 && row.height > 0 && typeof info.video_id === "string" && info.video_id.trim() && Number.isFinite(Number(info.video_duration)) && Number(info.video_duration) > 0));
      const rows = compatibleRows.filter((row) => allowLowerQuality || meetsDownloadQuality(row, requestedQuality)).sort((a, b) => {
        if (requestedQuality === "auto") return a.codecRank - b.codecRank || b.pixels - a.pixels;
        const aMeets = meetsDownloadQuality(a, requestedQuality), bMeets = meetsDownloadQuality(b, requestedQuality);
        if (aMeets !== bMeets) return Number(bMeets) - Number(aMeets);
        const aPixels = Math.min(a.width, a.height), bPixels = Math.min(b.width, b.height);
        if (aMeets && a.codecRank === 2 !== (b.codecRank === 2)) return Number(a.codecRank === 2) - Number(b.codecRank === 2);
        return (aMeets ? aPixels - bPixels : bPixels - aPixels) || a.codecRank - b.codecRank;
      });
      if (!rows.length) {
        const strictQuality = compatibleRows.length > 0 && requestedQuality !== "auto" && !allowLowerQuality;
        throw Object.assign(new Error(strictQuality ? `\u672C\u96C6\u6682\u65E0\u5C3A\u5BF8\u53EF\u786E\u8BA4\u4E14\u6EE1\u8DB3 ${requestedQuality} \u7684 H.264/HEVC \u7247\u6E90\uFF0C\u672A\u964D\u7EA7` : Object.values(info.video_list || {}).some((item) => str(item?.codec_type || item?.video_meta?.codec_type).toLowerCase() === "bytevc2") ? "\u672C\u96C6\u4EC5\u63D0\u4F9B\u64AD\u653E\u5668\u4E0D\u652F\u6301\u7684 ByteVC2 \u7F16\u7801\uFF0C\u5F53\u524D\u65E0\u6CD5\u64AD\u653E\u6216\u4E0B\u8F7D\uFF0C\u8BF7\u5728\u5B98\u65B9 App \u89C2\u770B" : "\u672C\u96C6\u6682\u672A\u63D0\u4F9B\u517C\u5BB9\u7684 H.264/HEVC \u7247\u6E90"), {
          code: strictQuality ? "QUALITY_UNAVAILABLE" : "NO_COMPATIBLE_SOURCE",
          ...strictQuality ? { quality: requestedQuality } : {}
        });
      }
      let lastError;
      let incompleteEncryptionMetadata = false;
      const variants = [];
      const seen = /* @__PURE__ */ new Set();
      const bestPixels = rows[0].pixels;
      const selectedRows = requestedQuality === "auto" ? bestPixels > 0 ? rows.filter((row) => row.pixels === bestPixels) : rows.slice(0, 1) : rows;
      for (const selected of selectedRows) {
        try {
          const spade = selected.item.spade_a || selected.item.encrypt_info?.spade_a;
          const encrypt2 = selected.item.encrypt_info?.encrypt ?? selected.item.encrypt;
          if (requireEncryptionMetadata && !spade && ![false, 0, "0", "false"].includes(encrypt2)) {
            if (encrypt2 == null) incompleteEncryptionMetadata = true;
            throw Object.assign(new Error("\u672C\u96C6\u7247\u6E90\u7F3A\u5C11\u6709\u6548\u89E3\u5BC6\u4FE1\u606F"), { code: "INVALID_RESPONSE" });
          }
          const key = spade ? deriveContentKey(spade) : null;
          for (const candidate of [
            selected.item.main_url,
            selected.item.backup_url,
            selected.item.backup_url_1,
            ...Array.isArray(selected.item.backup_url_list) ? selected.item.backup_url_list : []
          ]) {
            if (typeof candidate !== "string" || !candidate) continue;
            try {
              const media = info.key_seed ? decryptSpadeUrl(candidate, Buffer.from(info.key_seed, "base64")) : cleanUrl(candidate);
              const url = checkedUrl(media, ["qznovelvod.com", "fqnovelvod.com", "douyinvod.com"]);
              const contentKey = key ? key.toString("hex") : null;
              const identity = `${url}:${contentKey || ""}`;
              if (seen.has(identity)) continue;
              seen.add(identity);
              variants.push({
                url,
                contentKey,
                codec: selected.codec === "bytevc1" ? "hevc" : selected.codec,
                source: "app",
                sourceProvider: options.sourceProvider || "official",
                vid,
                userAgent: inline ? PLAYBACK_UA : VIDEO_UA,
                quality: allowLowerQuality ? selected.width && selected.height ? `${Math.min(selected.width, selected.height)}p` : "" : requestedQuality === "auto" ? selected.quality : requestedQuality,
                ...requestedQuality === "auto" ? {} : { width: selected.width, height: selected.height }
              });
              if (selected.codec === "bytevc2") Object.assign(variants[variants.length - 1], {
                width: selected.width,
                height: selected.height,
                duration: Number(info.video_duration)
              });
            } catch (error) {
              lastError = error;
            }
          }
        } catch (error) {
          lastError = error;
        }
      }
      if (variants.length) return { ...variants[0], variants };
      throw lastError?.code === "SECURITY_BLOCKED" ? lastError : Object.assign(new Error("\u672C\u96C6\u7247\u6E90\u5730\u5740\u6216\u5BC6\u94A5\u65E0\u6CD5\u89E3\u6790"), {
        code: "INVALID_RESPONSE",
        ...incompleteEncryptionMetadata ? {
          incompleteEncryptionMetadata: true,
          minimumPixels: Math.min(rows[0].width, rows[0].height)
        } : {}
      });
    }
    function videoDetailRequest(identity, seriesId) {
      const payload = JSON.stringify({
        series_id: String(seriesId),
        biz_param: {
          caller_scene: "single_col",
          detail_page_version: 0,
          from_video_id: "",
          need_all_video_definition: false,
          need_mp4_align: false,
          source: 4,
          video_id_type: 1
        }
      });
      const body = gzipSync3(Buffer.from(payload));
      return signedRoute(VIDEO_DETAIL_API, {
        aid: "8662",
        app_name: "novelread",
        version_code: "74732",
        version_name: "7.4.7.32",
        update_version_code: "74732",
        manifest_version_code: "74732",
        os: "android",
        ssmix: "a",
        channel: "update_64",
        device_platform: "android",
        device_type: "25053RT47C",
        device_brand: "Redmi",
        os_version: "16",
        os_api: "36",
        ac: "wifi",
        language: "zh",
        host_abi: "arm64-v8a",
        iid: identity.iid,
        cdid: identity.cdid,
        device_id: identity.device_id
      }, body, { auth: "v5" });
    }
    function safeDetailCover(value) {
      return normalizeCoverUrl(str(value));
    }
    function detailContentType(value, fallback = "1004") {
      const normalized = String(value ?? "");
      return ["1001", "1004"].includes(normalized) ? normalized : fallback;
    }
    async function fetchAppEpisodeList(seriesId, options = {}) {
      throwIfAborted(options.signal);
      const sid = String(seriesId || "");
      if (!/^\d{1,30}$/.test(sid)) throw Object.assign(new Error("\u7EA2\u679C\u5267\u96C6\u7F16\u53F7\u65E0\u6548"), { code: "INVALID_OPTIONS" });
      const deadline = Number(options.deadline) || Date.now() + 9e3;
      if (deadline <= Date.now()) throw Object.assign(new Error("App \u8BE6\u60C5\u8BF7\u6C42\u8D85\u65F6"), { code: "ETIMEDOUT" });
      const identity = await playbackDevice.getPlaybackDevice(requestJson, { signal: options.signal });
      throwIfAborted(options.signal);
      const req = videoDetailRequest(identity, sid);
      const response = await requestJson(req.url, {
        method: "POST",
        headers: req.headers,
        data: req.body,
        maxContentLength: 8 * 1024 * 1024,
        preserveLargeIntegerFields: ["series_id", "vid"]
      }, deadline, options.signal);
      throwIfAborted(options.signal);
      const respCode = response ? response.Code ?? response.code : void 0;
      if (Number(respCode) !== 0) {
        const msg = response && (response.Message || response.message) || "";
        throw Object.assign(new Error("App \u8BE6\u60C5\u63A5\u53E3\u62D2\u7EDD\u8BF7\u6C42" + (respCode != null ? `\uFF08Code ${respCode}${msg ? "\uFF1A" + msg : ""}\uFF09` : "")), { code: "BUSINESS_REJECTED" });
      }
      const vd = response.data?.video_data;
      if (!vd || String(vd.series_id || "") !== sid) {
        throw Object.assign(new Error("App \u8BE6\u60C5\u8FD4\u56DE\u7684\u5267\u96C6\u4E0E\u8BF7\u6C42\u4E0D\u4E00\u81F4"), { code: "INVALID_RESPONSE" });
      }
      const rows = Array.isArray(vd.video_list) ? vd.video_list : [];
      if (!rows.length) throw Object.assign(new Error("App \u8BE6\u60C5\u5206\u96C6\u5217\u8868\u4E3A\u7A7A"), { code: "INVALID_RESPONSE" });
      const requestedType = detailContentType(options.content_type || options.contentType, "");
      const seriesType = detailContentType(vd.content_type, "");
      const seriesTitle = typeof vd.series_title === "string" && vd.series_title ? vd.series_title : "\u672A\u547D\u540D\u77ED\u5267";
      const seriesCover = safeDetailCover(vd.series_cover || vd.cover_url);
      const episodes = rows.map((item, index) => {
        const vid = String(item?.vid || "");
        if (!/^\d{1,30}$/.test(vid) || item?.series_id != null && String(item.series_id) !== sid) {
          throw Object.assign(new Error("App \u8BE6\u60C5\u5206\u96C6\u6570\u636E\u5F02\u5E38"), { code: "INVALID_RESPONSE" });
        }
        const contentType = requestedType || detailContentType(item?.content_type, seriesType || "1004");
        return {
          vid,
          vid_index: Number(item.vid_index) > 0 ? Number(item.vid_index) : index + 1,
          title: typeof item.title === "string" ? item.title : "",
          series_id: sid,
          series_title: seriesTitle,
          cover: safeDetailCover(item.cover_url || item.series_cover) || seriesCover,
          content_type: contentType,
          web_available: null,
          locked: item.disable_play === true
        };
      }).sort((a, b) => a.vid_index - b.vid_index);
      if (new Set(episodes.map((item) => item.vid)).size !== episodes.length || Number(vd.episode_cnt) > episodes.length) {
        throw Object.assign(new Error("App \u8BE6\u60C5\u5206\u96C6\u5217\u8868\u4E0D\u5B8C\u6574"), { code: "INVALID_RESPONSE" });
      }
      return {
        series_id: sid,
        series_title: seriesTitle,
        cover: seriesCover || episodes[0] && episodes[0].cover || "",
        description: typeof vd.series_intro === "string" ? vd.series_intro : "",
        content_type: requestedType || seriesType || episodes[0]?.content_type || "1004",
        total: episodes.length,
        web_accessible_episodes: null,
        episodes,
        source: "app"
      };
    }
    async function searchAppSeries(keyword, options = {}) {
      const kw = String(keyword || "").trim().slice(0, 80);
      if (!kw) return { results: [] };
      const deadline = Number(options.deadline) || Date.now() + 12e3;
      const identity = await playbackDevice.getPlaybackDevice(requestJson, { signal: options.signal });
      throwIfAborted(options.signal);
      const req = signedSearchRequest({ keyword: kw, page: options.page || 1, identity });
      const response = await requestJson(req.url, {
        method: "GET",
        headers: req.headers,
        maxContentLength: 8 * 1024 * 1024,
        preserveLargeIntegerFields: ["series_id", "vid", "id"]
      }, deadline, options.signal);
      throwIfAborted(options.signal);
      return { results: parseSearchResults(response), raw: response };
    }
    function parseSearchResults(response) {
      const out = [];
      const seen = /* @__PURE__ */ new Set();
      const data = response?.data ?? response ?? {};
      const walk = (node) => {
        if (!node || typeof node !== "object") return;
        if (Array.isArray(node)) {
          node.forEach(walk);
          return;
        }
        const sid = node.series_id || node.seriesId || node.id;
        const title = node.series_name || node.seriesName || node.title || node.name || node.book_name;
        if (sid && title && /^\d{6,}$/.test(String(sid)) && !seen.has(String(sid))) {
          seen.add(String(sid));
          out.push({
            series_id: String(sid),
            series_title: String(title),
            cover: normalizeCoverUrl(node.series_cover || node.cover || node.cover_url || ""),
            intro: node.series_intro || node.intro || node.description || "",
            episode_count: parseSearchInteger(node.episode_cnt || node.episode_count || node.total_episodes) || 0
          });
        }
        for (const value of Object.values(node)) if (value && typeof value === "object") walk(value);
      };
      walk(data);
      return out;
    }
    async function getAccountIdentity() {
      const identity = await playbackDevice.getPlaybackDevice(requestJson);
      if (!identity?.device_id || !identity?.iid || !identity?.cdid) throw new Error("\u8D26\u53F7\u8BBE\u5907\u8EAB\u4EFD\u65E0\u6548");
      return { device_id: identity.device_id, iid: identity.iid, cdid: identity.cdid };
    }
    async function getWebDeviceCookies() {
      const identity = await playbackDevice.getPlaybackDevice(requestJson);
      const csrf = typeof crypto !== "undefined" && crypto.randomBytes ? crypto.randomBytes(16).toString("hex") : Math.floor(Math.random() * 18446744073709552e3).toString(16).padStart(16, "0");
      const pairs = [
        ["passport_csrf_token", csrf],
        ["passport_csrf_token_default", csrf],
        ["store-region-src", "did"],
        ["store-region", "cn"],
        ["install_id", identity.iid],
        ["device_id", identity.device_id],
        ["cdid", identity.cdid]
      ];
      return pairs.map(([k, v]) => `${k}=${v}`).join("; ");
    }
    module.exports = { fetchAppPlayUrl, fetchAppEpisodeList, searchAppSeries, signedSearchRequest, signedMetadataRequest, signedAccountRequest, getAccountIdentity, getWebDeviceCookies, parseSearchInteger, preserveLargeJsonIntegers, requestJson, SEARCH_API, SEARCH_UA };
  }
});
export default require_app_source();
/*! Bundled license information:

@noble/hashes/esm/utils.js:
  (*! noble-hashes - MIT License (c) 2022 Paul Miller (paulmillr.com) *)

@noble/ciphers/esm/utils.js:
  (*! noble-ciphers - MIT License (c) 2023 Paul Miller (paulmillr.com) *)

@capacitor/core/dist/index.cjs.js:
  (*! Capacitor: https://capacitorjs.com/ - MIT License *)
*/
