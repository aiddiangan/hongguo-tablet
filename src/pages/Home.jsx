import React, { useState, useEffect, useCallback } from 'react';
import { browseList, getRankList, getEpisodes } from '../api.js';
import { listHistory, recordHistory } from '../history.js';

// 首页分类栏：贴近参考图结构，映射到现有分类/榜单数据源。
const HOME_FEEDS = [
  { key: 'hot', label: '热度精选', category: 'real-drama' },
  { key: 'new', label: '最新短剧', category: 'comic-drama' },
  { key: 'rank', label: '漫剧榜单', category: 'rank', board: 'hot-comic-drama' },
  { key: 'recommend', label: '推荐', category: 'ai-drama' },
];

function Icon({ name, size = 20 }) {
  const base = {
    width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
    stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round',
    strokeLinejoin: 'round', 'aria-hidden': true,
  };
  if (name === 'search') return <svg {...base}><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.6-3.6" /></svg>;
  if (name === 'play') return <svg {...base} fill="currentColor" stroke="none"><path d="M8 5v14l11-7z" /></svg>;
  if (name === 'refresh') return <svg {...base}><path d="M20 11a8 8 0 1 0-2.3 5.7" /><path d="M20 5v6h-6" /></svg>;
  return <svg {...base}><path d="M9 18l6-6-6-6" /></svg>;
}

export default function Home({ onPlay, onSearch, onGoHistory }) {
  const [banner, setBanner] = useState(null);
  const [history, setHistory] = useState([]);
  const [feed, setFeed] = useState('hot');
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [opening, setOpening] = useState('');

  useEffect(() => { setHistory(listHistory().slice(0, 12)); }, []);

  useEffect(() => {
    getRankList('hot-drama').then(r => setBanner((r.results || [])[0] || null)).catch(() => {});
  }, []);

  const load = useCallback(async () => {
    const f = HOME_FEEDS.find(x => x.key === feed) || HOME_FEEDS[0];
    setLoading(true); setError('');
    try {
      const res = f.category === 'rank'
        ? await getRankList(f.board)
        : await browseList({ category: f.category, page: 1 });
      setItems(res.results || []);
    } catch (e) {
      setError('加载失败：' + e.message); setItems([]);
    } finally { setLoading(false); }
  }, [feed]);

  useEffect(() => { load(); }, [load]);

  const openSeries = async (item) => {
    if (!item || !item.series_id) return;
    setOpening(item.series_id);
    try {
      const data = await getEpisodes(item.series_id);
      const list = data.episodes || [];
      onPlay(item.series_id, list, 1, {
        cover: item.cover || '',
        title: item.series_title || data.series_title || '',
        badge: '',
        episodeCount: Number(data.total) || list.length || Number(item.episode_count) || 0,
      });
    } catch (e) {
      setError('拉取分集失败：' + e.message);
    } finally { setOpening(''); }
  };

  const openHistory = async (h) => {
    let list = Array.isArray(h.episodes) ? h.episodes : [];
    if (!list.length) {
      try {
        const d = await getEpisodes(h.seriesId);
        list = d.episodes || [];
      } catch (_) { return; }
    }
    const cur = Number(h.current) || 1;
    const exists = list.some(e => Number(e.vid_index) === Number(cur));
    const start = exists ? cur : (Number(list[0]?.vid_index) || 1);
    const total = Number(h.total) || list.length;
    onPlay(h.seriesId, list, start, {
      cover: h.cover || '', title: h.title || '', badge: h.badge || '', episodeCount: total,
    });
    recordHistory({ seriesId: h.seriesId, episodes: list, total, current: start });
  };

  return (
    <div className="page home-page">
      <button className="home-search" onClick={onSearch}>
        <Icon name="search" size={18} />
        <span>搜索剧名，发现好故事</span>
      </button>

      {banner && (
        <div className="home-banner" onClick={() => openSeries(banner)}>
          {banner.cover ? <img src={banner.cover} alt="" /> : <div className="home-banner-ph" />}
          <div className="home-banner-mask" />
          <div className="home-banner-copy">
            <span className="home-banner-kicker">今日推荐</span>
            <div className="home-banner-title">{banner.series_title}</div>
            <span className="home-banner-ep">
              {Number(banner.episode_count) > 0 ? `全 ${banner.episode_count} 集` : (banner.heat || '')}
            </span>
          </div>
          <button className="home-banner-play" onClick={(e) => { e.stopPropagation(); openSeries(banner); }}>
            <Icon name="play" size={17} /> 播放
          </button>
        </div>
      )}

      {history.length > 0 && (
        <section className="home-section">
          <div className="home-section-head">
            <h3>继续观看</h3>
            <button onClick={onGoHistory}>全部 <Icon name="arrow" size={14} /></button>
          </div>
          <div className="home-continue">
            {history.map(h => {
              const cur = Number(h.current) || 1;
              const total = Number(h.total) || 1;
              const pct = Math.min(100, Math.round((cur / total) * 100));
              return (
                <div key={h.seriesId} className="home-continue-card" onClick={() => openHistory(h)}>
                  <div className="home-continue-cover">
                    {h.cover ? <img src={h.cover} alt="" loading="lazy" /> : <div className="cover-ph">暂无封面</div>}
                  </div>
                  <div className="home-continue-title">{h.title || '未命名'}</div>
                  <div className="home-continue-meta">看到第 {cur} 集</div>
                  <div className="home-progress"><i style={{ width: `${pct}%` }} /></div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      <div className="home-feed-tabs">
        {HOME_FEEDS.map(f => (
          <button key={f.key} className={feed === f.key ? 'active' : ''} onClick={() => setFeed(f.key)}>{f.label}</button>
        ))}
        <button className="home-refresh" onClick={load} aria-label="刷新"><Icon name="refresh" size={17} /></button>
      </div>

      {error && <div className="alert">{error}</div>}
      {loading ? <div className="loading">正在加载…</div> : (
        <div className="home-grid">
          {items.map(item => (
            <div key={item.series_id} className="drama-card" onClick={() => openSeries(item)}>
              <div className="cover">
                {item.cover ? <img src={item.cover} alt={item.series_title} loading="lazy" /> : <div className="cover-ph">暂无封面</div>}
                {Number(item.episode_count) > 0 && <span className="badge">全{item.episode_count}集</span>}
                {opening === item.series_id && <span className="badge loading-badge">加载中…</span>}
              </div>
              <div className="card-title">{item.series_title}</div>
              {item.heat && <div className="home-heat">{item.heat}</div>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
