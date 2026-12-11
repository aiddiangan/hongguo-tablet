import React, { useState, useEffect, useRef, useCallback } from 'react';
import { getComicChapters } from '../api.js';
import { recordHistory } from '../history.js';

/**
 * 漫画阅读页：一集（话）= 一组图片，竖向连续铺开，手指上下滑动浏览；
 * 滑到最底部自动进入下一话。漫画是图片，不走视频播放器。
 */
export default function ComicReader({ session, onBack }) {
  const seriesId = session?.seriesId;
  const episodes = session?.episodes || [];
  const [current, setCurrent] = useState(() => Number(session?.startIndex) || 1);
  const [images, setImages] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const bottomRef = useRef(null);      // 末尾哨兵：滚动到它时自动下一话
  const scrollRef = useRef(null);
  const autoRef = useRef(false);       // 本话是否已触发过自动翻集，防重复
  const loadSeq = useRef(0);           // 加载序号，过期结果丢弃

  const metaRef = useRef({});
  metaRef.current = {
    seriesId,
    title: session?.seriesTitle || '',
    cover: session?.cover || '',
    badge: session?.badge || '',
    total: Number(session?.episodeCount || episodes.length) || episodes.length,
    episodes,
  };

  const writeHistory = useCallback((idx) => {
    try {
      const m = metaRef.current || {};
      recordHistory({
        seriesId: m.seriesId, title: m.title || '', cover: m.cover || '',
        badge: m.badge || '', isComic: true, total: m.total || 0,
        current: Number(idx), episodes: m.episodes || [],
      });
    } catch (_) { /* localStorage 不可用不影响阅读 */ }
  }, []);

  /** 取当前话对应的 vid（分集列表里按 vid_index 找） */
  const vidOf = useCallback((idx) => {
    const ep = episodes.find(e => Number(e.vid_index) === Number(idx));
    return ep ? String(ep.vid || '') : '';
  }, [episodes]);

  /** 加载某一话的图片：按 vid 请求，服务端只给当前话时也至少能看第一话 */
  const loadChapter = useCallback(async (idx) => {
    const seq = ++loadSeq.current;
    autoRef.current = false;
    setLoading(true); setError(''); setImages([]);
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
    writeHistory(idx);
    try {
      const vid = vidOf(idx);
      const data = await getComicChapters(seriesId, vid);
      if (seq !== loadSeq.current) return;
      const chapters = data.chapters || [];
      // 优先按 vid 精确匹配，否则用第一话（服务端当前只给当前话）
      let imgs = [];
      if (vid) {
        const hit = chapters.find(c => String(c.vid) === String(vid));
        if (hit) imgs = hit.images;
      }
      if (!imgs.length && chapters[0]) imgs = chapters[0].images;
      if (!imgs.length) setError('这一话暂时没有图片，可能还没上线');
      else setImages(imgs);
    } catch (e) {
      if (seq === loadSeq.current) setError('加载失败：' + (e?.message || '请重试'));
    } finally {
      if (seq === loadSeq.current) setLoading(false);
    }
  }, [seriesId, vidOf, writeHistory]);

  useEffect(() => {
    if (session) {
      const idx = Number(session.startIndex) || 1;
      setCurrent(idx);
      loadChapter(idx);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.seriesId]);

  const curPos = episodes.findIndex(e => Number(e.vid_index) === Number(current));
  const prevIdx = curPos > 0 ? Number(episodes[curPos - 1].vid_index) : 0;
  const nxtIdx = curPos >= 0 && curPos + 1 < episodes.length ? Number(episodes[curPos + 1].vid_index) : 0;

  const goEpisode = useCallback((idx) => {
    if (!idx || Number(idx) === Number(current)) return;
    setCurrent(Number(idx));
    loadChapter(Number(idx));
  }, [current, loadChapter]);

  // 滑到底部哨兵 → 自动下一话
  useEffect(() => {
    if (!images.length || !bottomRef.current) return;
    const io = new IntersectionObserver((entries) => {
      const e = entries[0];
      if (!e.isIntersecting || autoRef.current || loading) return;
      if (!nxtIdx) return;
      autoRef.current = true;
      goEpisode(nxtIdx);
    }, { root: scrollRef.current, rootMargin: '0px 0px 160px 0px', threshold: 0 });
    io.observe(bottomRef.current);
    return () => io.disconnect();
  }, [images.length, loading, nxtIdx, goEpisode]);

  if (!session) return <div className="page"><div className="empty">请先选择一部漫画</div></div>;

  return (
    <div className="comic-reader">
      <div className="comic-head">
        <button className="btn-back" onClick={onBack}>‹ 返回</button>
        <div className="comic-title">
          <b>{session.seriesTitle || ''}</b>
          <span>第 {current} 话</span>
        </div>
      </div>

      <div className="comic-scroll" ref={scrollRef}>
        {loading && <div className="comic-state">正在加载这一话…</div>}
        {error && !loading && (
          <div className="comic-state">
            <div>{error}</div>
            <button onClick={() => loadChapter(current)}>重试</button>
          </div>
        )}
        {!loading && !error && images.map((img, i) => (
          <img key={i} className="comic-page"
            src={img.url} alt={`第${current}话 第${i + 1}页`} loading={i < 2 ? 'eager' : 'lazy'} />
        ))}
        {!loading && !error && images.length > 0 && (
          <div ref={bottomRef} className="comic-bottom">
            {nxtIdx ? (
              <button className="comic-next" onClick={() => goEpisode(nxtIdx)}>
                滑到底了 · 进入下一话（第 {nxtIdx} 话）
              </button>
            ) : <div className="comic-end">已经是最后一话</div>}
          </div>
        )}
      </div>

      <div className="comic-nav">
        <button disabled={!prevIdx} onClick={() => goEpisode(prevIdx)}>‹ 上一话</button>
        <select value={current} onChange={(e) => goEpisode(Number(e.target.value))}>
          {episodes.map(e => (
            <option key={e.vid_index} value={Number(e.vid_index)}>第 {e.vid_index} 话</option>
          ))}
        </select>
        <button disabled={!nxtIdx} onClick={() => goEpisode(nxtIdx)}>下一话 ›</button>
      </div>
    </div>
  );
}
