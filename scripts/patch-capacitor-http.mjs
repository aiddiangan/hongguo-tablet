// 给 CapacitorHttp 原生层打补丁：避免它对 JSON 响应强制 parseJSON。
// 原因：红果接口的 series_id / vid 是 19 位大整数，原生 JSONObject 解析成 Number
// 会丢精度，导致 JS 层比对失败（"剧集与请求不一致"）。改成返回原始字符串后，
// app-source 的 preserveLargeJsonIntegers 才能在 JSON.parse 前保护大整数。
// 该脚本幂等，可在 npm ci 之后重复运行。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const target = path.join(ROOT, 'node_modules/@capacitor/android/capacitor/src/main/java/com/getcapacitor/plugin/util/HttpRequestHandler.java');

if (!fs.existsSync(target)) {
  console.log('[patch] HttpRequestHandler.java not found, skip');
  process.exit(0);
}
let src = fs.readFileSync(target, 'utf8');
if (src.includes('// hongguo-tablet: raw json patch')) {
  console.log('[patch] already applied');
  process.exit(0);
}

const origError = `        if (errorStream != null) {
            if (isOneOf(contentType, MimeType.APPLICATION_JSON, MimeType.APPLICATION_VND_API_JSON)) {
                return parseJSON(readStreamAsString(errorStream));
            } else {
                return readStreamAsString(errorStream);
            }
        } else if (contentType != null && contentType.contains(MimeType.APPLICATION_JSON.getValue())) {
            // backward compatibility
            return parseJSON(readStreamAsString(connection.getInputStream()));
        } else {`;
const patchedError = `        // hongguo-tablet: raw json patch - never parse JSON natively (bigint precision)
        if (errorStream != null) {
            return readStreamAsString(errorStream);
        } else {`;

if (!src.includes(origError)) {
  console.error('[patch] target block not found - Capacitor version may differ; patch skipped');
  process.exit(0);
}
src = src.replace(origError, patchedError);
fs.writeFileSync(target, src, 'utf8');
console.log('[patch] applied to HttpRequestHandler.java');
