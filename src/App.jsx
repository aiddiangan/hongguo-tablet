import React, { useState, useCallback, useEffect } from 'react';
import Browse from './pages/Browse.jsx';
import Search from './pages/Search.jsx';
import History from './pages/History.jsx';
import Player from './pages/Player.jsx';
import { onLeave } from './video-opener.js';

export default function App() {
  const [tab, setTab] = useState('browse');
  const [playing, setPlaying] = useState(null); // { seriesId, episodes, startIndex, cover, title, badge, episodeCount }

  // 原生播放页被用户退出（系统侧滑返回手势 / 返回键 / 左上角返回）时，
  // 回到首页「浏览」；否则 WebView 还停在黑底的播放 tab，再按返回就退出 APP 了。
  useEffect(() => {
    let handle = null;
    try {
      handle = onLeave(() => setTab('browse'));
    } catch (_) { /* 非原生环境忽略 */ }
    return () => { if (handle && handle.remove) handle.remove(); };
  }, []);

  const openPlayer = useCallback((seriesId, episodes, startIndex, meta = {}) => {
    setPlaying({
      seriesId, episodes, startIndex,
      seriesTitle: meta.title || '',
      cover: meta.cover || '',
      badge: meta.badge || '',
      episodeCount: meta.episodeCount || 0,
    });
    setTab('player');
  }, []);

  const backFromPlayer = useCallback(() => setTab('browse'), []);

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="brand" onClick={() => setTab('browse')}>
          <span className="brand-mark">绿</span>
          <span>绿果叶子</span>
        </div>
        <nav className="app-nav">
          <button className={tab === 'browse' ? 'active' : ''} onClick={() => setTab('browse')}>浏览</button>
          <button className={tab === 'search' ? 'active' : ''} onClick={() => setTab('search')}>搜索</button>
          <button className={tab === 'history' ? 'active' : ''} onClick={() => setTab('history')}>历史</button>
          <button className={tab === 'player' ? 'active' : ''} onClick={() => setTab('player')} disabled={!playing}>播放</button>
        </nav>
      </header>

      <main className="app-main">
        {tab === 'browse' && <Browse onPlay={openPlayer} />}
        {tab === 'search' && <Search onPlay={openPlayer} />}
        {tab === 'history' && <History onPlay={openPlayer} onGoBrowse={() => setTab('browse')} />}
        {tab === 'player' && <Player session={playing} onBack={backFromPlayer} />}
      </main>
    </div>
  );
}
