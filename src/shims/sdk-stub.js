// SDK 取源在浏览器/安卓 WebView 里不可用，stub 掉，强制走 V8 签名路径。
export function resolveSdkAppPlayUrl() { return Promise.resolve(null); }
export default { resolveSdkAppPlayUrl };
