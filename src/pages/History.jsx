import React, { useState, useEffect, useMemo, useRef } from 'react';
import { getEpisodes } from '../api.js';
import {
  listHistory, recordHistory, updateHistoryEpisodes, removeAnyHistory, clearAllHistory,
  listHiddenHistory,
} from '../history.js';

const TABS = [
  { key: 'all', label: '全部' },
  { key: 'finished', label: '已看完' },
  { key: 'unfinished', label: '未看完' },
];

const SORTS = [
  { key: 'recent', label: '最近观看' },
  { key: 'oldest', label: '最早观看' },
  { key: 'title', label: '按剧名' },
];

function isFinished(h) {
  const total = Number(h.total) || 0;
  return total > 0 && (Number(h.current) || 0) >= total;
}

export default function History({ onPlay, onGoBrowse, cloudItems = [], cloudLoading = false, cloudError = '' }) {
  const [items, setItems] = useState([]);
  const [tab, setTab] = useState('all');
  const [sort, setSort] = useState('recent');
  const [filterOpen, setFilterOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [opening, setOpening] = useState('');
  const [hidden, setHidden] = useState([]);
  const pressTimer = useRef(null);
  const longPressed = useRef(false);

  const refresh = () => { setItems(listHistory()); setHidden(listHiddenHistory()); };
  useEffect(() => {
    refresh();
    return () => clearTimeout(pressTimer.current);
  }, []);

  // 本地记录 + 红果云端记录合并，按 seriesId 去重（云端优先），并过滤掉本地隐藏的条目。
  const merged = useMemo(() => {
    const hiddenSet = new Set((hidden || []).map(String));
    const map = new Map();
    for (const h of items) {
      if (hiddenSet.has(String(h.seriesId))) continue;
      map.set(h.seriesId, { ...h, cloud: false });
    }
    for (const h of (cloudItems || [])) {
      const id = String(h.seriesId);
      if (hiddenSet.has(id)) continue;
      const prev = map.get(h.seriesId);
      // 本地有进度时以本地为准（本地更新更即时），否则用云端条目。
      map.set(h.seriesId, prev ? { ...h, current: prev.current || h.current,
        episodes: prev.episodes, total: prev.total || h.total, cloud: true } : { ...h, cloud: true });
    }
    return [...map.values()];
  }, [items, cloudItems, hidden]);

  const shown = useMemo(() => {
    let arr = merged.filter(h => tab === 'all'
      || (tab === 'finished' ? isFinished(h) : !isFinished(h)));
    if (sort === 'oldest') {
      arr = [...arr].sort((a, b) => (Number(a.updatedAt) || 0) - (Number(b.updatedAt) || 0));
    } else if (sort === 'title') {
      arr = [...arr].sort((a, b) => (a.title || '').localeCompare(b.title || '', 'zh'));
    } else {
      arr = [...arr].sort((a, b) => (Number(b.updatedAt) || 0) - (Number(a.updatedAt) || 0));
    }
    return arr;
  }, [merged, tab, sort]);

  const openItem = async (h) => {
    if (editing) return;
    let episodes = Array.isArray(h.episodes) ? h.episodes : [];
    let total = Number(h.total) || episodes.length;
    if (!episodes.length) {
      setOpening(h.seriesId);
      try {
        const data = await getEpisodes(h.seriesId);
        episodes = data.episodes || [];
        total = Number(data.total) || episodes.length;
      } catch (_) { /* 缓存与接口都拿不到，交给播放页空态 */ }
      setOpening('');
    }
    const cur = Number(h.current) || 1;
    // 分集列表可能已更新 / vid_index 不连续，校验一下：找不到就退回第一集，
    // 否则 playEpisode 里 find 不到这一集会直接 return，表现为"点了没反应"。
    const exists = episodes.some(e => Number(e.vid_index) === Number(cur));
    const start = exists ? cur : (Number(episodes[0]?.vid_index) || 1);
    // 先按缓存的分集秒开续播；再后台刷新分集（追更剧用），不阻塞画面
    onPlay(h.seriesId, episodes, start, {
      cover: h.cover || '',
      title: h.title || '',
      badge: h.badge || '',
      episodeCount: total,
    });
    recordHistory({ seriesId: h.seriesId, episodes, total, current: start });
    // 4 秒后再刷新分集缓存（追更剧用），避开起播时的接口与下载，不阻塞画面
    setTimeout(() => {
      getEpisodes(h.seriesId).then(data => {
        if (data && Array.isArray(data.episodes) && data.episodes.length) {
          updateHistoryEpisodes(h.seriesId, data.episodes, data.total || data.episodes.length);
        }
      }).catch(() => {});
    }, 4000);
  };

  const del = (e, id) => {
    e.stopPropagation();
    removeAnyHistory(id);
    refresh();
  };

  // 长按卡片进入编辑模式（和点「编辑」一样），手指一动就取消，避免误触。
  const startPress = (h) => {
    longPressed.current = false;
    clearTimeout(pressTimer.current);
    pressTimer.current = setTimeout(() => {
      longPressed.current = true;
      setEditing(true);
    }, 550);
  };
  const cancelPress = () => { clearTimeout(pressTimer.current); };
  const onCardClick = (h) => {
    if (longPressed.current) { longPressed.current = false; return; }
    openItem(h);
  };

  return (
    <div className="page history-page">
      <div className="hist-toolbar">
        <div className="hist-tabs">
          {TABS.map(t => (
            <button key={t.key}
              className={'hist-tab ' + (tab === t.key ? 'active' : '')}
              onClick={() => { setTab(t.key); setFilterOpen(false); }}>
              {t.label}
            </button>
          ))}
        </div>
        <div className="hist-tools">
          <div className="filter-wrap">
            <button className={'tool-btn ' + (filterOpen ? 'active' : '')}
              onClick={() => setFilterOpen(v => !v)}>筛选</button>
            {filterOpen && (
              <div className="filter-menu">
                {SORTS.map(s => (
                  <button key={s.key} className={sort === s.key ? 'active' : ''}
                    onClick={() => { setSort(s.key); setFilterOpen(false); }}>
                    {s.label}
                  </button>
                ))}
              </div>
            )}
          </div>
          <button className={'tool-btn ' + (editing ? 'active' : '')}
            onClick={() => { setEditing(v => !v); setConfirmClear(false); }}>
            {editing ? '完成' : '编辑'}
          </button>
        </div>
      </div>

      {editing && (
        <div className="hist-edit-bar">
          <span className="muted">点封面左上角 ✕ 可删除单条记录（含红果云端）</span>
          {confirmClear ? (
            <span className="confirm">
              确定清空全部记录？
              <button className="danger" onClick={() => { clearAllHistory(shown.map(h => h.seriesId)); refresh(); setConfirmClear(false); }}>确定</button>
              <button onClick={() => setConfirmClear(false)}>取消</button>
            </span>
          ) : (
            <button className="clear-btn" onClick={() => setConfirmClear(true)}>清空全部</button>
          )}
        </div>
      )}

      {cloudLoading && <div className="hist-cloud-hint">正在同步红果云端观看记录…</div>}
      {cloudError && <div className="hist-cloud-hint error">{cloudError}</div>}
      {shown.length === 0 ? (
        <div className="hist-empty">
          <div className="empty">{cloudLoading ? '' : (tab === 'all' ? '还没有观看记录' : '这个分类下还没有记录')}</div>
          {!cloudLoading && <button className="primary-btn" onClick={onGoBrowse}>去逛逛</button>}
        </div>
      ) : (
        <div className="hist-grid">
          {shown.map(h => (
            <div key={h.seriesId} className="hist-card"
              onClick={() => onCardClick(h)}
              onTouchStart={() => startPress(h)} onTouchEnd={cancelPress}
              onTouchMove={cancelPress} onTouchCancel={cancelPress}
              onContextMenu={(e) => { e.preventDefault(); setEditing(true); }}>
              <div className="hist-cover">
                {h.cover
                  ? <img src={h.cover} alt={h.title || ''} loading="lazy" />
                  : <div className="cover-ph">暂无封面</div>}
                {h.badge && <span className="hist-badge">{h.badge}</span>}
                {h.cloud && <span className={'hist-badge cloud-badge' + (editing ? ' shifted' : '')}>红果</span>}
                {opening === h.seriesId && <span className="hist-badge loading-badge">加载中…</span>}
                {editing && (
                  <button className="hist-del" onClick={(e) => del(e, h.seriesId)} aria-label="删除">✕</button>
                )}
              </div>
              <div className="hist-title">{h.title || '未命名剧集'}</div>
              <div className="hist-progress">
                <span className="cur">{Number(h.current) || 1}集</span>
                <span className="sep">/</span>
                <span>{h.total ? `${h.total}集` : '更新中'}</span>
                {isFinished(h) && <span className="done">已看完</span>}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
