import React, { useState, useEffect, useCallback } from 'react';
import { getRankList, RANK_BOARDS, getEpisodes } from '../api.js';

export default function Rank({ onPlay }) {
  const [board, setBoard] = useState('hot-drama');
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [opening, setOpening] = useState('');

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const res = await getRankList(board);
      setResults(res.results || []);
    } catch (e) {
      setError('榜单加载失败：' + (e?.message || '请重试'));
      setResults([]);
    } finally { setLoading(false); }
  }, [board]);

  useEffect(() => { load(); }, [load]);

  const openSeries = async (item) => {
    setOpening(item.series_id);
    try {
      const data = await getEpisodes(item.series_id);
      const label = (RANK_BOARDS.find(b => b.slug === board) || {}).label || '';
      onPlay(item.series_id, data.episodes || [], 1, {
        cover: item.cover || '',
        title: item.series_title || data.series_title || '',
        badge: label === '全部' ? '榜单' : label,
        isComic: board === 'hot-comic-drama',
        episodeCount: Number(data.total) || (data.episodes || []).length || Number(item.episode_count) || 0,
      });
    } catch (e) {
      setError('拉取分集失败：' + (e?.message || '请重试'));
    } finally { setOpening(''); }
  };

  return (
    <div className="page">
      <div className="cat-tabs">
        {RANK_BOARDS.map(b => (
          <button key={b.slug}
            className={board === b.slug ? 'active' : ''}
            onClick={() => setBoard(b.slug)}>
            {b.label}
          </button>
        ))}
      </div>

      {error && <div className="alert">{error}</div>}
      {loading ? <div className="loading">正在加载榜单…</div> : (
        <div className="rank-list">
          {results.map((item, i) => (
            <div key={item.series_id} className="rank-item" onClick={() => openSeries(item)}>
              <div className={'rank-no ' + (i < 3 ? 'top' : '')}>{item.rank || i + 1}</div>
              <div className="rank-cover">
                {item.cover ? <img src={item.cover} alt={item.series_title} loading="lazy" /> : <div className="cover-ph">暂无封面</div>}
                {opening === item.series_id && <span className="badge loading-badge">加载中…</span>}
              </div>
              <div className="rank-info">
                <div className="rank-title">{item.series_title}</div>
                {item.heat && <div className="rank-heat">{item.heat}</div>}
                {item.intro && <div className="rank-intro">{item.intro}</div>}
                <div className="rank-tags">
                  {item.rating > 0 && <span className="tag rating">★ {item.rating}</span>}
                  {item.episode_count > 0 && <span className="tag">全{item.episode_count}集</span>}
                  {item.tags.slice(0, 2).map((t, j) => <span key={j} className="tag">{t}</span>)}
                </div>
              </div>
            </div>
          ))}
          {!results.length && !error && <div className="empty">这个榜单暂时没有数据</div>}
        </div>
      )}
    </div>
  );
}
