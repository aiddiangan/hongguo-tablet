import React, { useState, useEffect, useRef } from 'react';
import { getEpisodes } from '../api.js';
import {
  getStatus, startLogin, pollLogin, cancelLogin, logout, getFollowing, getReservations,
} from '../account.js';

export default function Mine({ onPlay }) {
  const [status, setStatus] = useState('loading');
  const [account, setAccount] = useState(null);
  const [tab, setTab] = useState('following');
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [qr, setQr] = useState(null);
  const [qrStatus, setQrStatus] = useState('');
  const [opening, setOpening] = useState('');
  const pollTimer = useRef(null);
  const generation = useRef(0);

  const stopPoll = () => {
    if (pollTimer.current) clearTimeout(pollTimer.current);
    pollTimer.current = null;
  };

  const loadList = async (which) => {
    setLoading(true); setError('');
    try {
      const list = which === 'reservations' ? await getReservations() : await getFollowing();
      setRows(list || []);
    } catch (e) {
      setError('同步失败：' + (e.message || '请稍后重试'));
      setRows([]);
    } finally { setLoading(false); }
  };

  const checkStatus = async () => {
    setStatus('loading'); setError('');
    try {
      const result = await getStatus();
      if (result.signedIn) {
        setAccount(result.account);
        setStatus('signed-in');
        await loadList(tab);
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
    setError(''); setQr(null); setQrStatus('正在获取红果登录二维码…');
    try {
      const result = await startLogin();
      if (token !== generation.current) return;
      setQr(result);
      setQrStatus(`请用手机红果 App 扫码，并在手机上确认登录。二维码约 ${result.expiresIn} 秒有效。`);
      pollTimer.current = setTimeout(() => poll(result.loginId, token), 1000);
    } catch (e) {
      if (token !== generation.current) return;
      setQrStatus('');
      setError(e.message || '二维码获取失败，请重试');
    }
  };

  const cancelQr = () => {
    generation.current++;
    stopPoll();
    cancelLogin();
    setQr(null); setQrStatus('');
  };

  const doLogout = async () => {
    generation.current++;
    stopPoll();
    await logout();
    setAccount(null); setRows([]); setStatus('signed-out'); setError('');
  };

  const switchTab = (next) => {
    setTab(next); setRows([]);
    if (status === 'signed-in') loadList(next);
  };

  const openRow = async (row) => {
    setOpening(row.seriesId); setError('');
    try {
      const data = await getEpisodes(row.seriesId);
      const episodes = data.episodes || [];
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
    return () => { generation.current++; stopPoll(); };
  }, []);

  if (status === 'loading') return <div className="page"><div className="loading">正在读取红果账号…</div></div>;

  return (
    <div className="page mine-page">
      {status === 'signed-out' ? (
        <div className="mine-login">
          <div className="page-head"><h2>红果扫码</h2></div>
          <div className="mine-login-card">
            <p>用「红果短剧」App 的扫一扫扫描二维码，在手机上确认后即可登录。</p>
            <p className="mine-warn">只能用「红果短剧」App 扫码，不能用「红果漫画」或抖音、微信等其它 App（会提示“不支持此二维码”）。</p>
            <p className="mine-warn">华为纯血鸿蒙 (HarmonyOS NEXT) 的红果短剧 App 暂时扫不了，会提示不支持，请改用抖音扫码或手机号登录。</p>
            {qr?.image ? (
              <>
                <div className="mine-qr"><img src={qr.image} alt="红果登录二维码" /></div>
                <p className="mine-qr-tip">打开红果短剧 App → 我的 → 右上角扫一扫</p>
                <button className="mine-btn" onClick={cancelQr}>取消扫码</button>
              </>
            ) : (
              <button className="mine-btn primary" onClick={beginQr}>
                {qrStatus ? '重新获取二维码' : '获取登录二维码'}
              </button>
            )}
            {qrStatus && <p className="mine-status">{qrStatus}</p>}
            <p className="mine-note">登录状态由后端保存，下次启动自动恢复。</p>
          </div>
        </div>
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
            <button className={tab === 'following' ? 'active' : ''} onClick={() => switchTab('following')}>追更</button>
            <button className={tab === 'reservations' ? 'active' : ''} onClick={() => switchTab('reservations')}>预约</button>
            <button className="mine-refresh" onClick={() => loadList(tab)} disabled={loading}>{loading ? '同步中…' : '刷新'}</button>
          </div>
          {error && <div className="alert">{error}</div>}
          {loading && rows.length === 0 ? (
            <div className="loading">正在同步红果云端数据…</div>
          ) : rows.length === 0 ? (
            <div className="mine-empty">
              <div className="empty">{tab === 'following' ? '登录后可以追更' : '登录后可以预约'}</div>
              <p className="muted">{tab === 'following'
                ? '追更的剧有更新、预约的剧上线时，会在红果 App 中提醒你。'
                : '这里显示红果账号里已预约但还未上线的剧。'}</p>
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
    </div>
  );
}
