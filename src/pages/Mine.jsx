import React, { useState, useEffect, useRef } from 'react';
import { getEpisodes } from '../api.js';
import History from './History.jsx';
import {
  getStatus, startLogin, pollLogin, cancelLogin, logout, getFollowing, getReservations,
  sendSmsCode, loginWithSms, continueSmsVerification, getFavorites, getCloudHistory,
  startDouyinLogin, importDouyinCookies,
} from '../account.js';
import { openDouyinLogin, onDouyinLoginResult } from '../video-opener.js';

const EMPTY_TEXT = {
  favorites: '登录后可以收藏',
  following: '登录后可以追更',
  reservations: '登录后可以预约',
};

export default function Mine({ onPlay, onGoBrowse }) {
  const [status, setStatus] = useState('loading');
  const [account, setAccount] = useState(null);
  const [tab, setTab] = useState('favorites');
  const [rows, setRows] = useState([]);
  const [cloudHistory, setCloudHistory] = useState([]);
  const [cloudLoading, setCloudLoading] = useState(false);
  const [cloudError, setCloudError] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [qr, setQr] = useState(null);
  const [qrStatus, setQrStatus] = useState('');
  const [loginMode, setLoginMode] = useState('qr');
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [countdown, setCountdown] = useState(0);
  const [smsBusy, setSmsBusy] = useState(false);
  const [verification, setVerification] = useState(null);
  const [verifyNote, setVerifyNote] = useState('');
  const [opening, setOpening] = useState('');
  const pollTimer = useRef(null);
  const generation = useRef(0);

  const stopPoll = () => {
    if (pollTimer.current) clearTimeout(pollTimer.current);
    pollTimer.current = null;
  };

  useEffect(() => {
    if (countdown <= 0) return undefined;
    const timer = setTimeout(() => setCountdown(value => Math.max(0, value - 1)), 1000);
    return () => clearTimeout(timer);
  }, [countdown]);

  const loadList = async (which) => {
    setLoading(true); setError('');
    try {
      const loaders = { favorites: getFavorites, following: getFollowing, reservations: getReservations };
      const list = await (loaders[which] || getFavorites)();
      setRows(list || []);
    } catch (e) {
      setError('同步失败：' + (e.message || '请稍后重试'));
      setRows([]);
    } finally { setLoading(false); }
  };

  const loadCloudHistory = async () => {
    setCloudLoading(true); setCloudError('');
    try {
      setCloudHistory(await getCloudHistory() || []);
    } catch (e) {
      setCloudHistory([]);
      setCloudError('红果云端历史同步失败：' + (e.message || '请稍后重试'));
    } finally { setCloudLoading(false); }
  };

  const checkStatus = async () => {
    setStatus('loading'); setError('');
    try {
      const result = await getStatus();
      if (result.signedIn) {
        setAccount(result.account);
        setStatus('signed-in');
        await loadList(tab);
        loadCloudHistory();
      } else {
        setAccount(null);
        setStatus('signed-out');
        beginQr();
      }
    } catch (e) {
      setError(e.message || '账号状态读取失败');
      setStatus('signed-out');
    }
  };

  const poll = async (id, token) => {
    if (token !== generation.current) return;
    try {
      const result = await pollLogin(id);
      if (token !== generation.current) return;
      if (result.status === 'pending') {
        setQrStatus('等待手机确认扫码登录…');
        pollTimer.current = setTimeout(() => poll(id, token), 1000);
      } else if (result.status === 'expired') {
        setQr(null); setQrStatus('');
        setError('二维码已过期，请重新获取。');
      } else if (result.status === 'cancelled') {
        setQr(null); setQrStatus('');
      } else if (result.status === 'signed-in') {
        stopPoll();
        setQr(null); setQrStatus('');
        setAccount(result.account);
        setStatus('signed-in');
        await loadList(tab);
        loadCloudHistory();
      }
    } catch (e) {
      if (token !== generation.current) return;
      stopPoll(); setQr(null); setQrStatus('');
      setError(e.message || '扫码登录未完成，请重试');
    }
  };

  const beginQr = async () => {
    stopPoll();
    const token = ++generation.current;
    setError(''); setQr(null); setQrStatus('');
    if (loginMode === 'douyin') {
      // 抖音扫码走独立 WebView：OAuth 授权链必须在浏览器里完成，
      // 成功后原生会把 Cookie 通过 douyinLoginResult 事件回传。
      setQrStatus('正在打开抖音授权页…');
      try {
        const url = await startDouyinLogin();
        await openDouyinLogin(url);
        setQrStatus('已打开抖音授权页。请用抖音 App 扫码并在手机上同意授权。');
      } catch (e) {
        setQrStatus('');
        setError(e.message || '打开抖音授权页失败，请重试');
      }
      return;
    }
    setQrStatus('正在获取登录二维码…');
    try {
      const result = await startLogin();
      if (token !== generation.current) return;
      setQr(result);
      setQrStatus(`请用手机红果短剧 App 或抖音 App 扫码，并在手机上确认登录。二维码约 ${result.expiresIn} 秒有效。`);
      pollTimer.current = setTimeout(() => poll(result.loginId, token), 1000);
    } catch (e) {
      if (token !== generation.current) return;
      setQrStatus('');
      setError(e.message || '二维码获取失败，请重试');
    }
  };

  const switchLoginMode = (next) => {
    if (next === loginMode) return;
    stopPoll();
    generation.current++;
    cancelLogin();
    setQr(null); setQrStatus('');
    setError(''); setVerification(null); setVerifyNote('');
    setLoginMode(next);
  };

  const cancelQr = () => {
    generation.current++;
    stopPoll();
    cancelLogin();
    setQr(null); setQrStatus('');
  };

  const doSendCode = async () => {
    setSmsBusy(true); setError('');
    try {
      const result = await sendSmsCode(phone);
      setCountdown(result.retryAfter);
      setVerification(null); setVerifyNote('');
    } catch (e) {
      setError(e.message || '验证码发送失败');
    } finally { setSmsBusy(false); }
  };

  const finishSmsLogin = async (result) => {
    if (result.status === 'verification_required') {
      setVerification(result.verification);
      return;
    }
    setVerification(null);
    setAccount(result.account);
    setStatus('signed-in');
    setCode('');
    await loadList(tab);
    loadCloudHistory();
  };

  const doSmsLogin = async () => {
    setSmsBusy(true); setError('');
    try {
      await finishSmsLogin(await loginWithSms(phone, code));
    } catch (e) {
      setError(e.message || '短信登录失败');
    } finally { setSmsBusy(false); }
  };

  const doContinueVerification = async () => {
    setSmsBusy(true); setError(''); setVerifyNote('正在向红果确认短信验证…');
    try {
      await finishSmsLogin(await continueSmsVerification(({ attempt }) => {
        setVerifyNote(`正在等待红果确认短信…（第 ${attempt} 次，请稍候）`);
      }));
    } catch (e) {
      setError(e.message || '手机验证未完成');
    } finally { setSmsBusy(false); setVerifyNote(''); }
  };

  const doLogout = async () => {
    generation.current++;
    stopPoll();
    await logout();
    setAccount(null); setRows([]); setCloudHistory([]); setCloudError('');
    setStatus('signed-out'); setError('');
    setPhone(''); setCode(''); setCountdown(0); setVerification(null); setVerifyNote('');
    setLoginMode('qr');
    beginQr();
  };

  const switchTab = (next) => {
    setTab(next); setRows([]);
    if (status === 'signed-in' && next !== 'history') loadList(next);
  };

  const openRow = async (row) => {
    setOpening(row.seriesId); setError('');
    try {
      // 预约里尚未上线的剧没有分集，提前拦截，避免误报"分集列表为空"。
      if (Number(row.publishAt) > Date.now()) {
        const day = new Date(row.publishAt).toLocaleDateString('zh-CN');
        setError(`《${row.title}》预计 ${day} 上线，暂无可播放内容。`);
        return;
      }
      const data = await getEpisodes(row.seriesId);
      const episodes = data.episodes || [];
      if (!episodes.length) {
        setError(`《${row.title}》暂无可播放分集，可能尚未上线。`);
        return;
      }
      const wanted = Number(row.lastEpisode) > 0 ? Number(row.lastEpisode) : 1;
      const start = episodes.some(e => Number(e.vid_index) === wanted) ? wanted : (Number(episodes[0]?.vid_index) || 1);
      onPlay(row.seriesId, episodes, start, {
        cover: row.cover || data.cover || '',
        title: row.title || data.series_title || '',
        episodeCount: Number(data.total) || episodes.length || row.episodeCount,
      });
    } catch (e) {
      setError('打开剧集失败：' + e.message);
    } finally { setOpening(''); }
  };

  useEffect(() => {
    checkStatus();
    const handleDouyin = async ({ cookie }) => {
      stopPoll();
      setQrStatus('正在确认抖音登录…');
      try {
        const result = await importDouyinCookies(cookie);
        if (result.signedIn) {
          setQr(null); setQrStatus(''); setError('');
          setAccount(result.account);
          setStatus('signed-in');
          await loadList(tab);
          loadCloudHistory();
        } else {
          setQr(null); setQrStatus('');
          setError(cookie ? '抖音授权未完成登录，请重试或用短信登录' : '已取消抖音登录');
        }
      } catch (e) {
        setQr(null); setQrStatus('');
        setError(e.message || '抖音登录确认失败');
      }
    };
    const sub = onDouyinLoginResult(handleDouyin);
    return () => {
      generation.current++; stopPoll();
      if (sub && sub.remove) sub.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (status === 'loading') return <div className="page"><div className="loading">正在读取红果账号…</div></div>;

  return (
    <div className="page mine-page">
      {status === 'signed-out' ? (
        <>
          <div className="mine-tabs mine-outer-tabs">
            <button className={tab === 'history' ? '' : 'active'} onClick={() => switchTab('favorites')}>红果登录</button>
            <button className={tab === 'history' ? 'active' : ''} onClick={() => switchTab('history')}>历史</button>
          </div>
          {tab === 'history' ? (
            <History onPlay={onPlay} onGoBrowse={onGoBrowse} />
          ) : (
          <div className="mine-login">
          <div className="mine-login-tabs">
            <button className={loginMode === 'qr' ? 'active' : ''} onClick={() => switchLoginMode('qr')}>红果扫码</button>
            <button className={loginMode === 'douyin' ? 'active' : ''} onClick={() => switchLoginMode('douyin')}>抖音扫码</button>
            <button className={loginMode === 'sms' ? 'active' : ''} onClick={() => switchLoginMode('sms')}>短信登录</button>
          </div>
          <div className="mine-login-card">
            {loginMode === 'qr' || loginMode === 'douyin' ? (
              <>
                {loginMode === 'douyin' ? (
                  <>
                    <p>用「抖音」App 扫描授权页上的二维码，在手机上同意授权后即可登录（和红果官网的“抖音登录”一样）。</p>
                    <p className="mine-warn">登录的是这个抖音账号关联的红果账号；平时用手机号登录红果的，历史和收藏可能不在这个账号上。</p>
                    <p className="mine-qr-tip">打开抖音 App → 首页左上角 / 搜索栏右侧的扫一扫</p>
                    <button className="mine-btn primary" onClick={beginQr}>打开抖音授权页扫码</button>
                  </>
                ) : (
                  <>
                    <p>用「红果短剧」App 或「抖音」App 的扫一扫扫描二维码，在手机上确认后即可登录。</p>
                    <p className="mine-warn">官网二维码现在统一要求用「抖音」App 扫码验证；若红果 App 扫不出，请切到「抖音扫码」或用手机号登录。</p>
                    <p className="mine-warn">华为纯血鸿蒙 (HarmonyOS NEXT) 的 App 暂时扫不了，请改用抖音扫码或手机号登录。</p>
                    {qr?.image ? (
                      <>
                        <div className="mine-qr"><img src={qr.image} alt="登录二维码" /></div>
                        <button className="mine-btn" onClick={cancelQr}>取消扫码</button>
                      </>
                    ) : (
                      <button className="mine-btn primary" onClick={beginQr}>
                        {qrStatus ? '重新获取二维码' : '获取登录二维码'}
                      </button>
                    )}
                  </>
                )}
                {qrStatus && <p className="mine-status">{qrStatus}</p>}
              </>
            ) : (
              <>
                <p>使用与设备绑定的手机号登录，首次登录可能需要上行短信验证。</p>
                <label className="mine-field">
                  <span>手机号</span>
                  <div className="mine-input-row">
                    <span className="mine-prefix">中国大陆 +86</span>
                    <input inputMode="numeric" maxLength={11} placeholder="请输入 11 位手机号"
                      value={phone} onChange={e => setPhone(e.target.value.replace(/\D/g, ''))} />
                  </div>
                </label>
                <label className="mine-field">
                  <span>验证码</span>
                  <div className="mine-input-row">
                    <input inputMode="numeric" maxLength={8} placeholder="请输入验证码"
                      value={code} onChange={e => setCode(e.target.value.replace(/\D/g, ''))} />
                    <button className="mine-code-btn" disabled={smsBusy || countdown > 0 || !/^1\d{10}$/.test(phone)}
                      onClick={doSendCode}>{countdown > 0 ? `${countdown}s 后重发` : '获取验证码'}</button>
                  </div>
                </label>
                {verification && (
                  <div className="mine-verify">
                    <p>红果要求先完成一次手机验证：请用手机只发送<strong>一条</strong>短信 <b>{verification.content}</b> 至 <b>{verification.destination}</b>。</p>
                    <p className="mine-verify-warn">只需发一次。重复发送可能触发风控，导致验证失败。发完后点下方按钮，App 会自动等待红果确认（约 5–90 秒），期间请勿重复发短信。</p>
                    <button className="mine-btn" disabled={smsBusy} onClick={doContinueVerification}>
                      {smsBusy ? '正在确认…' : '已发送短信，继续登录'}
                    </button>
                    {verifyNote && <p className="mine-status">{verifyNote}</p>}
                  </div>
                )}
                <button className="mine-btn primary mine-sms-submit" disabled={smsBusy || !/^1\d{10}$/.test(phone) || !code} onClick={doSmsLogin}>
                  {smsBusy ? '正在登录…' : '登录'}
                </button>
              </>
            )}
            {error && <div className="alert">{error}</div>}
            <p className="mine-note">登录状态由后端保存，下次启动自动恢复。</p>
          </div>
          </div>
          )}
        </>
      ) : (
        <>
          <div className="mine-identity">
            <div className="mine-avatar">{(account?.nickname || '红').slice(0, 1)}</div>
            <div className="mine-identity-copy">
              <strong>{account?.nickname || '红果用户'}</strong>
              <span>已登录红果账号</span>
            </div>
            <button className="mine-btn" onClick={doLogout}>退出登录</button>
          </div>
          <div className="mine-tabs">
            <button className={tab === 'favorites' ? 'active' : ''} onClick={() => switchTab('favorites')}>收藏</button>
            <button className={tab === 'following' ? 'active' : ''} onClick={() => switchTab('following')}>追更</button>
            <button className={tab === 'reservations' ? 'active' : ''} onClick={() => switchTab('reservations')}>预约</button>
            <button className={tab === 'history' ? 'active' : ''} onClick={() => switchTab('history')}>历史</button>
            <button className="mine-refresh" onClick={() => { if (tab === 'history') loadCloudHistory(); else loadList(tab); }} disabled={loading || cloudLoading}>{loading || cloudLoading ? '同步中…' : '刷新'}</button>
          </div>
          {tab === 'history' ? (
            <History onPlay={onPlay} onGoBrowse={onGoBrowse} cloudItems={cloudHistory} cloudLoading={cloudLoading} cloudError={cloudError} />
          ) : (
          <>
          {error && <div className="alert">{error}</div>}
          {loading && rows.length === 0 ? (
            <div className="loading">正在同步红果云端数据…</div>
          ) : rows.length === 0 ? (
            <div className="mine-empty">
              <div className="empty">{EMPTY_TEXT[tab]}</div>
              <p className="muted">这里显示红果账号云端同步的数据，收藏的剧点击即可直接播放。</p>
            </div>
          ) : (
            <div className="mine-list">
              {rows.map(row => (
                <div key={row.seriesId} className="mine-item" onClick={() => openRow(row)}>
                  <div className="mine-cover">
                    {row.cover ? <img src={row.cover} alt="" loading="lazy" /> : <div className="cover-ph">暂无封面</div>}
                    {opening === row.seriesId && <span className="badge loading-badge">加载中…</span>}
                  </div>
                  <div className="mine-item-copy">
                    <div className="mine-item-title">{row.title}</div>
                    <div className="mine-item-meta">
                      {row.episodeCount ? `共 ${row.episodeCount} 集` : '更新中'}
                      {row.lastEpisode ? ` · 看到第 ${row.lastEpisode} 集` : ''}
                      {row.collectedAt ? ` · ${new Date(row.collectedAt).toLocaleDateString('zh-CN')}收藏` : ''}
                      {row.publishAt ? ` · ${new Date(row.publishAt).toLocaleDateString('zh-CN')}上线` : ''}
                    </div>
                    {row.note && <div className="mine-item-note">{row.note}</div>}
                  </div>
                </div>
              ))}
            </div>
          )}
          </>
          )}
        </>
      )}
    </div>
  );
}
