import React, { useState, useEffect, useCallback } from 'react';
import { getCategories, browseList, getEpisodes } from '../api.js';
import Rank from './Rank.jsx';

export default function Browse({ onPlay }) {
  const [categories, setCategories] = useState([]);
  const [category, setCategory] = useState('real-drama');
  const [genre, setGenre] = useState('');
  const [page, setPage] = useState(1);
  const [results, setResults] = useState([]);
  const [genres, setGenres] = useState([]);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [opening, setOpening] = useState('');

  useEffect(() => { getCategories().then(setCategories).catch(() => {}); }, []);

  const load = useCallback(async () => {
    // 「榜单」分类由 Rank 组件自行加载，不走分类列表接口
    if (category === 'rank') return;
    setLoading(true); setError('');
    try {
      const res = await browseList({ category, genre, page });
      setResults(res.results || []);
      setGenres(res.genres || []);
      setTotalPages(res.totalPages || 1);
    } catch (e) {
      setError('加载失败：' + e.message); setResults([]);
    } finally { setLoading(false); }
  }, [category, genre, page]);

  useEffect(() => { load(); }, [load]);

  const openSeries = async (item) => {
    setOpening(item.series_id);
    try {
      const data = await getEpisodes(item.series_id);
      const catLabel = (categories.find(c => c.slug === category) || {}).label || '';
      onPlay(item.series_id, data.episodes, 1, {
        cover: item.cover || '',
        title: item.series_title || data.series_title || '',
        badge: catLabel,
        episodeCount: Number(data.total) || (data.episodes || []).length || Number(item.episode_count) || 0,
      });
    } catch (e) {
      setError('拉取分集失败：' + e.message);
    } finally { setOpening(''); }
  };

  return (
    <div className="page">
      <div className="cat-tabs">
        {(categories.length ? categories : [{ slug: 'real-drama', label: '真人剧' }]).map(c => (
          <button key={c.slug}
            className={category === c.slug ? 'active' : ''}
            onClick={() => { setCategory(c.slug); setGenre(''); setPage(1); }}>
            {c.label}
          </button>
        ))}
      </div>

      {category === 'rank' ? <Rank onPlay={onPlay} /> : (
        <>
          {genres.length > 0 && (
            <div className="chip-row">
              <button className={'chip ' + (genre === '' ? 'active' : '')} onClick={() => { setGenre(''); setPage(1); }}>全部</button>
              {genres.map(g => (
                <button key={g.slug} className={'chip ' + (genre === g.slug ? 'active' : '')}
                  onClick={() => { setGenre(g.slug); setPage(1); }}>{g.label}</button>
              ))}
            </div>
          )}

          {error && <div className="alert">{error}</div>}
          {loading ? <div className="loading">正在加载…</div> : (
            <div className="card-grid">
              {results.map(item => (
                <div key={item.series_id} className="drama-card" onClick={() => openSeries(item)}>
                  <div className="cover">
                    {item.cover ? <img src={item.cover} alt={item.series_title} loading="lazy" /> : <div className="cover-ph">暂无封面</div>}
                    {item.episode_count > 0 && <span className="badge">全{item.episode_count}集</span>}
                    {opening === item.series_id && <span className="badge loading-badge">加载中…</span>}
                  </div>
                  <div className="card-title">{item.series_title}</div>
                  {item.intro && <div className="card-intro">{item.intro}</div>}
                  <div className="card-tags">
                    {item.rating > 0 && <span className="tag rating">★ {item.rating}</span>}
                    {item.tags.map((t, i) => <span key={i} className="tag">{t}</span>)}
                  </div>
                </div>
              ))}
            </div>
          )}

          {totalPages > 1 && (
            <div className="pager">
              <button disabled={page <= 1} onClick={() => setPage(p => p - 1)}>‹</button>
              <span>{page} / {totalPages}</span>
              <button disabled={page >= totalPages} onClick={() => setPage(p => p + 1)}>›</button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
