import React, { useState, useEffect } from 'react';
import { searchSeries, getEpisodes } from '../api.js';
import {
  listSearchHistory, saveSearchTerm, removeSearchTerm, clearSearchHistory,
} from '../search-history.js';

export default function Search({ onPlay }) {
  const [kw, setKw] = useState('');
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [opening, setOpening] = useState('');
  const [history, setHistory] = useState([]);

  useEffect(() => { setHistory(listSearchHistory()); }, []);

  const doSearch = async (e, term) => {
    if (e) e.preventDefault();
    const key = String(term ?? kw).trim();
    if (!key) return;
    setKw(key);
    setLoading(true); setError(''); setResults([]);
    try {
      const res = await searchSeries(key);
      setResults(res.results || []);
      setHistory(saveSearchTerm(key));
      if (!res.results?.length) setError(`没有找到与「${key}」相关的短剧`);
    } catch (err) {
      setError('搜索失败：' + err.message);
    } finally { setLoading(false); }
  };

  const openSeries = async (item) => {
    setOpening(item.series_id);
    try {
      const data = await getEpisodes(item.series_id);
      const badge = item.badge || item.category_name || (item.tags && item.tags[0]) || '';
      onPlay(item.series_id, data.episodes, 1, {
        cover: item.cover || '',
        title: item.series_title || data.series_title || '',
        badge,
        episodeCount: Number(data.total) || (data.episodes || []).length || Number(item.episode_count) || 0,
      });
    } catch (e) {
      setError('拉取分集失败：' + e.message);
    } finally { setOpening(''); }
  };

  return (
    <div className="page">
      <div className="page-head"><h2>搜索</h2></div>
      <form className="search-bar" onSubmit={doSearch}>
        <input value={kw} onChange={e => setKw(e.target.value)} placeholder="输入剧名搜索" aria-label="搜索剧名" />
        <button type="submit" disabled={loading}>{loading ? '搜索中…' : '搜索'}</button>
      </form>

      {history.length > 0 && (
        <div className="search-history">
          <div className="search-history-head">
            <span>搜索历史</span>
            <button type="button" onClick={() => setHistory(clearSearchHistory())}>清空</button>
          </div>
          <div className="search-history-terms">
            {history.map(term => (
              <span className="search-history-term" key={term}>
                <button type="button" onClick={() => doSearch(null, term)}>{term}</button>
                <button type="button" className="search-history-remove"
                  aria-label={`删除搜索历史：${term}`}
                  onClick={() => setHistory(removeSearchTerm(term))}>×</button>
              </span>
            ))}
          </div>
        </div>
      )}

      {error && <div className="alert">{error}</div>}

      {results.length > 0 && (
        <>
          <div className="muted" style={{ margin: '10px 0' }}>找到 {results.length} 部</div>
          <div className="card-grid">
            {results.map(item => (
              <div key={item.series_id} className="drama-card" onClick={() => openSeries(item)}>
                <div className="cover">
                  {item.cover ? <img src={item.cover} alt={item.series_title} loading="lazy" /> : <div className="cover-ph">暂无封面</div>}
                  {opening === item.series_id && <span className="badge loading-badge">加载中…</span>}
                </div>
                <div className="card-title">{item.series_title}</div>
                {item.intro && <div className="card-intro">{item.intro}</div>}
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
