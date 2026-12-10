'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

const ASPECTS = [
  { value: 'contain', label: 'Fit' },
  { value: 'cover', label: 'Fill' },
  { value: 'stretch', label: 'Stretch' },
];

function pickType(server) {
  if (!server) return 'auto';
  const clean = String(server.url || '').split('?')[0].toLowerCase();
  if (server.type === 'dash' || clean.endsWith('.mpd')) return 'dash';
  if (server.type === 'hls' || clean.endsWith('.m3u8')) return 'hls';
  if (clean.endsWith('.mp4') || clean.endsWith('.webm')) return 'file';
  return server.type || 'auto';
}

export default function Player({ match }) {
  const servers = match.servers || [];
  const [index, setIndex] = useState(0);
  const [aspect, setAspect] = useState('contain');
  const [levels, setLevels] = useState([]);
  const [level, setLevel] = useState(-1);
  const [status, setStatus] = useState(servers.length ? 'loading' : 'empty');
  const [message, setMessage] = useState('');
  const [copied, setCopied] = useState('');
  const [useProxy, setUseProxy] = useState(true);
  const [proxyFailed, setProxyFailed] = useState(false);

  const videoRef = useRef(null);
  const hlsRef = useRef(null);
  const dashRef = useRef(null);
  const server = servers[index];
  const type = pickType(server);
  const blockedByDrm = server?.drm === 'widevine' || server?.drm === 'playready';

  const playbackUrl = useProxy && server?.proxyUrl ? server.proxyUrl : server?.url || '';

  const teardown = useCallback(() => {
    if (hlsRef.current) {
      hlsRef.current.destroy();
      hlsRef.current = null;
    }
    if (dashRef.current) {
      try {
        dashRef.current.reset();
      } catch {
        /* ignore */
      }
      dashRef.current = null;
    }
    const video = videoRef.current;
    if (video) {
      try {
        video.pause();
        video.removeAttribute('src');
        video.load();
      } catch {
        /* ignore */
      }
    }
  }, []);

  useEffect(() => {
    if (!server) {
      setStatus('empty');
      return undefined;
    }

    if (blockedByDrm) {
      setStatus('error');
      setMessage('এই সার্ভারটি Widevine/PlayReady DRM দিয়ে সুরক্ষিত — ব্রাউজারে চলবে না। নিচের M3U লিংকটি VLC/OTT অ্যাপে দিন।');
      return undefined;
    }

    let cancelled = false;
    setLevels([]);
    setLevel(-1);
    setStatus('loading');
    setMessage('');
    teardown();

    const video = videoRef.current;
    if (!video) return undefined;

    const fail = (reason) => {
      if (cancelled) return;
      // first failure while proxying -> retry the raw URL once
      if (useProxy && server.url) {
        setProxyFailed(true);
        setUseProxy(false);
        setMessage('প্রক্সি দিয়ে চালু হলো না — সরাসরি লিংক দিয়ে আবার চেষ্টা করছি।');
        return;
      }
      setStatus('error');
      setMessage(reason || 'স্ট্রিমটি এখনো সাড়া দিচ্ছে না। অন্য সার্ভার চেষ্টা করুন।');
    };

    (async () => {
      try {
        if (type === 'hls') {
          if (video.canPlayType('application/vnd.apple.mpegurl') && !useProxy) {
            video.src = playbackUrl;
            await video.play().catch(() => {});
            if (!cancelled) setStatus('ready');
            return;
          }
          const mod = await import('hls.js');
          const Hls = mod.default || mod;
          if (cancelled) return;
          if (!Hls.isSupported()) {
            if (video.canPlayType('application/vnd.apple.mpegurl')) {
              video.src = playbackUrl;
              if (!cancelled) setStatus('ready');
              return;
            }
            fail('এই ব্রাউজারে HLS সাপোর্ট নেই।');
            return;
          }
          const hls = new Hls({
            enableWorker: true,
            lowLatencyMode: true,
            backBufferLength: 90,
            manifestLoadingRetryDelay: 500,
            manifestLoadingMaxRetry: 2,
            levelLoadingMaxRetry: 2,
            fragLoadingMaxRetry: 3,
          });
          hlsRef.current = hls;
          hls.on(Hls.Events.MANIFEST_PARSED, (_event, data) => {
            if (cancelled) return;
            setLevels((data.levels || []).map((l) => l.height).filter(Boolean));
            setStatus('ready');
            video.play().catch(() => {});
          });
          hls.on(Hls.Events.ERROR, (_event, data) => {
            if (data?.fatal) fail(`${data.details || 'HLS error'} — সার্ভারটি referer/geo ব্লক করতে পারে।`);
          });
          hls.loadSource(playbackUrl);
          hls.attachMedia(video);
          return;
        }

        if (type === 'dash') {
          const mod = await import('dashjs');
          if (cancelled) return;
          const dashjs = mod.default || mod;
          const player = dashjs.MediaPlayer().create();
          dashRef.current = player;
          player.updateSettings({
            streaming: { abr: { initialBitrate: { video: 2500 } } },
            debug: { logLevel: 0 },
          });
          if (server.drm === 'clearkey' && server.kid && server.key) {
            player.setProtectionData({
              'org.w3.clearkey': {
                clearkeys: { [server.kid.toLowerCase()]: server.key.toLowerCase() },
              },
            });
          }
          player.on('error', (event) => fail(event?.error?.message || 'DASH স্ট্রিম লোড হয়নি।'));
          player.initialize(video, playbackUrl, true);
          setStatus('ready');
          return;
        }

        video.src = playbackUrl;
        video.addEventListener('loadeddata', () => setStatus('ready'), { once: true });
        video.addEventListener('error', () => fail('স্ট্রিম লোড হয়নি।'), { once: true });
        await video.play().catch(() => {});
      } catch (error) {
        fail(error?.message);
      }
    })();

    return () => {
      cancelled = true;
      teardown();
    };
  }, [playbackUrl, server, type, useProxy, blockedByDrm, teardown]);

  const onQualityChange = (value) => {
    const target = Number(value);
    setLevel(target);
    if (hlsRef.current) hlsRef.current.currentLevel = target;
  };

  const togglePip = async () => {
    const video = videoRef.current;
    if (!video) return;
    try {
      if (document.pictureInPictureElement) await document.exitPictureInPicture();
      else await video.requestPictureInPicture();
    } catch {
      setMessage('এই ব্রাউজারে PiP সাপোর্ট করছে না।');
    }
  };

  const toggleFullscreen = async () => {
    const stage = videoRef.current?.closest('.player-shell');
    if (!stage) return;
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await stage.requestFullscreen();
    } catch {
      /* ignore */
    }
  };

  const copy = async (text, tag) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(tag);
      setTimeout(() => setCopied(''), 1600);
    } catch {
      setCopied('');
    }
  };

  return (
    <div className="player-shell">
      <div className="player-stage">
        <video
          ref={videoRef}
          className={aspect === 'cover' ? 'cover' : aspect === 'stretch' ? 'stretch' : ''}
          controls
          playsInline
          autoPlay
        />

        {status !== 'ready' ? (
          <div className="player-overlay">
            {status === 'loading' ? (
              <>
                <div className="big">স্ট্রিম লোড হচ্ছে…</div>
                <p>{server?.name}</p>
              </>
            ) : status === 'empty' ? (
              <>
                <div className="big">এই ম্যাচে এখনো সার্ভার যোগ হয়নি</div>
                <p>লাইভ হওয়ার সাথে সাথে সার্ভারগুলো এখানে চলে আসবে।</p>
              </>
            ) : (
              <>
                <div className="big">স্ট্রিম চালু করা গেল না</div>
                <p>{message || 'সার্ভারটি ব্লকড হতে পারে — অন্য সার্ভার বেছে নিন বা নিচের প্লেলিস্ট লিংকটি কপি করুন।'}</p>
                <button type="button" onClick={() => setIndex((i) => (i + 1) % Math.max(servers.length, 1))}>
                  পরের সার্ভার চেষ্টা করুন
                </button>
              </>
            )}
          </div>
        ) : null}
      </div>

      <div className="player-bar">
        <select className="pbtn" value={aspect} onChange={(e) => setAspect(e.target.value)} aria-label="অ্যাসপেক্ট রেশিও">
          {ASPECTS.map((item) => (
            <option key={item.value} value={item.value}>
              {item.label}
            </option>
          ))}
        </select>

        {levels.length > 0 ? (
          <select className="pbtn" value={level} onChange={(e) => onQualityChange(e.target.value)} aria-label="কোয়ালিটি">
            <option value={-1}>Auto</option>
            {levels.map((height, i) => (
              <option key={`${height}-${i}`} value={i}>
                {height}p
              </option>
            ))}
          </select>
        ) : null}

        <button
          type="button"
          className={`pbtn${useProxy ? ' on' : ''}`}
          onClick={() => {
            setProxyFailed(false);
            setUseProxy((v) => !v);
          }}
          title="প্রক্সি বন্ধ করলে সার্ভারের আসল লিংক ব্যবহার হবে"
        >
          {useProxy ? '🛡 প্রক্সি ON' : '⚡ প্রক্সি OFF'}
        </button>

        <button type="button" className="pbtn" onClick={togglePip}>
          ⧉ PiP
        </button>
        <button type="button" className="pbtn" onClick={toggleFullscreen}>
          ⛶ ফুলস্ক্রিন
        </button>
        <button type="button" className="pbtn" onClick={() => copy(window.location.href, 'link')}>
          {copied === 'link' ? '✓ কপি হয়েছে' : '🔗 শেয়ার'}
        </button>
        <span style={{ flex: 1 }} />
        {server ? <span className="tag">{type.toUpperCase()}</span> : null}
        {server?.drm === 'clearkey' ? <span className="tag drm">CLEARKEY</span> : null}
        {blockedByDrm ? <span className="tag drm">DRM</span> : null}
      </div>

      {proxyFailed ? (
        <div className="notice" style={{ margin: '0 0 0', borderRadius: 0, borderLeft: 'none', borderRight: 'none' }}>
          <span aria-hidden>⚠️</span>
          <span>প্রক্সি কাজ করেনি, এখন সরাসরি লিংক দিয়ে চলছে (CORS/referer ব্লক হলে আবার প্রক্সি চালু করুন)।</span>
        </div>
      ) : null}

      {servers.length > 0 ? (
        <div className="servers-panel" style={{ borderTopLeftRadius: 0, borderTopRightRadius: 0, borderTop: 'none' }}>
          <div className="panel-title">
            <span>সার্ভার ({servers.length})</span>
            <span style={{ textTransform: 'none', letterSpacing: 0, color: 'var(--muted)' }}>একটি বেছে নিন</span>
          </div>
          <div className="server-list">
            {servers.map((item, i) => (
              <div
                key={`${item.url}-${i}`}
                role="button"
                tabIndex={0}
                className={`server-item${i === index ? ' active' : ''}`}
                onClick={() => setIndex(i)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') setIndex(i);
                }}
              >
                <span className="idx">{i + 1}</span>
                <span className="meta">
                  <b>{item.name}</b>
                  <span>
                    {pickType(item)} {item.drm === 'clearkey' ? '· clearkey' : ''}
                  </span>
                </span>
                <span style={{ flex: 1 }} />
                <button
                  type="button"
                  className="pbtn"
                  onClick={(event) => {
                    event.stopPropagation();
                    copy(item.url, `url-${i}`);
                  }}
                >
                  {copied === `url-${i}` ? '✓' : 'URL'}
                </button>
              </div>
            ))}
          </div>
          <div className="notice" style={{ marginTop: 4 }}>
            <span aria-hidden>💡</span>
            <span>
              সব সার্ভারই নতুন প্রক্সি দিয়ে চলে — upstream-এর user-agent/referer, CORS এবং http→https মিক্সড কনটেন্ট
              স্বয়ংক্রিয়ভাবে ঠিক করা হয়। ব্রাউজারে না চললে <code>/api/playlist</code> লিংকটি VLC / Smart TV-তে দিন।
            </span>
          </div>
        </div>
      ) : null}
    </div>
  );
}
