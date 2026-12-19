import React, { useState, useCallback, useEffect, useRef } from 'react';
import Home from './pages/Home.jsx';
import Browse from './pages/Browse.jsx';
import Search from './pages/Search.jsx';
import Mine from './pages/Mine.jsx';
import Player from './pages/Player.jsx';
import { onLeave, onPlaying } from './video-opener.js';
import appIcon from './assets/app-icon.png';

// 底部 Tab 图标：线性描边 + 选中态局部实心，配色跟随 currentColor（绿色主题）。
function TabIcon({ name, active }) {
  const common = {
    width: 23, height: 23, viewBox: '0 0 24 24', fill: 'none',
    stroke: 'currentColor', strokeWidth: active ? 2.2 : 1.8,
    strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true,
  };
  if (name === 'home') {
    return (
      <svg {...common}>
        <path d="M3.5 11.2 12 4l8.5 7.2" />
        <path d="M5.5 10.2V20h13v-9.8"
          fill={active ? 'currentColor' : 'none'} stroke={active ? 'none' : 'currentColor'} />
        {!active && <path d="M9.5 20v-6h5v6" />}
      </svg>
    );
  }
  if (name === 'browse') {
    return (
      <svg {...common}>
        <circle cx="12" cy="12" r="9" />
        <path d="M15.6 8.4l-2.1 5.1-5.1 2.1 2.1-5.1 5.1-2.1z"
          fill={active ? 'currentColor' : 'none'} stroke="none" />
      </svg>
    );
  }
  if (name === 'search') {
    return (
      <svg {...common}>
        <circle cx="10.8" cy="10.8" r="6.8" />
        <path d="M16 16l4.4 4.4" />
      </svg>
    );
  }
  return (
    <svg {...common}>
      <circle cx="12" cy="8.2" r="3.6"
        fill={active ? 'currentColor' : 'none'} stroke={active ? 'none' : 'currentColor'} />
      <path d="M4.8 20.6c0-3.7 3.2-5.9 7.2-5.9s7.2 2.2 7.2 5.9" />
    </svg>
  );
}

const TABS = [
  { key: 'home', label: '首页' },
  { key: 'browse', label: '浏览' },
  { key: 'search', label: '搜索' },
  { key: 'mine', label: '我的' },
];

export default function App() {
  const [tab, setTab] = useState('home');
  const [mineTab, setMineTab] = useState('favorites');
  const [playing, setPlaying] = useState(null); // { seriesId, episodes, startIndex, cover, title, badge, episodeCount }
  const [nativePlaying, setNativePlaying] = useState(false);
  const playerOrigin = useRef('home'); // 进入播放器前的页面，返回时回到它

  // 原生播放页被用户退出（系统侧滑返回手势 / 返回键 / 左上角返回）时，
  // 回到首页「浏览」；否则 WebView 还停在黑底的播放 tab，再按返回就退出 APP 了。
  useEffect(() => {
    let hLeave = null, hPlaying = null;
    try {
      hLeave = onLeave(() => { setNativePlaying(false); setTab('home'); });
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
    if (tab !== 'player') playerOrigin.current = tab;
    setPlaying({
      seriesId, episodes, startIndex,
      seriesTitle: meta.title || '',
      cover: meta.cover || '',
      badge: meta.badge || '',
      episodeCount: meta.episodeCount || 0,
    });
    setTab('player');
  }, [tab]);

  const backFromPlayer = useCallback(() => setTab(playerOrigin.current), []);
  const goMineFromPlayer = useCallback(() => setTab('mine'), []);
  const goBrowse = useCallback(() => setTab('browse'), []);
  const goSearch = useCallback(() => setTab('search'), []);
  // 首页「继续观看 → 全部」直接进「我的」页的历史 tab
  const goHistory = useCallback(() => { setMineTab('history'); setTab('mine'); }, []);
  const onTabClick = useCallback((key) => {
    if (key === 'mine') setMineTab('favorites');
    setTab(key);
  }, []);

  return (
    <div className="app-shell">
      {/* 顶部品牌栏只在首页显示，其它页面（浏览/搜索/我的）不再重复展示 */}
      {tab === 'home' && (
        <header className="app-header">
          <div className="brand" onClick={() => setTab('home')}>
            <img className="brand-mark" src={appIcon} alt="绿果叶子" />
            <span>绿果叶子</span>
          </div>
        </header>
      )}

      <main className="app-main">
        {tab === 'home' && <Home onPlay={openPlayer} onSearch={goSearch} onGoHistory={goHistory} />}
        {tab === 'browse' && <Browse onPlay={openPlayer} />}
        {tab === 'search' && <Search onPlay={openPlayer} />}
        {tab === 'mine' && <Mine onPlay={openPlayer} onGoBrowse={goBrowse} initialTab={mineTab} />}
        {tab === 'player' && <Player session={playing} onBack={backFromPlayer} onGoMine={goMineFromPlayer} />}
      </main>

      {tab !== 'player' && (
        <nav className="bottom-tabs" aria-label="主导航">
          {TABS.map(item => (
            <button
              key={item.key}
              className={`bottom-tab ${tab === item.key ? 'active' : ''}`}
              onClick={() => onTabClick(item.key)}
              aria-current={tab === item.key ? 'page' : undefined}
            >
              <TabIcon name={item.key} active={tab === item.key} />
              <span>{item.label}</span>
            </button>
          ))}
        </nav>
      )}
      {nativePlaying && <div className="native-backdrop" aria-hidden="true" />}
    </div>
  );
}
