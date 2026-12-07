// 把桌面版的签名取源模块打包成浏览器可用的 bundle。
// 通过 alias 把 Node 专有依赖替换为浏览器 shim；SDK 取源 stub 掉（强制走 V8 签名路径）。
import { build } from 'esbuild';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const SRC_PROJECT = path.resolve(ROOT, '../hongguo-downloader-main/src/native');
const SDK_STUB = path.join(ROOT, 'src/shims/sdk-stub.js');

const stubSdkPlugin = {
  name: 'stub-sdk',
  setup(b) {
    b.onResolve({ filter: /sdk-playback$/ }, () => ({ path: SDK_STUB }));
  },
};

// ESM 版给 Vite 前端用
await build({
  entryPoints: [path.join(SRC_PROJECT, 'app-source.js')],
  outfile: path.join(ROOT, 'src/native/app-source.bundle.js'),
  bundle: true,
  format: 'esm',
  platform: 'browser',
  target: 'es2022',
  sourcemap: false,
  logLevel: 'silent',
  plugins: [stubSdkPlugin],
  alias: {
    'node:crypto': path.join(ROOT, 'src/shims/crypto.js'),
    'crypto': path.join(ROOT, 'src/shims/crypto.js'),
    'node:zlib': path.join(ROOT, 'src/shims/zlib.js'),
    'zlib': path.join(ROOT, 'src/shims/zlib.js'),
    'node:timers/promises': path.join(ROOT, 'src/shims/timers.js'),
    'axios': path.join(ROOT, 'src/shims/axios-shim.cjs'),
  },
  define: {
    'process.versions.electron': 'undefined',
    'process.platform': '"android"',
    'process.arch': '"arm64"',
  },
  banner: {
    js: `import { Buffer as __B } from 'buffer';
globalThis.Buffer = __B;`,
  },
});

// CJS 版给本地测试用
await build({
  entryPoints: [path.join(SRC_PROJECT, 'app-source.js')],
  outfile: path.join(ROOT, 'src/native/app-source.bundle.cjs'),
  bundle: true,
  format: 'cjs',
  platform: 'browser',
  target: 'es2022',
  sourcemap: false,
  logLevel: 'info',
  plugins: [stubSdkPlugin],
  alias: {
    'node:crypto': path.join(ROOT, 'src/shims/crypto.js'),
    'crypto': path.join(ROOT, 'src/shims/crypto.js'),
    'node:zlib': path.join(ROOT, 'src/shims/zlib.js'),
    'zlib': path.join(ROOT, 'src/shims/zlib.js'),
    'node:timers/promises': path.join(ROOT, 'src/shims/timers.js'),
    'axios': path.join(ROOT, 'src/shims/axios-shim.cjs'),
  },
  define: {
    'process.versions.electron': 'undefined',
    'process.platform': '"android"',
    'process.arch': '"arm64"',
  },
  banner: {
    js: `var __B = require('buffer').Buffer;
if (!__B.isEncoding || !__B.isEncoding('base64url')) {
  const __origToString = __B.prototype.toString;
  __B.prototype.toString = function (enc, a, b) {
    if (enc === 'base64url') return __origToString.call(this, 'base64', a, b).replace(/\\+/g, '-').replace(/\\//g, '_').replace(/=+$/, '');
    return __origToString.call(this, enc, a, b);
  };
  const __origIsEncoding = __B.isEncoding;
  __B.isEncoding = function (enc) { return enc === 'base64url' || __origIsEncoding(enc); };
}
var Buffer = __B; globalThis.Buffer = __B;`,
  },
});
console.log('bundle built');
