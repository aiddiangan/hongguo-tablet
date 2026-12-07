import React, { useState, useCallback } from 'react';
import Browse from './pages/Browse.jsx';
import Search from './pages/Search.jsx';
import Player from './pages/Player.jsx';

export default function App() {
  const [tab, setTab] = useState('browse');
  const [playing, setPlaying] = useState(null); // { seriesId, episodes }

  const openPlayer = useCallback((seriesId, episodes, startIndex) => {
    setPlaying({ seriesId, episodes, startIndex });
    setTab('player');
  }, []);

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="brand" onClick={() => setTab('browse')}>
          <span className="brand-mark">红</span>
          <span>红果短剧</span>
        </div>
        <nav className="app-nav">
          <button className={tab === 'browse' ? 'active' : ''} onClick={() => setTab('browse')}>浏览</button>
          <button className={tab === 'search' ? 'active' : ''} onClick={() => setTab('search')}>搜索</button>
          <button className={tab === 'player' ? 'active' : ''} onClick={() => setTab('player')} disabled={!playing}>播放</button>
        </nav>
      </header>

      <main className="app-main">
        {tab === 'browse' && <Browse onPlay={openPlayer} />}
        {tab === 'search' && <Search onPlay={openPlayer} />}
        {tab === 'player' && <Player session={playing} onBack={() => setTab('browse')} />}
      </main>
    </div>
  );
}
