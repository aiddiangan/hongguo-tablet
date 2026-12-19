import React, { useState, useEffect, useRef, useCallback } from 'react';
import { getPlayInfo, fetchDecryptedBytes } from '../api.js';
import { recordHistory } from '../history.js';
import { getStatus, isFavorite, setFavorite, syncWatchProgress } from '../account.js';
import {
  openInSystemPlayer, playFile, saveToCache, onEnded, onPick, onPlaying, armNext, reportFavorite, ABORT_JOB,
} from '../video-opener.js';

/** 按数组顺序取 idx 的下一集 vid_index（vid_index 不一定连续），没有则返回 0 */
function nextOf(idx, list) {
  const arr = list || [];
  const pos = arr.findIndex(e => Number(e.vid_index) === Number(idx));
  return pos >= 0 && pos + 1 < arr.length ? Number(arr[pos + 1].vid_index) : 0;
}

/** 每一步都给硬超时：任何一环卡住都要能落到"重试"，而不是无限转圈 */
function withTimeout(promise, ms, msg) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(msg)), ms);
    Promise.resolve(promise).then(
      (v) => { clearTimeout(t); resolve(v); },
      (e) => { clearTimeout(t); reject(e); },
    );
  });
}

/** 下载阶段允许的最长静默时间：超过这个时间没有任何字节到达就判定为卡死 */
const STALL_MS = 25000;

export default function Player({ session, onBack, onGoMine }) {
  const videoRef = useRef(null);
  const blobUrlRef = useRef(null);
  const [current, setCurrent] = useState(() => Number(session?.startIndex) || 1);
  const [status, setStatus] = useState(''); // '' | 'loading' | 'decrypting' | 'error'
  const [error, setError] = useState('');
  const [progress, setProgress] = useState(0);
  const [step, setStep] = useState('');     // 当前阶段，卡住时能看出走到哪一步
  const [slow, setSlow] = useState(false);  // 超过 8 秒给个提示
  const [codec, setCodec] = useState('');
  const [systemOpened, setSystemOpened] = useState(false);
  const [openNote, setOpenNote] = useState('正在内置播放器中播放');
  const [signedIn, setSignedIn] = useState(false);
  const [favorite, setFavoriteState] = useState(false);
  const [favoriteBusy, setFavoriteBusy] = useState(false);
  const [favoriteNote, setFavoriteNote] = useState('');
  const favToggleBusyRef = useRef(false);   // 原生/网页收藏按钮共用，防连点导致状态抵消
  const jobRef = useRef(0);                 // 每次点击递增，过期任务的结果直接丢弃
  const ctrlRef = useRef(null);             // 当前下载的 AbortController
  const activeRef = useRef({ idx: 0, id: 0, done: true });
  const fileCacheRef = useRef(new Map());   // vid_index -> { path } 已写好的文件

  // 预下载（下一集）状态
  const prefetchRef = useRef(null);         // 指向最新的 prefetchEpisode
  const prefetchTokenRef = useRef(0);
  const prefetchCtrlRef = useRef(null);
  const prefetchingRef = useRef(new Set());

  const episodes = session?.episodes || [];
  const seriesId = session?.seriesId;
  const seriesTitle = session?.seriesTitle || '';

  // 历史记录要用的元数据放 ref：自动连播走原生直切时不经过 playEpisode，
  // 但 onPlaying 回调（依赖 []）也能拿到最新的一部剧信息。
  const metaRef = useRef({});
  metaRef.current = {
    seriesId,
    title: seriesTitle,
    cover: session?.cover || '',
    badge: session?.badge || '',
    total: Number(session?.episodeCount || episodes.length) || episodes.length,
    episodes,
  };

  // 收藏状态只读红果云端：没登录时点收藏引导去「我的」登录。
  useEffect(() => {
    let alive = true;
    setFavoriteNote('');
    setFavoriteState(false);
    if (!seriesId) return () => { alive = false; };
    (async () => {
      try {
        const status = await getStatus();
        if (!alive) return;
        setSignedIn(status.signedIn);
        if (status.signedIn) {
          const yes = await isFavorite(seriesId);
          if (alive) {
            setFavoriteState(yes);
            // 主动同步初始星标给原生播放页（不弹 Toast）。
            await reportFavorite(yes ? 'on' : 'off', '', true);
          }
        }
      } catch (e) {
        if (alive) setFavoriteNote('收藏状态读取失败：' + (e.message || '请稍后重试'));
      }
    })();
    return () => { alive = false; };
  }, [seriesId]);

  const toggleFavorite = async () => {
    if (!signedIn) { onGoMine?.(); return { goMine: true }; }
    if (!seriesId || favoriteBusy) return { favorite, busy: true };
    setFavoriteBusy(true); setFavoriteNote('');
    try {
      // 每次以云端当前状态为准，避免原生播放器按钮和 WebView 状态不同步。
      const current = await isFavorite(seriesId);
      const next = await setFavorite(seriesId, !current);
      setFavoriteState(next);
      setFavoriteNote(next ? '已同步到红果收藏' : '已从红果收藏移除');
      return { favorite: next };
    } catch (e) {
      setFavoriteNote('收藏操作失败：' + (e.message || '请稍后重试'));
      return { error: e.message || '收藏操作失败' };
    } finally { setFavoriteBusy(false); }
  };

  // 原生播放页半透明盖在 WebView 上，它的收藏按钮通过这个函数调到同一套云端接口。
  useEffect(() => {
    window.__greenleafFavoriteToggle = async () => {
      if (favToggleBusyRef.current) return { busy: true };
      if (!seriesId) {
        await reportFavorite('error', '剧集信息尚未就绪');
        return { error: '剧集信息尚未就绪' };
      }
      favToggleBusyRef.current = true;
      try {
        const status = await getStatus();
        if (!status.signedIn) {
          onGoMine?.();
          await reportFavorite('login', '请先登录红果账号再收藏');
          return { goMine: true };
        }
        const current = await isFavorite(seriesId);
        const next = await setFavorite(seriesId, !current);
        setFavoriteState(next);
        // 主动把结果推给原生播放页：evaluateJavascript 读异步返回值在老 WebView 上不可靠，
        // 这里走 Capacitor 插件通道，确保按钮图标和 Toast 一定更新。
        await reportFavorite(next ? 'on' : 'off', next ? '已加入红果收藏' : '已取消收藏');
        return { favorite: next };
      } catch (e) {
        const msg = e.message || '收藏操作失败';
        await reportFavorite('error', '收藏失败：' + msg);
        return { error: msg };
      } finally {
        favToggleBusyRef.current = false;
      }
    };
    window.__greenleafFavoriteState = () => Promise.resolve(favorite);
    return () => {
      delete window.__greenleafFavoriteToggle;
      delete window.__greenleafFavoriteState;
    };
  }, [seriesId, onGoMine, favorite]);

  const progressReportedRef = useRef({ key: '', at: 0 });

  const writeHistory = useCallback((idx) => {
    const m = metaRef.current || {};
    const epIndex = Number(idx);
    try {
      recordHistory({
        seriesId: m.seriesId,
        title: m.title || '',
        cover: m.cover || '',
        badge: m.badge || '',
        total: m.total || 0,
        current: epIndex,
        episodes: m.episodes || [],
      });
    } catch (_) { /* localStorage 不可用时不影响播放 */ }

    // 同步观看进度到红果账号：internal 上报必须拿到当前集的 vid。
    // 同一剧同一集 20 秒内只上报一次，避免 playEpisode/onPlaying/onEnded 重复触发。
    const sid = m.seriesId;
    const ep = (m.episodes || []).find(e => Number(e.vid_index) === epIndex);
    const vid = ep && ep.vid;
    if (!sid || !vid) return;
    const key = `${sid}:${epIndex}`;
    const now = Date.now();
    if (progressReportedRef.current.key === key && now - progressReportedRef.current.at < 20000) return;
    progressReportedRef.current = { key, at: now };
    // 上报失败静默（内部已捕获），绝不影响播放；不 await 以免阻塞。
    syncWatchProgress(sid, vid, epIndex, 1000).catch(() => {});
  }, []);

  // session 变化时同步显示（历史续播要显示"第 N 集"），并作为起播依据
  useEffect(() => { if (session) setCurrent(Number(session.startIndex) || 1); }, [session]);

  /** 取消正在进行的预下载（用户点了别的集，预下载就没意义了） */
  const stopPrefetch = useCallback(() => {
    prefetchTokenRef.current++;
    if (prefetchCtrlRef.current) {
      try { prefetchCtrlRef.current.abort(); } catch (_) { /* ignore */ }
      prefetchCtrlRef.current = null;
    }
  }, []);

  const playEpisode = useCallback(async (idx) => {
    if (!episodes.length || !seriesId) return;
    const ep = episodes.find(e => Number(e.vid_index) === Number(idx));
    if (!ep) return;

    // 同一集已经在准备中（连点同一集）：直接忽略，不重复下载
    const act = activeRef.current;
    if (!act.done && Number(act.idx) === Number(idx)) return;

    // 新任务号 + 立刻掐掉上一个下载与预下载。
    // 没有这一步的话，连点选集 = 同时发起多路 8MB 下载，全都无法中止，
    // 会把 WebView 的连接数吃光 → 卡在"下载视频"或报 Failed to fetch。
    const job = ++jobRef.current;
    if (ctrlRef.current) { try { ctrlRef.current.abort(); } catch (_) { /* ignore */ } }
    stopPrefetch();
    const ctrl = new AbortController();
    ctrlRef.current = ctrl;
    activeRef.current = { idx: Number(idx), id: job, done: false };
    const alive = () => jobRef.current === job;
    const total = episodes.length;
    // 播放页的选集抽屉需要整份列表与剧名
    const meta = {
      index: Number(idx),
      total,
      episodes: episodes.map(e => Number(e.vid_index)),
      title: seriesTitle || ep.series_title || '',
    };

    setCurrent(idx);
    // 写一条观看历史：浏览/搜索进来、点选集、自动连播都会更新同一部剧的进度
    writeHistory(idx);
    setError(''); setProgress(0); setSystemOpened(false); setStep(''); setSlow(false);

    const slowTimer = setTimeout(() => { if (alive()) setSlow(true); }, 8000);
    let stallTimer = null;
    const armStall = () => {
      if (stallTimer) clearTimeout(stallTimer);
      stallTimer = setTimeout(() => {
        if (alive()) { try { ctrl.abort(); } catch (_) { /* ignore */ } }
      }, STALL_MS);
    };

    try {
      // 1) 已经写过这一集（预下载命中）：直接播这个文件，省掉下载 + 8MB 桥接
      const cached = fileCacheRef.current.get(idx);
      if (cached) {
        setStatus('loading'); setStep('打开缓存');
        try {
          const r = await playFile(cached.path, meta);
          if (!alive()) return;
          if (r && r.size != null) {
            setStatus('');
            setOpenNote('正在内置播放器中播放这一集');
            setSystemOpened(true);
            if (prefetchRef.current) prefetchRef.current(nextOf(idx, episodes));
            return;
          }
        } catch (_) {
          fileCacheRef.current.delete(idx);   // 文件被原生侧清掉了，走完整流程
        }
        if (!alive()) return;
      }

      setStatus('loading'); setStep('获取片源');
      const playInfo = await withTimeout(getPlayInfo(ep.vid, seriesId, ep.vid_index), 30000, '获取片源超时');
      if (!alive()) return;
      if (!playInfo.url) throw new Error('未获取到播放地址');
      setCodec(playInfo.codec || '');

      // 2) 下载（可中止，带真实进度）
      setStatus('decrypting'); setStep('下载视频'); setProgress(0);
      const diag = {};
      armStall();
      let bytes;
      try {
        bytes = await fetchDecryptedBytes(playInfo, (e) => {
          if (!alive()) return;
          armStall();
          if (e && e.total) setProgress(Math.min(99, Math.round(e.loaded / e.total * 100)));
        }, diag, { signal: ctrl.signal });
      } finally {
        if (stallTimer) { clearTimeout(stallTimer); stallTimer = null; }
      }
      if (!alive()) return;
      setProgress(100);

      const isHevc = /hevc|h265|hvc1|hev1|bytevc/i.test(String(playInfo.codec || ''));
      if (isHevc) {
        // 关键：先把这个 <video> 的源清掉。WebView 里挂过视频会在窗口里留下一个
        // SurfaceView 图层，可能盖住原生播放页的画面区域（表现为"有声音没画面"）。
        const v = videoRef.current;
        if (v) { try { v.pause(); v.removeAttribute('src'); v.load(); } catch (e) { /* ignore */ } }
        // WebView 的 <video> 大多不支持 HEVC 硬解；交给内置播放页（ExoPlayer 硬解）
        setStep('写入播放器'); setProgress(0);
        const res = await withTimeout(
          openInSystemPlayer(bytes, `第${idx}集.mp4`, diag,
            (p) => { if (alive()) setProgress(p); }, alive,
            meta),
          90000, '准备播放超时',
        );
        if (!alive()) return;
        setStatus('');
        if (res && res.size != null && Math.abs(Number(res.size) - bytes.length) > 1024) {
          setOpenNote(`文件写入不完整（${res.size}/${bytes.length} 字节），请重试`);
        } else {
          if (res && res.path) fileCacheRef.current.set(idx, { path: res.path });
          const bad = res?.badChunk != null && res.badChunk >= 0 ? ` · 第${res.badChunk}块损坏` : '';
          const secs = res?.ms != null ? (res.ms / 1000).toFixed(1) : '?';
          setOpenNote(`正在内置播放器中播放这一集（准备 ${secs}s）` + bad);
        }
        setSystemOpened(true);
        if (prefetchRef.current) prefetchRef.current(nextOf(idx, episodes));   // 边看边备好下一集
        return;
      }
      const blob = new Blob([bytes], { type: 'video/mp4' });
      const url = URL.createObjectURL(blob);
      if (blobUrlRef.current) URL.revokeObjectURL(blobUrlRef.current);
      blobUrlRef.current = url;
      if (videoRef.current) {
        videoRef.current.src = url;
        videoRef.current.load();
        videoRef.current.play().catch(() => {});
      }
      setStatus('');
    } catch (e) {
      if (!alive()) return;                       // 已被新的点击取代，静默放弃
      const msg = (e && e.message) || '';
      // ABORT_JOB / superseded 都表示"这次请求被新请求取代"，不该弹错误
      if (msg === ABORT_JOB || /superseded/i.test(msg)) return;
      setStatus('error');
      if (e && e.aborted) setError('下载卡住或已中断，请点重试');
      else if (e && e.network) setError('网络请求失败，请重试');
      else if (/超时/.test(msg)) setError('准备视频超时，请点重试');
      else setError(msg || '加载失败');
    } finally {
      clearTimeout(slowTimer);
      if (stallTimer) clearTimeout(stallTimer);
      const a = activeRef.current;
      if (a.id === job) {
        a.done = true;
        if (alive()) setStep('');
      }
      if (ctrlRef.current === ctrl) ctrlRef.current = null;
    }
  }, [episodes, seriesId, seriesTitle, session, stopPrefetch, writeHistory]);

  /** 后台把下一集下载并写好：播完自动连播时基本是秒开 */
  const prefetchEpisode = useCallback(async (idx) => {
    if (!episodes.length || !seriesId) return;
    if (fileCacheRef.current.has(idx) || prefetchingRef.current.has(idx)) return;
    const ep = episodes.find(e => Number(e.vid_index) === Number(idx));
    if (!ep) return;

    const token = ++prefetchTokenRef.current;
    const ctrl = new AbortController();
    prefetchCtrlRef.current = ctrl;
    const alive = () => prefetchTokenRef.current === token;
    prefetchingRef.current.add(Number(idx));
    try {
      const playInfo = await getPlayInfo(ep.vid, seriesId, ep.vid_index);
      if (!alive() || !playInfo.url) return;
      const bytes = await fetchDecryptedBytes(playInfo, null, null, { signal: ctrl.signal });
      if (!alive()) return;
      const written = await saveToCache(bytes, `第${idx}集.mp4`, null, null, alive);
      if (!alive() || !written || !written.path) return;
      fileCacheRef.current.set(Number(idx), { path: written.path });
      // 告诉原生「这一集已就绪」：播完可以直接切过来，不用再等 WebView 响应事件
      armNext(Number(idx), written.path);
    } catch (_) {
      // 预下载失败不影响正常播放：真要看这集时会走完整流程
    } finally {
      prefetchingRef.current.delete(Number(idx));
      if (prefetchCtrlRef.current === ctrl) prefetchCtrlRef.current = null;
    }
  }, [episodes, seriesId]);

  useEffect(() => { prefetchRef.current = prefetchEpisode; }, [prefetchEpisode]);

  /** 取消当前准备：让在跑的任务失效、掐掉下载，回到可重试状态 */
  const cancelCurrent = useCallback(() => {
    jobRef.current++;
    if (ctrlRef.current) { try { ctrlRef.current.abort(); } catch (_) { /* ignore */ } ctrlRef.current = null; }
    stopPrefetch();
    activeRef.current = { idx: 0, id: jobRef.current, done: true };
    setStatus(''); setProgress(0); setStep(''); setSlow(false);
  }, [stopPrefetch]);

  // 播放页播完一集 → 自动接下一集（用 ref 拿最新的回调，避免反复注册监听）
  const playRef = useRef(playEpisode);
  useEffect(() => { playRef.current = playEpisode; }, [playEpisode]);
  const epsRef = useRef(episodes);
  useEffect(() => { epsRef.current = episodes; }, [episodes]);

  useEffect(() => {
    let handle = null;
    try {
      handle = onEnded((ev) => {
        const finished = Number(ev && ev.index) || 0;
        if (finished <= 0) return;
        // 按数组顺序找下一集（vid_index 不一定从 1 连续递增）
        const list = epsRef.current || [];
        const pos = list.findIndex(e => Number(e.vid_index) === finished);
        if (pos < 0 || pos + 1 >= list.length) return;   // 找不到 或 已是最后一集
        const nextIdx = Number(list[pos + 1].vid_index);
        writeHistory(nextIdx);   // 先记进度：后面准备失败也不会把"看到第几集"丢掉
        playRef.current(nextIdx);
      });
    } catch (_) { /* 非原生环境忽略 */ }
    return () => { if (handle && handle.remove) handle.remove(); };
  }, [writeHistory]);

  // 播放页里点「选集」抽屉中的某一集 → 走同一套准备流程
  useEffect(() => {
    let handle = null;
    try {
      handle = onPick((ev) => {
        const picked = Number(ev && ev.index) || 0;
        if (picked > 0) playRef.current(picked);
      });
    } catch (_) { /* 非原生环境忽略 */ }
    return () => { if (handle && handle.remove) handle.remove(); };
  }, []);

  // 播放页自己连播到下一集了（用预下载好的文件直切）→ 同步界面，并接着预下载再下一集
  useEffect(() => {
    let handle = null;
    try {
      handle = onPlaying((ev) => {
        const playing = Number(ev && ev.index) || 0;
        if (playing <= 0) return;
        setCurrent(playing);
        writeHistory(playing);   // 播放页上报的集数是权威值，历史进度一定跟着它走
        // onCreate 上报只做同步，不预下载：当前这一集可能还在下载，避免两路 8MB 并发
        if (!ev?.fromCreate && prefetchRef.current) {
          prefetchRef.current(nextOf(playing, epsRef.current));
        }
      });
    } catch (_) { /* 非原生环境忽略 */ }
    return () => { if (handle && handle.remove) handle.remove(); };
  }, [writeHistory]);

  useEffect(() => {
    // 关键：这里必须用 session.startIndex，不能用 current —— setCurrent 是异步 state，
    // 同一批 effect 里 current 还是上一次渲染的值，历史续播因此总从第 1 集开始。
    if (session) playEpisode(Number(session.startIndex) || 1);
    return () => {
      if (blobUrlRef.current) URL.revokeObjectURL(blobUrlRef.current);
      prefetchTokenRef.current++;
      if (prefetchCtrlRef.current) { try { prefetchCtrlRef.current.abort(); } catch (_) { /* ignore */ } }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session]);

  if (!session) {
    return <div className="page"><div className="empty">请先在浏览或搜索中选择一部剧</div></div>;
  }

  const ep = episodes.find(e => Number(e.vid_index) === Number(current));

  return (
    <div className="page player-page">
      <div className="player-head">
        <button className="btn-back" onClick={onBack}>‹ 返回</button>
        <div className="player-title">
          <b>{session.seriesTitle || ep?.series_title || ''}</b>
          <span>第 {current} 集</span>
        </div>
        <button className={'fav-btn ' + (favorite ? 'on' : '')} onClick={toggleFavorite} disabled={favoriteBusy}
          title={signedIn ? '同步到红果账号收藏' : '先登录红果账号'}>
          {favoriteBusy ? '…' : (favorite ? '★ 已收藏' : '☆ 收藏')}
        </button>
      </div>
      {favoriteNote && <div className="fav-note">{favoriteNote}</div>}

      <div className="video-wrap">
        <video ref={videoRef} controls playsInline autoPlay className="video" />

        {systemOpened && (
          <div className="video-overlay system-open-note">
            <div>{openNote}</div>
            <div className="overlay-sub">播完会自动接下一集，按返回键回到这里</div>
          </div>
        )}

        {status && status !== 'error' && (
          <div className="video-overlay">
            <div className="overlay-spinner" />
            <div>{status === 'loading' ? '正在获取片源…' : '正在准备视频…'}</div>
            {step && <div className="overlay-sub">{step}{progress > 0 ? ` ${progress}%` : ''}</div>}
            {slow && <div className="overlay-sub">网络较慢或已卡住，可取消后重试</div>}
            {slow && <button className="overlay-btn" onClick={cancelCurrent}>取消</button>}
          </div>
        )}
        {status === 'error' && (
          <div className="video-overlay error-overlay">
            <div>加载失败：{error}</div>
            <button onClick={() => playEpisode(current)}>重试</button>
          </div>
        )}
      </div>

      {ep?.title && <div className="ep-desc">{ep.title}</div>}

      <div className="page-head" style={{ marginTop: 16 }}><h3>选集</h3><span className="muted">共 {episodes.length} 集</span></div>
      <div className="ep-grid">
        {episodes.map(e => (
          <button key={e.vid_index}
            className={'ep-btn ' + (Number(e.vid_index) === Number(current) ? 'active' : '')}
            onClick={() => playEpisode(e.vid_index)}>
            {e.vid_index}
          </button>
        ))}
      </div>
    </div>
  );
}
