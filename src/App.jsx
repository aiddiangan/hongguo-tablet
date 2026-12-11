import React, { useState, useCallback, useEffect } from 'react';
import Browse from './pages/Browse.jsx';
import Search from './pages/Search.jsx';
import History from './pages/History.jsx';
import Rank from './pages/Rank.jsx';
import Player from './pages/Player.jsx';
import ComicReader from './pages/ComicReader.jsx';
import { onLeave, onPlaying } from './video-opener.js';
import appIcon from './assets/app-icon.png';

export default function App() {
  const [tab, setTab] = useState('browse');
  const [playing, setPlaying] = useState(null); // { seriesId, episodes, startIndex, cover, title, badge, episodeCount }
  const [nativePlaying, setNativePlaying] = useState(false);

  // 原生播放页被用户退出（系统侧滑返回手势 / 返回键 / 左上角返回）时，
  // 回到首页「浏览」；否则 WebView 还停在黑底的播放 tab，再按返回就退出 APP 了。
  useEffect(() => {
    let hLeave = null, hPlaying = null;
    try {
      hLeave = onLeave(() => { setNativePlaying(false); setTab('browse'); });
    } catch (_) { /* 非原生环境忽略 */ }
    try {
      // 播放页是半透明窗口，起来后把宿主页面压成纯黑：屏幕旋转过渡、
      // 或窗口尚未铺满的短暂帧里，露出的也只会是黑边而不是首页卡片。
      hPlaying = onPlaying(() => setNativePlaying(true));
    } catch (_) { /* 非原生环境忽略 */ }
    return () => {
      if (hLeave && hLeave.remove) hLeave.remove();
      if (hPlaying && hPlaying.remove) hPlaying.remove();
    };
  }, []);

  useEffect(() => {
    document.body.classList.toggle('native-playing', nativePlaying);
    return () => document.body.classList.remove('native-playing');
  }, [nativePlaying]);

  const openPlayer = useCallback((seriesId, episodes, startIndex, meta = {}) => {
    setPlaying({
      seriesId, episodes, startIndex,
      seriesTitle: meta.title || '',
      cover: meta.cover || '',
      badge: meta.badge || '',
      isComic: !!meta.isComic,
      episodeCount: meta.episodeCount || 0,
    });
    // 漫画走图片阅读页（上下滑长图），不走视频播放器
    setTab(meta.isComic ? 'comic' : 'player');
  }, []);

  const backFromPlayer = useCallback(() => setTab('browse'), []);

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="brand" onClick={() => setTab('browse')}>
          <img className="brand-mark" src={appIcon} alt="绿果叶子" />
          <span>绿果叶子</span>
        </div>
        <nav className="app-nav">
          <button className={tab === 'browse' ? 'active' : ''} onClick={() => setTab('browse')}>浏览</button>
          <button className={tab === 'rank' ? 'active' : ''} onClick={() => setTab('rank')}>榜单</button>
          <button className={tab === 'search' ? 'active' : ''} onClick={() => setTab('search')}>搜索</button>
          <button className={tab === 'history' ? 'active' : ''} onClick={() => setTab('history')}>历史</button>
        </nav>
      </header>

      <main className="app-main">
        {tab === 'browse' && <Browse onPlay={openPlayer} />}
        {tab === 'rank' && <Rank onPlay={openPlayer} />}
        {tab === 'search' && <Search onPlay={openPlayer} />}
        {tab === 'history' && <History onPlay={openPlayer} onGoBrowse={() => setTab('browse')} />}
        {tab === 'comic' && <ComicReader session={playing} onBack={backFromPlayer} onPlay={openPlayer} />}
        {tab === 'player' && <Player session={playing} onBack={backFromPlayer} />}
      </main>
      {nativePlaying && <div className="native-backdrop" aria-hidden="true" />}
    </div>
  );
}
