// node:timers/promises 的 setTimeout 兼容层（支持 signal 取消）
export function setTimeout(ms, value, opts) {
  return new Promise((resolve, reject) => {
    const signal = opts?.signal;
    if (signal?.aborted) {
      const e = new Error('aborted'); e.name = 'AbortError'; return reject(e);
    }
    const timer = globalThis.setTimeout(() => { cleanup(); resolve(value); }, ms);
    const onAbort = () => {
      globalThis.clearTimeout(timer); cleanup();
      const e = new Error('aborted'); e.name = 'AbortError'; reject(e);
    };
    const cleanup = () => { if (signal) signal.removeEventListener('abort', onAbort); };
    if (signal) signal.addEventListener('abort', onAbort, { once: true });
  });
}
export default { setTimeout };
