import React, { useState, useEffect, useRef, useCallback } from 'react';
import { getPlayInfo, fetchDecryptedBytes } from '../api.js';
import { openInSystemPlayer } from '../video-opener.js';

export default function Player({ session, onBack }) {
  const videoRef = useRef(null);
  const blobUrlRef = useRef(null);
  const [current, setCurrent] = useState(1);
  const [status, setStatus] = useState(''); // '' | 'loading' | 'decrypting' | 'error'
  const [error, setError] = useState('');
  const [progress, setProgress] = useState(0);
  const [codec, setCodec] = useState('');
  const [systemOpened, setSystemOpened] = useState(false);
  const [openNote, setOpenNote] = useState('已调用系统播放器播放这一集');
  const cacheRef = useRef(new Map()); // vid_index -> Blob URL

  const episodes = session?.episodes || [];
  const seriesId = session?.seriesId;

  useEffect(() => { if (session?.startIndex) setCurrent(session.startIndex); }, [session]);

  const playEpisode = useCallback(async (idx) => {
    if (!episodes.length || !seriesId) return;
    const ep = episodes.find(e => Number(e.vid_index) === Number(idx));
    if (!ep) return;
    setCurrent(idx);
    setError(''); setProgress(0); setSystemOpened(false);

    // 命中缓存
    if (cacheRef.current.has(idx)) {
      if (blobUrlRef.current) URL.revokeObjectURL(blobUrlRef.current);
      blobUrlRef.current = cacheRef.current.get(idx);
      if (videoRef.current) { videoRef.current.src = blobUrlRef.current; videoRef.current.load(); videoRef.current.play().catch(() => {}); }
      setStatus('');
      return;
    }

    try {
      setStatus('loading');
      const playInfo = await getPlayInfo(ep.vid, seriesId, ep.vid_index);
      if (!playInfo.url) throw new Error('未获取到播放地址');
      setCodec(playInfo.codec || '');

      setStatus('decrypting');
      const diag = {};
      const bytes = await fetchDecryptedBytes(playInfo, (e) => {
        if (e.total) setProgress(Math.round(e.loaded / e.total * 100));
      }, diag);
      const isHevc = /hevc|h265|hvc1|hev1|bytevc/i.test(String(playInfo.codec || ''));
      if (isHevc) {
        // 关键：先把这个 <video> 的源清掉。WebView 里挂过视频会在窗口里留下一个
        // SurfaceView 图层，可能盖住原生播放页的画面区域（表现为"有声音没画面"）。
        const v = videoRef.current;
        if (v) { try { v.pause(); v.removeAttribute('src'); v.load(); } catch (e) { /* ignore */ } }
        // WebView 的 <video> 大多不支持 HEVC 硬解；交给内置播放页（ExoPlayer 硬解）
        // 写文件阶段也会回调进度，避免卡在 100% 一直转圈
        const res = await openInSystemPlayer(bytes, `第${idx}集.mp4`, diag, (p) => setProgress(p));
        setStatus('');
        if (res && res.size != null && Math.abs(Number(res.size) - bytes.length) > 1024) {
          setOpenNote(`文件写入不完整（${res.size}/${bytes.length} 字节），请重试`);
        } else {
          const bad = res?.badChunk != null && res.badChunk >= 0 ? ` · 第${res.badChunk}块损坏` : '';
          const secs = res?.ms != null ? (res.ms / 1000).toFixed(1) : '?';
          setOpenNote(`正在内置播放器中播放这一集（准备 ${secs}s）` + bad);
        }
        setSystemOpened(true);
        return;
      }
      const blob = new Blob([bytes], { type: 'video/mp4' });
      const url = URL.createObjectURL(blob);
      cacheRef.current.set(idx, url);
      if (blobUrlRef.current) URL.revokeObjectURL(blobUrlRef.current);
      blobUrlRef.current = url;
      if (videoRef.current) {
        videoRef.current.src = url;
        videoRef.current.load();
        videoRef.current.play().catch(() => {});
      }
      setStatus('');
    } catch (e) {
      setStatus('error');
      setError(e.message || '加载失败');
    }
  }, [episodes, seriesId]);

  useEffect(() => {
    if (session) playEpisode(current);
    return () => { if (blobUrlRef.current) URL.revokeObjectURL(blobUrlRef.current); };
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
      </div>

      <div className="video-wrap">
        <video ref={videoRef} controls playsInline autoPlay className="video" />

        {systemOpened && (
          <div className="video-overlay system-open-note">
            <div>{openNote}</div>
            <div className="overlay-sub">播放完按返回键回到这里</div>
          </div>
        )}

        {status && (
          <div className="video-overlay">
            <div className="overlay-spinner" />
            <div>{status === 'loading' ? '正在获取片源…' : '正在解密视频…'}</div>
            {progress > 0 && <div className="overlay-progress">{progress}%</div>}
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
      {codec && <div className="muted codec-note">编码：{codec}</div>}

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
