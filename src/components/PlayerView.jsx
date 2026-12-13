import { matchResolvedFile } from '../../server/src/matchResolvedFile.js';
import React, { useRef, useState, useEffect, useCallback } from 'react';
import { m, AnimatePresence } from 'motion/react';
import { EASE_OUT, DURATION } from '../lib/motion';
import { useNavigate } from 'react-router-dom';
import { Play, Pause, RotateCcw, Volume, VolumeX, Maximize, Minimize, Download, Heart, Share, Copy, SkipForward, CircleHelp, CircleCheck, CircleAlert, Trash } from 'kubai-icons-react/duotone';
import { ChevronLeft, ChevronDown } from 'kubai-icons-react';
import { api } from '../lib/api';
import { useAuth } from '../contexts/AuthContext';
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem
} from "@/components/ui/dropdown-menu";

async function sniffMpegTs(url) {
  if (!url) return false;
  try {
    const res = await fetch(url, { headers: { Range: 'bytes=0-187' }, cache: 'no-store', signal: AbortSignal.timeout(5000) });
    if (!res.ok && res.status !== 206) return false;
    const reader = res.body.getReader();
    const { value: buf } = await reader.read();
    await reader.cancel();
    // MPEG-TS packets are 188 bytes starting with sync byte 0x47
    return buf?.[0] === 0x47;
  } catch {
    return false;
  }
}

// mpegts.js honors MediaDataSource.hasAudio only for FLV — TS demux always
// emits AAC. TeraBox dlinks often ship tiny/corrupt AAC frames that crash
// Chrome (~1s in). Swallow audio SourceBuffers so video-only MSE survives.
function installMpegTsAudioBlocker() {
  const targets = [typeof MediaSource !== 'undefined' && MediaSource, typeof globalThis.ManagedMediaSource !== 'undefined' && globalThis.ManagedMediaSource]
    .filter(Boolean);
  if (!targets.length) return () => {};

  const makeNoopSourceBuffer = () => {
    const listeners = Object.create(null);
    const emit = (type) => {
      for (const fn of listeners[type] || []) {
        try { fn(); } catch {}
      }
    };
    return {
      updating: false,
      buffered: { length: 0, start: () => 0, end: () => 0 },
      timestampOffset: 0,
      appendWindowStart: 0,
      appendWindowEnd: Infinity,
      mode: 'segments',
      appendBuffer() {
        this.updating = true;
        queueMicrotask(() => { this.updating = false; emit('updateend'); });
      },
      remove() {
        this.updating = true;
        queueMicrotask(() => { this.updating = false; emit('updateend'); });
      },
      abort() {},
      changeType() {},
      addEventListener(type, fn) {
        (listeners[type] || (listeners[type] = [])).push(fn);
      },
      removeEventListener(type, fn) {
        listeners[type] = (listeners[type] || []).filter((f) => f !== fn);
      },
      dispatchEvent() { return true; },
    };
  };

  const originals = targets.map((MS) => {
    const orig = MS.prototype.addSourceBuffer;
    MS.prototype.addSourceBuffer = function patchedAddSourceBuffer(type) {
      const isAudioOnly =
        /^audio\//i.test(type) ||
        (/mp4a\./i.test(type) && !/(avc1|avc3|hvc1|hev1|av01|vp09|vp8|vp9)/i.test(type));
      if (isAudioOnly) {
        console.warn('[PlayerView] dropping audio SourceBuffer (broken TeraBox AAC):', type);
        return makeNoopSourceBuffer();
      }
      return orig.call(this, type);
    };
    return { MS, orig };
  });

  return () => {
    for (const { MS, orig } of originals) {
      MS.prototype.addSourceBuffer = orig;
    }
  };
}

// Only rewrite TeraBridge/API hosts — never CDN edges (freeterabox, etc.).
// With REDIRECT_SEGMENTS=true the playlist keeps CDN segment URLs; rewriting
// those onto ship.biz.id produces 404s and breaks playback.
const API_HOST_REWRITES = new Set([
  'api.tera-peek.in',
  'tera-peek.in',
  'localhost',
  '127.0.0.1',
]);

function shouldRewriteToApiBase(hostname, apiBaseHost) {
  if (!hostname) return true; // relative
  const host = hostname.toLowerCase();
  if (apiBaseHost && host === apiBaseHost.toLowerCase()) return false;
  if (API_HOST_REWRITES.has(host)) return true;
  if (host.endsWith('.tera-peek.in')) return true;
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) return true; // bare IP / old VPS binds
  return false;
}

function withBrowserFmp4(rawUrl, baseForRelative) {
  // Ask TeraBridge to remux standalone MP4 clips → CMAF fMP4 for hls.js / MSE.
  // Must run even when apiBase is still empty — otherwise the browser gets the
  // APK-style progressive-MP4 playlist and hls.js fails immediately.
  if (!rawUrl) return rawUrl;
  try {
    const urlObj = new URL(rawUrl, baseForRelative || 'https://ship.biz.id');
    const path = urlObj.pathname || '';
    if (
      path.includes('/api/stream/manifest') ||
      path.includes('/api/stream/playlist') ||
      path.includes('/api/stream/segment')
    ) {
      if (!urlObj.searchParams.has('fmt')) {
        urlObj.searchParams.set('fmt', 'fmp4');
      }
    }
    // Preserve relative inputs as absolute only when we had to invent a base.
    if (!baseForRelative && !/^https?:\/\//i.test(rawUrl) && rawUrl.startsWith('/')) {
      return `${urlObj.pathname}${urlObj.search}${urlObj.hash}`;
    }
    return urlObj.toString();
  } catch {
    return rawUrl;
  }
}

function rewriteApiUrl(rawUrl, apiBase) {
  if (!rawUrl) return rawUrl;
  if (!apiBase) return withBrowserFmp4(rawUrl);
  try {
    const apiBaseUrl = new URL(apiBase);
    let urlObj;
    let wasRelative = false;
    try {
      urlObj = new URL(rawUrl);
    } catch {
      // Root-relative playlist/segment paths from TeraBridge
      urlObj = new URL(rawUrl, apiBase);
      wasRelative = true;
    }
    if (!shouldRewriteToApiBase(urlObj.hostname, apiBaseUrl.hostname)) {
      // Always hand HLS.js an absolute URL (relative would hit the SPA origin)
      const abs = wasRelative ? urlObj.toString() : rawUrl;
      return withBrowserFmp4(abs, apiBase);
    }
    urlObj.protocol = apiBaseUrl.protocol;
    urlObj.host = apiBaseUrl.host;
    return withBrowserFmp4(urlObj.toString(), apiBase);
  } catch {
    return withBrowserFmp4(rawUrl, apiBase || undefined);
  }
}

let CachedCustomLoader = null;
function getCustomLoader(Hls) {
  if (CachedCustomLoader) return CachedCustomLoader;
  CachedCustomLoader = class CustomLoader extends Hls.DefaultConfig.loader {
    constructor(config) {
      super(config);
      this.apiBase = config.apiBase || '';
      this.onTranscoding = typeof config.onTranscoding === 'function' ? config.onTranscoding : null;
    }

    load(context, config, callbacks) {
      if (context.url) {
        context.url = rewriteApiUrl(context.url, this.apiBase);
      }
      const onSuccess = callbacks.onSuccess;
      const onError = callbacks.onError;
      callbacks.onSuccess = (response, stats, ctx, networkDetails) => {
        // Manifest 202 JSON ({status:"transcoding"}) arrives as text — surface it.
        try {
          const raw = response?.data;
          if (typeof raw === 'string' && raw.includes('"transcoding"') && !raw.includes('#EXTM3U')) {
            const parsed = JSON.parse(raw);
            if (parsed?.status === 'transcoding' && this.onTranscoding) {
              this.onTranscoding(parsed);
              return;
            }
          }
        } catch { /* not JSON — normal m3u8 */ }
        onSuccess(response, stats, ctx, networkDetails);
      };
      callbacks.onError = (error, ctx, networkDetails) => {
        const status = error?.response?.code || networkDetails?.status || 0;
        if (status === 202 && this.onTranscoding) {
          this.onTranscoding({ status: 'transcoding' });
          return;
        }
        onError(error, ctx, networkDetails);
      };
      super.load(context, config, callbacks);
    }
  };
  return CachedCustomLoader;
}

const HLS_DEBUG = false;
const hlsLog = (...args) => { if (HLS_DEBUG) console.log(...args); };

export default function PlayerView({ video, relatedVideos, onVideoSelect, onBack, onToggleFavorite, onUpdateVideo, onIncrementViewsAndPlays, currentUser, onDeleteVideo, onShareVideo, settings = { autoplay: true, rememberProgress: true, resolution: 'auto' } }) {
  const { apiBase } = useAuth();
  const activeApiBase = apiBase || '';
  const apiBaseRef = useRef(activeApiBase);
  apiBaseRef.current = activeApiBase;
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  const [streamOverride, setStreamOverride] = useState(null);
  const recoveryUsedRef = useRef(false);
  const recoveredAtRef = useRef(null);
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);
  const activeVideoUrl = streamOverride ? streamOverride.videoUrl : video.videoUrl;
  const activeDownloadUrl = streamOverride ? streamOverride.downloadUrl : video.downloadUrl;

  const rememberPlayhead = () => {
    const position = videoRef.current?.currentTime;
    if (position > 0 && !pendingSeekRef.current) pendingSeekRef.current = position;
  };

  const refreshStreamUrls = async () => {
    try {
      let fresh;
      if (currentUser && video.originalUrl) {
        const response = await api.resolveMedia(video.originalUrl, 'stream');
        if (!Array.isArray(response?.files)) return 'failed';
        const file = matchResolvedFile(video, response.files);
        if (!file) return 'missing';
        fresh = { videoUrl: file.stream_url, downloadUrl: file.dlink };
      } else {
        fresh = await api.getShare(video.id, true);
      }
      if (!mountedRef.current) return 'failed';
      const videoUrl = fresh?.videoUrl !== activeVideoUrl ? fresh?.videoUrl : null;
      const downloadUrl = fresh?.downloadUrl || activeDownloadUrl;
      if (!videoUrl && (!downloadUrl || downloadUrl === activeDownloadUrl)) return 'failed';
      rememberPlayhead();
      fallbackLockRef.current = false;
      fallbackAppliedRef.current = false;
      setIsUsingFallback(false);
      setMpegTsUrl(null);
      setFallbackSrc(null);
      setVideoError(null);
      recoveredAtRef.current = pendingSeekRef.current || 0;
      setStreamOverride({ videoUrl, downloadUrl });
      if (currentUser && onUpdateVideo) onUpdateVideo({ ...video, videoUrl: fresh.videoUrl, downloadUrl });
      return 'refreshed';
    } catch (err) {
      return err.status === 410 ? 'missing' : 'failed';
    }
  };

  const videoRef = useRef(null);
  const containerRef = useRef(null);
  const navigate = useNavigate();
  const lastSavedTimeRef = useRef(0);
  
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(() => {
    const saved = parseFloat(localStorage.getItem('teraplay_volume') ?? '1');
    return isNaN(saved) ? 1 : saved;
  });
  const [isMuted, setIsMuted] = useState(false);

  const volumeRef = useRef(volume);
  const isMutedRef = useRef(isMuted);

  useEffect(() => {
    volumeRef.current = volume;
  }, [volume]);

  useEffect(() => {
    isMutedRef.current = isMuted;
  }, [isMuted]);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showControls, setShowControls] = useState(true);
  const [showVolumeSlider, setShowVolumeSlider] = useState(false);
  const volumeAreaRef = useRef(null);

  // Scrubber hover tooltip
  const [scrubHover, setScrubHover] = useState(null); // { pct, time }

  // Skip feedback overlay: { dir: 'fwd'|'bwd', key: number }
  const [skipFeedback, setSkipFeedback] = useState(null);

  // Toast notifications
  const [toasts, setToasts] = useState([]);
  const toastIdRef = useRef(0);

  // HUD play/pause animation
  const [clickAction, setClickAction] = useState(null);

  // Buffering / loading
  const [isBuffering, setIsBuffering] = useState(false);
  const [isInitialLoading, setIsInitialLoading] = useState(true);

  const bufferDebounceRef = useRef(null);

  // Quality / resolution
  const preferredQualityRef = useRef(null);
  const [currentResolution, setCurrentResolution] = useState('Auto');
  const [activeResolution, setActiveResolution] = useState('');
  const [showQualityMenu, setShowQualityMenu] = useState(false);
  const [qualities, setQualities] = useState([]);

  // Shortcuts overlay
  const [showShortcuts, setShowShortcuts] = useState(false);
  const [endedSuggestion, setEndedSuggestion] = useState(null);

  // Ping
  const [ping, setPing] = useState(null);

  // Error
  const [videoError, setVideoError] = useState(null);

  // Increment view/play count when video starts playing
  const playTrackedRef = useRef(false);
  useEffect(() => {
    if (isPlaying && !playTrackedRef.current) {
      playTrackedRef.current = true;
      if (onIncrementViewsAndPlays) {
        onIncrementViewsAndPlays(video.id);
      }
    }
  }, [isPlaying, video.id, onIncrementViewsAndPlays]);

  useEffect(() => {
    playTrackedRef.current = false;
  }, [video.id]);

  // When TeraBox serves fMP4 chunks disguised as HLS .ts, fall back to progressive MP4 / MPEG-TS.
  const [isUsingFallback, setIsUsingFallback] = useState(false);
  // Resolved CDN URL for progressive fallback (skip ship 307 hop).
  const [fallbackSrc, setFallbackSrc] = useState(null);
  // MPEG-TS progressive URL — played via mpegts.js (native <video> cannot demux TS).
  const [mpegTsUrl, setMpegTsUrl] = useState(null);
  // Bump to remount <video> after HLS→progressive so MSE state cannot wedge loads.
  const [mediaEpoch, setMediaEpoch] = useState(0);
  const [retryKey, setRetryKey] = useState(0);
  // Keep trying play() until it sticks (src swap / progress seek abort the first attempt).
  const wantAutoplayRef = useRef(true);
  const mutedAutoplayToastRef = useRef(false);
  const progressRestoredRef = useRef(false);
  const pendingSeekRef = useRef(0);
  const fallbackLockRef = useRef(false);
  const fallbackAppliedRef = useRef(false);
  const mpegtsRef = useRef(null);
  const mediaRecoveriesRef = useRef(0);
  const frameStallRef = useRef({ lastFrames: 0, lastTime: 0, ticks: 0 });
  const [isTranscoding, setIsTranscoding] = useState(false);
  // Prefer TeraBridge browser HLS (fmt=fmp4 remux). Progressive MP4 is fallback
  // only — proxy throughput through the VPS is too low for smooth progressive play.
  const [, setHlsOnlyForId] = useState(null);
  const directFirst = false;
  
  const controlsTimeoutRef = useRef(null);
  const actionTimeoutRef = useRef(null);
  const skipFeedbackTimeoutRef = useRef(null);
  const hlsRef = useRef(null);
  const showToastRef = useRef(null);

  // Refs for keyboard handler — always point to the latest stable callback.
  const handlePlayPauseRef = useRef(null);
  const skipRef = useRef(null);
  const toggleFullscreenRef = useRef(null);
  const toggleMuteRef = useRef(null);

  const saveProgress = (time, duration) => {
    if (!settingsRef.current.rememberProgress || !progressRestoredRef.current || pendingSeekRef.current > 0) return;
    if (!duration || isNaN(duration) || duration <= 0) return;
    if (isNaN(time)) return;
    const pct = Math.round((time / duration) * 100);
    
    if (onUpdateVideo) {
      onUpdateVideo({
        ...video,
        progress: pct
      });
    }

    if (currentUser) {
      if (time > 5 && time < duration * 0.95) {
        api.putProgress(video.id, time).catch(() => {});
      } else if (time >= duration * 0.95 || time <= 0) {
        api.deleteProgress(video.id).catch(() => {});
      }
    } else {
      if (time > 5 && time < duration * 0.95) {
        localStorage.setItem(`progress_${video.id}`, time.toString());
      } else if (time >= duration * 0.95 || time <= 0) {
        localStorage.removeItem(`progress_${video.id}`);
      }
    }
  };

  // Sync resolution when active video changes
  useEffect(() => {
    preferredQualityRef.current = null;
    setCurrentResolution('Auto');
    setQualities([]);
    setShowQualityMenu(false);
    setIsBuffering(false);
    setIsInitialLoading(true);
    setActiveResolution('');
    setVideoError(null);
    setIsUsingFallback(false);
    setFallbackSrc(null);
    setMpegTsUrl(null);
    setMediaEpoch(0);
    setIsTranscoding(false);
    progressRestoredRef.current = false;
    frameStallRef.current = { lastFrames: 0, lastTime: 0, ticks: 0 };
    pendingSeekRef.current = 0;
    mediaRecoveriesRef.current = 0;
    wantAutoplayRef.current = true;
    setEndedSuggestion(null);
  }, [video.id]);

  const applyPendingSeek = useCallback(() => {
    const el = videoRef.current;
    const target = pendingSeekRef.current;
    if (!el || !target || el.readyState < 1 || !(el.duration > 0)) return;
    try {
      el.currentTime = Math.min(target, el.duration);
      pendingSeekRef.current = 0;
      lastSavedTimeRef.current = el.currentTime;
    } catch { /* Retry when the element becomes seekable. */ }
  }, []);

  useEffect(() => {
    let cancelled = false;
    const restore = async () => {
      let time = 0;
      if (settings.rememberProgress) {
        try {
          time = Number(currentUser ? (await api.getProgress(video.id))?.time
            : localStorage.getItem(`progress_${video.id}`));
        } catch { /* Playback remains available offline. */ }
      }
      if (cancelled) return;
      if (progressRestoredRef.current) return;
      progressRestoredRef.current = true;
      if (time > 5 && !pendingSeekRef.current) pendingSeekRef.current = time;
      applyPendingSeek();
    };
    restore();
    return () => { cancelled = true; };
  }, [video.id, currentUser, settings.rememberProgress, applyPendingSeek]);

  // Reset fallback lock during render when video id changes (Strict Mode safe).
  const fallbackLockVideoRef = useRef(video.id);
  if (fallbackLockVideoRef.current !== video.id) {
    fallbackLockVideoRef.current = video.id;
    fallbackLockRef.current = false;
    fallbackAppliedRef.current = false;
  }

  // Toast helper
  const showToast = useCallback((message, type = 'success') => {
    const id = ++toastIdRef.current;
    setToasts(prev => [...prev, { id, message, type }]);
    setTimeout(() => {
      setToasts(prev => prev.filter(t => t.id !== id));
    }, 2800);
  }, []);
  showToastRef.current = showToast;

  // Prefetch the next related manifest so the following play is warm.
  useEffect(() => {
    if (!relatedVideos?.length || !activeApiBase) return;
    const next = relatedVideos.find(
      (v) => v && v.id !== video.id && v.videoUrl && !v.is_directory
    );
    if (!next?.videoUrl) return;
    const ac = new AbortController();
    const timer = setTimeout(() => {
      try {
        const url = rewriteApiUrl(next.videoUrl, activeApiBase);
        fetch(url, { signal: ac.signal, mode: 'cors', credentials: 'omit' }).catch(() => {});
      } catch { /* ignore */ }
    }, 2500);
    return () => {
      clearTimeout(timer);
      ac.abort();
    };
  }, [video.id, relatedVideos, activeApiBase]);

  // Sync fullscreen state from browser events (handles Esc key exit)
  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(!!document.fullscreenElement);
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  // Measure latency (ping) to the API gateway in the background
  useEffect(() => {
    if (!activeApiBase) return undefined;
    let active = true;
    const measurePing = async () => {
      const start = performance.now();
      try {
        // Use GET /healthz — root HEAD returns 405 on TeraBridge
        await fetch(`${activeApiBase}/healthz`, { cache: 'no-store' });
        if (active) setPing(Math.round(performance.now() - start));
      } catch {
        if (active) setPing(-1);
      }
    };

    measurePing();
    const interval = setInterval(measurePing, 30000);
    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [activeApiBase]);

  const handleVolumeAdjustRef = useRef(null);

  // Keep handler refs in sync with latest functions.
  useEffect(() => {
    handlePlayPauseRef.current = handlePlayPause;
    skipRef.current = skip;
    toggleFullscreenRef.current = toggleFullscreen;
    toggleMuteRef.current = toggleMute;
    handleVolumeAdjustRef.current = handleVolumeAdjust;
  });

  // Keyboard Shortcuts — registered once, calls through refs so it always
  // uses the latest handlePlayPause / skip / toggleFullscreen without
  // re-registering the listener on every state change.
  useEffect(() => {
    const handleKeyDown = (e) => {
      // Ignore keys inside inputs
      if (document.activeElement.tagName === 'INPUT' || document.activeElement.tagName === 'TEXTAREA') {
        return;
      }

      switch (e.key.toLowerCase()) {
        case ' ':
          e.preventDefault();
          handlePlayPauseRef.current?.();
          break;
        case 'arrowright':
          e.preventDefault();
          skipRef.current?.(10);
          break;
        case 'arrowleft':
          e.preventDefault();
          skipRef.current?.(-10);
          break;
        case 'arrowup':
          e.preventDefault();
          handleVolumeAdjustRef.current?.(0.05);
          break;
        case 'arrowdown':
          e.preventDefault();
          handleVolumeAdjustRef.current?.(-0.05);
          break;
        case 'f':
          e.preventDefault();
          toggleFullscreenRef.current?.();
          break;
        case 'm':
          e.preventDefault();
          toggleMuteRef.current?.();
          break;
        case '?':
        case '/':
          e.preventDefault();
          setShowShortcuts(prev => !prev);
          break;
        default:
          break;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []); // Empty deps — register once, calls go through refs

  // Handle HLS stream loading or standard playback
  useEffect(() => {
    const videoElement = videoRef.current;
    if (!videoElement) return;

    let hls = null;
    let disposed = false;
    wantAutoplayRef.current = true;
    mutedAutoplayToastRef.current = false;
    setIsPlaying(false);
    setIsInitialLoading(true);
    setActiveResolution('');
    setQualities([]);

    let fallbackStarted = false;
    let transcodePollTimer = null;
    let transcodeAttempts = 0;

    const playSafe = (el) => {
      if (!el || !el.isConnected || disposed || fallbackStarted || !wantAutoplayRef.current) {
        return Promise.resolve();
      }
      return el.play()
        .then(() => {
          if (disposed || fallbackStarted) return;
          setIsPlaying(true);
          setIsInitialLoading(false);
        })
        .catch(async (err) => {
          if (disposed || fallbackStarted || !wantAutoplayRef.current) return;
          // Source swap / seek aborts play() — retry once media settles.
          if (err?.name === 'AbortError') {
            await new Promise((r) => setTimeout(r, 80));
            if (disposed || fallbackStarted || !wantAutoplayRef.current || !el.isConnected || !el.paused) return;
            return playSafe(el);
          }
          // Browser blocked unmuted autoplay (gesture expired after async HLS load).
          if (err?.name === 'NotAllowedError') {
            el.muted = true;
            setIsMuted(true);
            if (!mutedAutoplayToastRef.current) {
              mutedAutoplayToastRef.current = true;
              showToastRef.current?.('Playing muted — click unmute for sound', 'info');
            }
            try {
              await el.play();
              if (!disposed) {
                setIsPlaying(true);
                setIsInitialLoading(false);
              }
            } catch (mutedErr) {
              if (mutedErr?.name !== 'AbortError') {
                hlsLog('Auto-play blocked: ', mutedErr);
              }
            }
            return;
          }
          hlsLog('Auto-play blocked: ', err);
        });
    };

    const resumeIfWanted = () => {
      if (!disposed && !fallbackStarted && wantAutoplayRef.current && videoElement.paused) {
        playSafe(videoElement);
      }
    };
    videoElement.addEventListener('canplay', resumeIfWanted);
    videoElement.addEventListener('seeked', resumeIfWanted);
    videoElement.addEventListener('loadeddata', resumeIfWanted);

    const playDirect = (reason, { sniff = true } = {}) => {
      const direct = activeDownloadUrl;
      if (fallbackLockRef.current || fallbackStarted) return;
      rememberPlayhead();
      fallbackLockRef.current = true;
      fallbackStarted = true;
      console.warn('[PlayerView] Falling back to progressive download:', reason, direct);
      if (hls) {
        try { hls.destroy(); } catch {}
        hls = null;
        hlsRef.current = null;
      }
      if (!direct) {
        setIsUsingFallback(true);
        setVideoError('Stream format is not playable and no direct download link is available.');
        setIsInitialLoading(false);
        return;
      }
      // Use ship /api/download (proxied with TeraBox cookies). Some hosts return
      // progressive MP4; others return MPEG-TS labeled as video/mp4 — sniff first.
      const proxied = rewriteApiUrl(direct, apiBaseRef.current);
      setIsInitialLoading(true);
      if (fallbackAppliedRef.current) return;
      fallbackAppliedRef.current = true;
      setIsUsingFallback(true);
      if (!sniff) {
        // Start immediately; handleVideoError sniffs for MPEG-TS if the browser rejects it.
        setMpegTsUrl(null);
        setFallbackSrc(proxied);
        setMediaEpoch((n) => (n > 0 ? n : 1));
        return;
      }
      sniffMpegTs(proxied).then((isTs) => {
        if (disposed) return;
        if (isTs) {
          console.warn('[PlayerView] Download payload is MPEG-TS — routing through mpegts.js');
          setFallbackSrc(null);
          setMpegTsUrl(proxied);
        } else {
          setMpegTsUrl(null);
          setFallbackSrc(proxied);
        }
        setMediaEpoch((n) => (n > 0 ? n : 1));
      }).catch(() => {
        if (disposed) return;
        setMpegTsUrl(null);
        setFallbackSrc(proxied);
        setMediaEpoch((n) => (n > 0 ? n : 1));
      });
    };

    let recovering = false;
    const recoverLink = async reason => {
      if (disposed || recovering || fallbackStarted) return;
      recovering = true;
      let outcome = 'failed';
      if (!recoveryUsedRef.current) {
        recoveryUsedRef.current = true;
        outcome = await refreshStreamUrls();
      }
      if (disposed || outcome === 'refreshed') return;
      if (outcome !== 'missing' && activeDownloadUrl) {
        playDirect(reason);
      } else {
        setVideoError(outcome === 'missing' ? 'This file is no longer available.' : 'The stream could not be refreshed. Retry playback.');
        setIsInitialLoading(false);
        setIsBuffering(false);
      }
    };
    const nativeError = () => recoverLink('Native stream failed');
    const expires = Number(new URLSearchParams((activeVideoUrl || '').split('?')[1]).get('exp'));
    if (expires && expires <= Date.now() / 1000 && !recoveryUsedRef.current) {
      queueMicrotask(() => recoverLink('Expired stream'));
    } else if (directFirst) {
      playDirect('direct MP4 first', { sniff: false });
    } else if (activeVideoUrl) {
      (async () => {
        try {
          const { default: Hls } = await import('hls.js');
          if (disposed) return;

          if (Hls.isSupported()) {
            const apiBaseNow = apiBaseRef.current;
            const CustomLoader = getCustomLoader(Hls);
            // Prefer starting near a saved resume point so ABR fills the right window.
            const resumeHint = pendingSeekRef.current > 5 ? Math.max(0, pendingSeekRef.current - 2) : 0;
            const scheduleTranscodePoll = () => {
              if (disposed || fallbackStarted) return;
              setIsTranscoding(true);
              setIsInitialLoading(true);
              if (transcodePollTimer) clearTimeout(transcodePollTimer);
              const delay = Math.min(8000, 1500 + transcodeAttempts * 1000);
              transcodeAttempts += 1;
              if (transcodeAttempts > 24) {
                setIsTranscoding(false);
                if (activeDownloadUrl) playDirect('transcoding timed out');
                else setVideoError('Stream is still preparing. Try again shortly.');
                return;
              }
              transcodePollTimer = setTimeout(() => {
                if (disposed || !hls) return;
                try {
                  hls.loadSource(rewriteApiUrl(activeVideoUrl, apiBaseRef.current));
                } catch (e) {
                  console.warn('[PlayerView] Transcode remanifest failed:', e);
                }
              }, delay);
            };

            hls = new Hls({
              maxMaxBufferLength: 90,
              maxBufferLength: 30,
              maxBufferSize: 60 * 1000 * 1000,
              maxBufferHole: 0.5,
              // Server now rewrites EXT-X-MAP — worker mode is safe again.
              enableWorker: true,
              lowLatencyMode: false,
              startLevel: 0,
              startPosition: resumeHint > 0 ? resumeHint : -1,
              abrEwmaDefaultEstimate: 800000,
              abrBandWidthUpFactor: 0.55,
              abrBandWidthFactor: 0.9,
              testBandwidth: false,
              manifestLoadingTimeOut: 8000,
              manifestLoadingMaxRetry: 4,
              manifestLoadingRetryDelay: 500,
              levelLoadingTimeOut: 10000,
              levelLoadingMaxRetry: 4,
              levelLoadingRetryDelay: 500,
              // Cold proxy+remux can exceed 3.5s; abort/retry storms cause buffer holes.
              fragLoadingTimeOut: 15000,
              fragLoadingMaxRetry: 6,
              fragLoadingRetryDelay: 750,
              loader: CustomLoader,
              fLoader: CustomLoader,
              pLoader: CustomLoader,
              apiBase: apiBaseNow,
              onTranscoding: () => scheduleTranscodePoll(),
            });
            hls.loadSource(rewriteApiUrl(activeVideoUrl, apiBaseNow));
            hls.attachMedia(videoElement);
            hlsRef.current = hls;


        hls.on(Hls.Events.MANIFEST_PARSED, () => {
          hlsLog("[PlayerView][HLS] MANIFEST_PARSED levels:", hls.levels?.length);
          setIsTranscoding(false);
          transcodeAttempts = 0;

          // Build menu from real HLS levels. Dedupe by measured height so fake
          // 720↔1080 twins (identical encodes) don't appear as two choices.
          const byHeight = new Map();
          hls.levels.forEach((level, index) => {
            const height = level.height || 0;
            const bitrate = level.bitrate || 0;
            const nameFromAttr = (level.name || '').replace(/^"|"$/g, '');
            const name = height
              ? `${height}p`
              : (nameFromAttr && !/^level\s+\d+$/i.test(nameFromAttr)
                ? nameFromAttr
                : (bitrate
                  ? (bitrate > 1000000
                    ? `${(bitrate / 1000000).toFixed(1)} Mbps`
                    : `${Math.round(bitrate / 1000)} kbps`)
                  : `Level ${index}`));
            const key = height > 0 ? `h:${height}` : `i:${index}`;
            const prev = byHeight.get(key);
            // Prefer higher bitrate when height collides; keep first index otherwise.
            if (!prev || bitrate > (prev.bitrate || 0)) {
              byHeight.set(key, { id: index, name, height, bitrate });
            }
          });
          const uniqueQualities = [
            { id: -1, name: 'Auto' },
            ...[...byHeight.values()].sort((a, b) => (a.height || a.id) - (b.height || b.id)),
          ];
          setQualities(uniqueQualities);

          const preferred = preferredQualityRef.current || settingsRef.current.resolution || 'auto';
          const selected = uniqueQualities.find(q => q.name.toLowerCase() === preferred.toLowerCase());
          const level = selected?.id ?? -1;
          hls.startLevel = level;
          hls.loadLevel = level;
          setCurrentResolution(selected?.name || 'Auto');

          playSafe(videoElement);
        });


        hls.on(Hls.Events.ERROR, (event, data) => {
          const status = data.response?.code || data.networkDetails?.status;
          if ([401, 403, 410].includes(status)) {
            hls?.stopLoad();
            recoverLink(`Expired media link (${status})`);
            return;
          }
          const parseFail =
            data.details === Hls.ErrorDetails.FRAG_PARSING_ERROR ||
            data.details === Hls.ErrorDetails.BUFFER_APPEND_ERROR;

          // Prefer short media recovery, then progressive. Some TeraBox ladders
          // are independent AV1 fMP4 chunks that MSE/HLS.js cannot demux.
          if (parseFail && video.downloadUrl && !fallbackStarted) {
            if (!data.fatal && mediaRecoveriesRef.current < 2 && hls) {
              mediaRecoveriesRef.current += 1;
              try { hls.recoverMediaError(); } catch {}
              return;
            }
            playDirect(`HLS ${data.details}`);
            return;
          }

          if (!data.fatal) {
            return;
          }
          switch (data.type) {
            case Hls.ErrorTypes.NETWORK_ERROR: {
              const code = data.response?.code || data.response?.status || 0;
              if (code === 202) {
                scheduleTranscodePoll();
                break;
              }
              // hls.js has already exhausted its request retries on a fatal error.
              recoverLink(`HLS network error ${code}`);
              break;
            }
            case Hls.ErrorTypes.MEDIA_ERROR:
              if (mediaRecoveriesRef.current < 2) {
                mediaRecoveriesRef.current += 1;
                console.warn("HLS fatal media error — recoverMediaError attempt", mediaRecoveriesRef.current, data.details);
                try { hls.recoverMediaError(); } catch {}
                break;
              }
              console.warn("HLS fatal media error — falling back to direct MP4", data.details);
              playDirect('fatal MEDIA_ERROR after recover');
              break;
            default:
              console.error("HLS fatal unrecoverable error:", data.details || data);
              if (video.downloadUrl) {
                playDirect('fatal HLS error');
              } else {
                setVideoError("HLS playback failed. The proxy server returned an error.");
              }
              break;
          }
        });
      } else if (videoElement.canPlayType('application/vnd.apple.mpegurl')) {
        // Native Safari / iOS — rely on server EXT-X-MAP rewrite.
        videoElement.addEventListener('error', nativeError);
        videoElement.setAttribute('playsinline', 'true');
        videoElement.src = rewriteApiUrl(activeVideoUrl, apiBaseRef.current);
        videoElement.load();
        playSafe(videoElement);
          } else {
            playDirect('HLS unavailable in this browser');
          }
        } catch (err) {
          console.error('[PlayerView] Failed to load hls.js:', err);
          if (!disposed) playDirect('hls.js load failed');
        }
      })();
    } else if (activeDownloadUrl) {
      queueMicrotask(() => { if (!disposed) playDirect('no HLS url'); });
    } else {
      setVideoError('This video has no available stream.');
      setIsInitialLoading(false);
    }

    setCurrentTime(0);

    return () => {
      disposed = true;
      videoElement.removeEventListener('error', nativeError);
      if (!fallbackAppliedRef.current) fallbackLockRef.current = false;
      wantAutoplayRef.current = false;
      videoElement.removeEventListener('canplay', resumeIfWanted);
      videoElement.removeEventListener('seeked', resumeIfWanted);
      videoElement.removeEventListener('loadeddata', resumeIfWanted);
      if (videoElement.currentTime > 0 && settingsRef.current?.rememberProgress) {
        saveProgress(videoElement.currentTime, videoElement.duration);
      }
      if (transcodePollTimer) clearTimeout(transcodePollTimer);
      if (hls) {
        hls.destroy();
        hlsRef.current = null;
      }
      if (bufferDebounceRef.current) {
        clearTimeout(bufferDebounceRef.current);
        bufferDebounceRef.current = null;
      }
    };
    // apiBase is read via ref — remounting on apiBase change aborts in-flight manifest/play.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeVideoUrl, activeDownloadUrl, video.id, retryKey, directFirst]);

  // Progressive MP4 fallback: remounted <video> + React `src`.
  // Do NOT call load() here — it aborts the browser's in-flight download
  // (net::ERR_ABORTED) and leaves the element stuck at readyState 0.
  useEffect(() => {
    if (!isUsingFallback) return undefined;
    const direct = activeDownloadUrl || activeVideoUrl;
    if (!direct) return undefined;
    const el = videoRef.current;
    if (!el) return undefined;

    let cancelled = false;
    wantAutoplayRef.current = true;
    el.volume = volumeRef.current;
    el.muted = isMutedRef.current;

    const tryPlay = () => {
      if (cancelled || !wantAutoplayRef.current || !el.isConnected) return;
      if (el.readyState < 2) return;
      if (!el.paused && el.readyState >= 2) {
        setIsPlaying(true);
        setIsInitialLoading(false);
        return;
      }
      el.play()
        .then(() => {
          if (cancelled) return;
          setIsPlaying(true);
          setIsInitialLoading(false);
        })
        .catch(async (err) => {
          if (cancelled || !wantAutoplayRef.current) return;
          if (err?.name === 'AbortError') return;
          if (err?.name === 'NotAllowedError') {
            el.muted = true;
            setIsMuted(true);
            if (!mutedAutoplayToastRef.current) {
              mutedAutoplayToastRef.current = true;
              showToastRef.current?.('Playing muted — click unmute for sound', 'info');
            }
            try {
              await el.play();
              if (!cancelled) {
                setIsPlaying(true);
                setIsInitialLoading(false);
              }
            } catch {
              /* user must tap play */
            }
          }
        });
    };

    el.addEventListener('canplay', tryPlay);
    el.addEventListener('loadeddata', tryPlay);
    el.addEventListener('seeked', tryPlay);
    if (el.readyState >= 2) tryPlay();

    return () => {
      cancelled = true;
      el.removeEventListener('canplay', tryPlay);
      el.removeEventListener('loadeddata', tryPlay);
      el.removeEventListener('seeked', tryPlay);
    };
  }, [isUsingFallback, mediaEpoch, video.id, activeDownloadUrl, activeVideoUrl]);

  const resetControlsTimer = useCallback(() => {
    setShowControls(true);
    if (controlsTimeoutRef.current) clearTimeout(controlsTimeoutRef.current);
    // Only auto-hide when playing and not buffering
    if (isPlaying && !isBuffering) {
      controlsTimeoutRef.current = setTimeout(() => setShowControls(false), 3000);
    }
  }, [isPlaying, isBuffering]);

  useEffect(() => {
    resetControlsTimer();
    return () => {
      if (controlsTimeoutRef.current) clearTimeout(controlsTimeoutRef.current);
      if (actionTimeoutRef.current) clearTimeout(actionTimeoutRef.current);
      if (skipFeedbackTimeoutRef.current) clearTimeout(skipFeedbackTimeoutRef.current);
    };
  }, [isPlaying, isBuffering, resetControlsTimer]);

  const handlePlayPause = () => {
    if (!videoRef.current) return;
    if (isPlaying) {
      wantAutoplayRef.current = false;
      videoRef.current.pause();
      setIsPlaying(false);
      triggerClickAction('pause');
      saveProgress(videoRef.current.currentTime, videoRef.current.duration);
    } else {
      wantAutoplayRef.current = true;
      setEndedSuggestion(null);
      videoRef.current.play()
        .then(() => setIsPlaying(true))
        .catch(() => setIsPlaying(false));
      triggerClickAction('play');
    }
    resetControlsTimer();
  };

  // ── Suggest next video when the current one ends (no forced autoplay) ──
  const handleEnded = () => {
    setIsPlaying(false);
    setShowControls(true);
    // Clear saved progress — video finished
    saveProgress(0, duration);

    if (!relatedVideos || relatedVideos.length === 0) return;

    // Find the next playable video after the current one
    const currentIdx = relatedVideos.findIndex(v => v.id === video.id);
    const after = relatedVideos.slice(currentIdx + 1);
    const nextVideo = after.find(v => !v.is_directory) || relatedVideos.find(v => !v.is_directory && v.id !== video.id);

    if (nextVideo) {
      setEndedSuggestion(nextVideo);
    }
  };

  const triggerClickAction = (action) => {
    setClickAction(action);
    if (actionTimeoutRef.current) clearTimeout(actionTimeoutRef.current);
    actionTimeoutRef.current = setTimeout(() => {
      setClickAction(null);
    }, 500);
  };

  const handleTimeUpdate = () => {
    if (videoRef.current) {
      const el = videoRef.current;
      const ct = el.currentTime;
      const dur = el.duration;
      setCurrentTime(ct);
      if (recoveredAtRef.current !== null && ct >= recoveredAtRef.current + 10 && !el.seeking && !el.paused) {
        recoveryUsedRef.current = false;
        recoveredAtRef.current = null;
      }

      if (Math.abs(ct - lastSavedTimeRef.current) >= 5) {
        lastSavedTimeRef.current = ct;
        saveProgress(ct, dur);
      }

      // Detect frozen picture while the media clock (scrubber) keeps moving.
      const hls = hlsRef.current;
      if (hls && !el.paused && !el.seeking && el.readyState >= 2) {
        const q = typeof el.getVideoPlaybackQuality === 'function'
          ? el.getVideoPlaybackQuality()
          : null;
        const frames = q?.totalVideoFrames
          ?? el.webkitDecodedFrameCount
          ?? 0;
        const prev = frameStallRef.current;
        if (frames > 0 && ct > prev.lastTime + 0.35) {
          if (frames <= prev.lastFrames) {
            prev.ticks += 1;
            if (prev.ticks >= 3) {
              const cur = hls.currentLevel;
              const nextCap = Math.max(0, (cur >= 0 ? cur : hls.autoLevelCapping) - 1);
              if (hls.autoLevelEnabled && cur > 0) {
                hls.autoLevelCapping = nextCap;
              }
              if (mediaRecoveriesRef.current < 3) {
                mediaRecoveriesRef.current += 1;
                try { hls.recoverMediaError(); } catch {}
              }
              prev.ticks = 0;
            }
          } else {
            prev.ticks = 0;
          }
          prev.lastFrames = frames;
          prev.lastTime = ct;
        } else if (frames > prev.lastFrames) {
          prev.lastFrames = frames;
          prev.ticks = 0;
        }
      }
    }
  };

  const handleDurationChange = () => {
    if (videoRef.current) {
      const dur = videoRef.current.duration;
      hlsLog("[PlayerView] durationchange event fired. duration:", dur);
      if (dur && !isNaN(dur) && dur > 0 && dur !== Infinity) {
        setDuration(dur);
        if (onUpdateVideo) {
          const formatted = formatTime(dur);
          hlsLog("[PlayerView] Formatted duration:", formatted, "current video duration:", video.duration);
          if (video.duration !== formatted) {
            hlsLog("[PlayerView] Triggering onUpdateVideo with duration:", formatted);
            onUpdateVideo({
              ...video,
              duration: formatted
            });
          }
        }
      }
    }
  };

  const syncDecodedResolution = () => {
    const height = videoRef.current?.videoHeight;
    if (height > 0) setActiveResolution(height + 'p');
  };

  const handleLoadedMetadata = async () => {
    if (videoRef.current) {
      // Restore playback rate
      videoRef.current.playbackRate = playbackRate;
      const dur = videoRef.current.duration;
      hlsLog("[PlayerView] loadedmetadata event fired. duration:", dur);
      if (dur && !isNaN(dur) && dur > 0 && dur !== Infinity) {
        setDuration(dur);
        if (onUpdateVideo) {
          const formatted = formatTime(dur);
          hlsLog("[PlayerView] Formatted loaded duration:", formatted, "current video duration:", video.duration);
          if (video.duration !== formatted) {
            hlsLog("[PlayerView] Triggering onUpdateVideo with loaded duration:", formatted);
            onUpdateVideo({
              ...video,
              duration: formatted
            });
          }
        }
      }
      syncDecodedResolution();
      applyPendingSeek();
    }
  };

  const handleScrub = (e) => {
    if (!videoRef.current || !duration) return;
    const clickPercent = parseFloat(e.target.value);
    const newTime = (clickPercent / 100) * duration;
    progressRestoredRef.current = true;
    pendingSeekRef.current = 0;
    videoRef.current.currentTime = newTime;
    setCurrentTime(newTime);
    resetControlsTimer();
  };

  const handleScrubMove = (e) => {
    if (!duration) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const pct = Math.min(Math.max((e.clientX - rect.left) / rect.width, 0), 1);
    setScrubHover({ pct: pct * 100, time: formatTime(pct * duration) });
  };

  const handleSpeedChange = (rate) => {
    setPlaybackRate(rate);
    if (videoRef.current) {
      videoRef.current.playbackRate = rate;
    }
    resetControlsTimer();
  };

  const toggleFullscreen = () => {
    if (!containerRef.current) return;
    if (!document.fullscreenElement) {
      containerRef.current.requestFullscreen()
        .then(() => setIsFullscreen(true))
        .catch(err => console.error("Fullscreen failed: ", err));
    } else {
      document.exitFullscreen();
      setIsFullscreen(false);
    }
    resetControlsTimer();
  };

  const skip = (seconds) => {
    if (videoRef.current) {
      videoRef.current.currentTime = Math.min(
        Math.max(0, videoRef.current.currentTime + seconds),
        duration
      );
      resetControlsTimer();
      // Show skip feedback overlay
      const dir = seconds > 0 ? 'fwd' : 'bwd';
      setSkipFeedback({ dir, key: Date.now() });
      if (skipFeedbackTimeoutRef.current) clearTimeout(skipFeedbackTimeoutRef.current);
      skipFeedbackTimeoutRef.current = setTimeout(() => setSkipFeedback(null), 600);
    }
  };

  const formatTime = (timeInSeconds) => {
    if (isNaN(timeInSeconds)) return '0:00';
    const hrs = Math.floor(timeInSeconds / 3600);
    const mins = Math.floor((timeInSeconds % 3600) / 60);
    const secs = Math.floor(timeInSeconds % 60);
    
    if (hrs > 0) {
      return `${hrs}:${mins < 10 ? '0' : ''}${mins}:${secs < 10 ? '0' : ''}${secs}`;
    }
    return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
  };

  const handleCopyLink = () => {
    const linkToCopy = video.originalUrl || window.location.href;
    navigator.clipboard.writeText(linkToCopy)
      .then(() => showToast('Link copied to clipboard', 'success'))
      .catch(() => showToast('Failed to copy link', 'error'));
  };

  const handleShare = () => {
    if (onShareVideo) {
      onShareVideo(video);
    }
  };

  const handleVolumeChange = (e) => {
    const val = parseFloat(e.target.value);
    setVolume(val);
    setIsMuted(val === 0);
    localStorage.setItem('teraplay_volume', val.toString());
    if (videoRef.current) {
      videoRef.current.volume = val;
      videoRef.current.muted = val === 0;
    }
  };

  const toggleMute = () => {
    if (!videoRef.current) return;
    const newMuted = !isMuted;
    setIsMuted(newMuted);
    videoRef.current.muted = newMuted;
    if (newMuted) {
      setVolume(0);
      localStorage.setItem('teraplay_volume', '0');
    } else {
      const restored = volume > 0 ? volume : 1;
      setVolume(restored);
      localStorage.setItem('teraplay_volume', restored.toString());
      videoRef.current.volume = restored;
    }
  };

  const handleVolumeAdjust = (amount) => {
    if (!videoRef.current) return;
    const currentVol = volumeRef.current;
    const currentMuted = isMutedRef.current;

    let targetVol = currentVol;
    if (currentMuted && amount > 0) {
      targetVol = 0;
    }

    targetVol = Math.min(Math.max(targetVol + amount, 0), 1);
    targetVol = Math.round(targetVol * 100) / 100;

    setVolume(targetVol);
    localStorage.setItem('teraplay_volume', targetVol.toString());
    videoRef.current.volume = targetVol;

    const targetMuted = targetVol === 0;
    setIsMuted(targetMuted);
    videoRef.current.muted = targetMuted;

    showToast(`Volume: ${Math.round(targetVol * 100)}%`, 'info');
  };

  const handleRelatedClick = (relVideo) => {
    onVideoSelect(relVideo);
    navigate(`/player/${relVideo.id}`);
  };

  const handleVideoDoubleClick = (e) => {
    if (!containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const half = rect.width / 2;
    if (x < half) {
      skip(-10);
    } else {
      skip(10);
    }
  };

  // HLS quality switcher — manual picks LOCK loadLevel so ABR cannot undo them.
  // Auto re-enables ABR with a soft-decode height cap (≤720p).
  const handleQualityChange = (quality) => {
    const hls = hlsRef.current;
    if (!hls || !quality) return;
    const auto = quality.id === -1;
    if (!auto && !hls.levels[quality.id]) return;
    preferredQualityRef.current = quality.name;
    setCurrentResolution(quality.name);
    setShowQualityMenu(false);
    hls.autoLevelCapping = -1;
    // nextLevel schedules a switch at a segment boundary, preserving the playhead.
    hls.nextLevel = quality.id;
  };

  // Show buffering only when a stall survives the debounce.
  const handleWaiting = () => {
    
    // Debounce: only show overlay if the stall persists for 750ms.
    // Brief stalls (< 750ms) during normal playback are invisible to the user.
    if (bufferDebounceRef.current) clearTimeout(bufferDebounceRef.current);
    bufferDebounceRef.current = setTimeout(() => {
      // Double-check the video is actually still waiting
      if (videoRef.current && videoRef.current.readyState < 3) {
        setIsBuffering(true);
      }
      bufferDebounceRef.current = null;
    }, 750);
  };

  const handlePlaying = () => {
    // Cancel any pending buffer debounce — playback resumed before the threshold
    if (bufferDebounceRef.current) {
      clearTimeout(bufferDebounceRef.current);
      bufferDebounceRef.current = null;
    }
    setIsBuffering(false);
    setIsPlaying(true);
    setIsInitialLoading(false);

    applyPendingSeek();
  };

  const handleLoadedData = () => {
    setIsInitialLoading(false);
    syncDecodedResolution();
  };

  const handleVideoError = async () => {
    const videoElement = videoRef.current;
    if (!videoElement) return;
    
    console.error("Video element error:", videoElement.error);
    
    // If HLS.js / mpegts.js is active, let them handle their own errors.
    if (hlsRef.current || mpegtsRef.current || (isHlsActive && videoElement.canPlayType('application/vnd.apple.mpegurl'))) {
      return;
    }
    // Ignore abort/empty-src errors during fallback remount.
    if (videoElement.error?.code === 1) return;
    if (!videoElement.currentSrc && !videoElement.src) return;

    if (isUsingFallback && !recoveryUsedRef.current && (video.originalUrl || !currentUser)) {
      recoveryUsedRef.current = true;
      const result = await refreshStreamUrls();
      if (!mountedRef.current || result === 'refreshed') return;
      if (result === 'missing') {
        setVideoError('This file is no longer available.');
        setIsInitialLoading(false);
        return;
      }
    }

    // Original file not playable here (e.g. HEVC upload) — try the HLS ladder once.
    const tryHlsInstead = () => {
      if (!directFirst || !activeVideoUrl) return false;
      console.warn('[PlayerView] Direct MP4 rejected by browser — retrying via HLS');
      fallbackLockRef.current = false;
      fallbackAppliedRef.current = false;
      setVideoError(null);
      setFallbackSrc(null);
      setMpegTsUrl(null);
      setIsUsingFallback(false);
      setIsInitialLoading(true);
      setHlsOnlyForId(video.id);
      setMediaEpoch((n) => n + 1);
      return true;
    };
    
    // Native <video> rejected the progressive URL — often MPEG-TS mislabeled as MP4.
    if (videoElement.error?.code === 4) {
      const candidate = fallbackSrc || rewriteApiUrl(activeDownloadUrl, activeApiBase);
      if (candidate && !mpegTsUrl) {
        sniffMpegTs(candidate).then((isTs) => {
          if (isTs) {
            setVideoError(null);
            setFallbackSrc(null);
            setMpegTsUrl(candidate);
            setIsUsingFallback(true);
            setIsInitialLoading(true);
            setMediaEpoch((n) => n + 1);
            return;
          }
          if (tryHlsInstead()) return;
          setVideoError('This stream format is not supported by the browser player.');
          setIsBuffering(false);
          setIsInitialLoading(false);
        }).catch(() => {
          if (tryHlsInstead()) return;
          setVideoError('This stream format is not supported by the browser player.');
          setIsBuffering(false);
          setIsInitialLoading(false);
        });
        return;
      }
    }
    if (videoElement.error?.code === 3 && tryHlsInstead()) return;

    let errorMsg = "Failed to load video stream.";
    if (videoElement.error) {
      switch (videoElement.error.code) {
        case 1: // MEDIA_ERR_ABORTED
          errorMsg = "Playback aborted by user.";
          break;
        case 2: // MEDIA_ERR_NETWORK
          errorMsg = "Network error while loading video. The proxy server may be unreachable.";
          break;
        case 3: // MEDIA_ERR_DECODE
          errorMsg = "Video playback aborted due to a corruption problem or unsupported format.";
          break;
        case 4: // MEDIA_ERR_SRC_NOT_SUPPORTED
          errorMsg = "This stream format is not supported by the browser player.";
          break;
        default:
          break;
      }
    }
    
    setVideoError(errorMsg);
    setIsBuffering(false);
    setIsInitialLoading(false);
  };

  const isHlsActive = !isUsingFallback && activeVideoUrl && (activeVideoUrl.includes('.m3u8') || activeVideoUrl.includes('/api/stream/manifest'));
  // When fallback is active, React must keep src on the direct MP4 — otherwise
  // a re-render resets it back to the HLS manifest and native playback fails.
  // MPEG-TS is played via mpegts.js MSE — leave <video src> empty in that mode.
  const progressiveSrc = mpegTsUrl
    ? undefined
    : (isUsingFallback
      ? (fallbackSrc || activeDownloadUrl || activeVideoUrl)
      : (!isHlsActive ? activeVideoUrl : undefined));
  // fallbackSrc is already rewritten in playDirect — don't rewrite twice (string
  // churn would reassign <video src> and abort the download).
  const progressiveSrcResolved = !progressiveSrc
    ? undefined
    : (fallbackSrc && progressiveSrc === fallbackSrc
        ? fallbackSrc
        : rewriteApiUrl(progressiveSrc, activeApiBase));

  // MPEG-TS progressive fallback (TeraBridge /api/download often returns TS).
  // TeraBox dlinks ship broken AAC; mpegts.js ignores hasAudio:false for TS, so
  // we also block audio SourceBuffers at the MSE layer.
  useEffect(() => {
    let cancelled = false;
    let uninstallAudioBlocker = null;
    const videoEl = videoRef.current;
    if (!mpegTsUrl || !videoEl) {
      if (!mpegTsUrl && mpegtsRef.current) {
        try {
          mpegtsRef.current.pause();
          mpegtsRef.current.unload();
          mpegtsRef.current.detachMediaElement();
          mpegtsRef.current.destroy();
        } catch {}
        mpegtsRef.current = null;
      }
      return undefined;
    }

    const destroyPlayer = () => {
      if (!mpegtsRef.current) return;
      try {
        mpegtsRef.current.pause();
        mpegtsRef.current.unload();
        mpegtsRef.current.detachMediaElement();
        mpegtsRef.current.destroy();
      } catch {}
      mpegtsRef.current = null;
    };

    (async () => {
      try {
        const mpegts = (await import('mpegts.js')).default;
        if (cancelled) return;
        if (!mpegts?.isSupported?.()) {
          setVideoError('MPEG-TS playback is not supported in this browser.');
          setIsInitialLoading(false);
          return;
        }

        uninstallAudioBlocker = installMpegTsAudioBlocker();
        destroyPlayer();
        videoEl.removeAttribute('src');
        try { videoEl.load(); } catch {}

        const player = mpegts.createPlayer(
          {
            type: 'mse',
            isLive: false,
            url: mpegTsUrl,
            hasAudio: false,
            hasVideo: true,
          },
          {
            // Keep MSE on the main thread so the audio SourceBuffer blocker applies.
            enableWorker: false,
            enableWorkerForMSE: false,
            enableStashBuffer: true,
            stashInitialSize: 512 * 1024,
            lazyLoad: false,
            autoCleanupSourceBuffer: true,
            fixAudioTimestampGap: true,
          }
        );
        player.attachMediaElement(videoEl);
        player.load();
        mpegtsRef.current = player;
        player.on(mpegts.Events.ERROR, (_type, detail) => {
          console.error('[PlayerView][mpegts]', detail);
          if (cancelled) return;
          if (videoEl.videoWidth > 0 && videoEl.readyState >= 2 && !videoEl.error) return;
          setVideoError('MPEG-TS fallback failed to play this stream.');
          setIsInitialLoading(false);
          setIsBuffering(false);
        });

        try {
          await videoEl.play();
          if (!cancelled) setIsPlaying(true);
        } catch {}
        if (!cancelled) {
          setVideoError(null);
          setIsInitialLoading(false);
        }
      } catch (err) {
        console.error('[PlayerView] mpegts setup failed:', err);
        if (!cancelled) {
          setVideoError('Could not start MPEG-TS fallback player.');
          setIsInitialLoading(false);
        }
      }
    })();

    return () => {
      cancelled = true;
      destroyPlayer();
      try { uninstallAudioBlocker?.(); } catch {}
    };
  }, [mpegTsUrl, mediaEpoch, video.id]);
  const progressPercent = duration ? (currentTime / duration) * 100 : 0;

  return (
    <div 
      className="w-full grid grid-cols-1 lg:grid-cols-[1fr_380px] lg:overflow-hidden linear-screenshot-panel relative h-auto lg:h-[calc(100vh-112px)]" 
      onMouseMove={resetControlsTimer}
    >
      {/* Floating Back Button */}
      <div className="absolute top-3 left-3 md:top-5 md:left-5 z-50">
        <button 
          onClick={onBack} 
          className="w-9 h-9 rounded-md bg-black/65 backdrop-blur-md grid place-items-center text-white border border-white/15 hover:bg-black/85 transition-colors cursor-pointer" 
          aria-label="Go back to home"
        >
          <ChevronLeft size={18} trigger="parent" />
        </button>
      </div>

      {/* Video Viewport Column */}
      <section ref={containerRef} className="bg-black relative flex items-center justify-center overflow-hidden w-full aspect-video lg:aspect-auto lg:h-full select-none">
        <video 
          key={`${video.id}-${mediaEpoch}`}
          ref={videoRef}
          src={progressiveSrcResolved}
          className="w-full h-full object-contain cursor-pointer opacity-100"
          onClick={handlePlayPause}
          onDoubleClick={handleVideoDoubleClick}
          onTimeUpdate={handleTimeUpdate}
          onLoadedMetadata={handleLoadedMetadata}
          onDurationChange={handleDurationChange}
          onEnded={handleEnded}
          onError={handleVideoError}
          onWaiting={handleWaiting}
          onPlaying={handlePlaying}
          onResize={syncDecodedResolution}
          onLoadedData={handleLoadedData}
          playsInline
          preload="auto"
        />

        {/* Play/Pause HUD Animation Indicator */}
        {clickAction && (
          <div className="absolute inset-0 flex items-center justify-center z-10 pointer-events-none select-none">
            <div className="w-20 h-20 rounded-full bg-black/55 backdrop-blur-md border border-white/10 flex items-center justify-center text-white animate-hud-ping">
              {clickAction === 'play' ? <Play size={32} className="ml-1" trigger="parent" /> : <Pause size={32} trigger="parent" />}
            </div>
          </div>
        )}

        {/* Skip feedback overlay — left/right flash on double-click or skip button */}
        {skipFeedback && (
          <div
            key={skipFeedback.key}
            className={`absolute inset-y-0 z-10 pointer-events-none flex items-center justify-center w-1/2 ${skipFeedback.dir === 'bwd' ? 'left-0' : 'right-0'}`}
          >
            <div className="flex flex-col items-center gap-1 animate-hud-ping">
              <div className="w-16 h-16 rounded-full bg-white/10 backdrop-blur-sm border border-white/20 grid place-items-center text-white">
                {skipFeedback.dir === 'bwd'
                  ? <RotateCcw size={26} trigger="parent" />
                  : <SkipForward size={26} trigger="parent" />}
              </div>
              <span className="text-white text-xs font-bold bg-black/50 px-2 py-0.5 rounded-full">
                {skipFeedback.dir === 'bwd' ? '-10s' : '+10s'}
              </span>
            </div>
          </div>
        )}

        {/* Initial loading screen with thumbnail cover and center spinner */}
        {isInitialLoading && video.thumbnail && (
          <div className="absolute inset-0 z-30 flex items-center justify-center bg-black animate-fade-in">
            <img 
              src={video.thumbnail} 
              alt={video.title} 
              onError={(e) => {
                const fallback = 'https://i.ibb.co/wbdZsJ5/x.jpg';
                if (e.target.src !== fallback) {
                  e.target.src = fallback;
                }
              }}
              className="w-full h-full object-contain pointer-events-none" 
            />
            <div className="absolute inset-0 bg-black/10 pointer-events-none"></div>
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 pointer-events-none">
              <div className="w-14 h-14 border-4 border-accent border-t-transparent rounded-full animate-spin"></div>
              {isTranscoding && (
                <p className="text-white/90 text-sm font-medium bg-black/50 px-3 py-1.5 rounded-md">
                  Preparing stream…
                </p>
              )}
            </div>
          </div>
        )}

        {/* Ended "Up Next" suggestion overlay */}
        <AnimatePresence>
          {endedSuggestion && !isPlaying && (
            <m.div
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              transition={{ duration: DURATION.fast, ease: EASE_OUT }}
              onClick={(e) => e.stopPropagation()}
              className="absolute inset-0 z-30 flex items-center justify-center bg-black/65 backdrop-blur-sm p-3"
            >
              <div className="w-full max-w-[340px] rounded-xl bg-[#101216]/95 border border-white/10 p-3.5 sm:p-4 shadow-2xl flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-medium uppercase tracking-[0.5px] text-white/60">Up Next</span>
                  <button
                    onClick={() => setEndedSuggestion(null)}
                    className="text-[11px] text-white/50 hover:text-white transition-colors cursor-pointer"
                    aria-label="Dismiss suggestion"
                  >
                    Dismiss
                  </button>
                </div>

                <div
                  className="flex items-center gap-3 cursor-pointer group"
                  onClick={() => handleRelatedClick(endedSuggestion)}
                >
                  <div className="w-20 sm:w-24 aspect-video rounded-md overflow-hidden bg-white/5 border border-white/10 shrink-0">
                    {endedSuggestion.thumbnail && (
                      <img
                        src={endedSuggestion.thumbnail}
                        alt={endedSuggestion.title}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                      />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-[13px] font-medium text-white line-clamp-2 leading-snug group-hover:text-accent transition-colors">
                      {endedSuggestion.title}
                    </div>
                    <div className="text-[11px] font-mono text-white/55 mt-1">
                      {[endedSuggestion.size, endedSuggestion.duration].filter(Boolean).join(' • ')}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 pt-0.5">
                  <button
                    onClick={() => handleRelatedClick(endedSuggestion)}
                    className="linear-btn-primary flex-1 h-8 px-3.5 rounded-full text-[12px] font-medium flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Play size={13} trigger="parent" />
                    <span>Play Next</span>
                  </button>
                  <button
                    onClick={() => {
                      setEndedSuggestion(null);
                      if (videoRef.current) {
                        videoRef.current.currentTime = 0;
                        videoRef.current.play().then(() => setIsPlaying(true)).catch(() => {});
                      }
                    }}
                    className="linear-btn-secondary h-8 px-3 rounded-full text-[12px] font-medium flex items-center justify-center gap-1.5 cursor-pointer !border-white/15 !text-white/90 !bg-white/5 hover:!bg-white/10"
                  >
                    <RotateCcw size={13} trigger="parent" />
                    <span>Replay</span>
                  </button>
                </div>
              </div>
            </m.div>
          )}
        </AnimatePresence>

        {/* buffering loader overlay */}
        {isBuffering && (
          <div className="absolute inset-0 bg-black/85 backdrop-blur-sm z-30 flex flex-col items-center justify-center gap-4 animate-fade-in text-center">
            <div className="w-12 h-12 border-4 border-accent border-t-transparent rounded-full animate-spin"></div>
            <p className="text-sm font-semibold tracking-wide text-fg">
              Buffering stream...
            </p>
          </div>
        )}

        {/* Video Load Error Overlay */}
        {videoError && (
          <div className="absolute inset-0 bg-black/90 backdrop-blur-sm z-30 flex flex-col items-center justify-center p-6 text-center gap-4 animate-fade-in">
            <div className="w-12 h-12 rounded-full bg-rose-500/10 border border-rose-500/20 grid place-items-center text-rose-400 select-none">
              <CircleAlert size={24} trigger="parent" />
            </div>
            <div className="select-none">
              <h4 className="font-bold text-fg mb-1 text-sm md:text-base">Stream Loading Failed</h4>
              <p className="text-xs text-muted max-w-xs leading-relaxed">{videoError}</p>
            </div>
            {(video.originalUrl || activeVideoUrl || activeDownloadUrl) && (
              <button 
                onClick={async () => {
                  fallbackLockRef.current = false;
                  fallbackAppliedRef.current = false;
                  setIsUsingFallback(false);
                  setFallbackSrc(null);
                  setMpegTsUrl(null);
                  setVideoError(null);
                  setIsInitialLoading(true);
                  setHlsOnlyForId(null);
                  rememberPlayhead();
                  recoveryUsedRef.current = false;
                  if (await refreshStreamUrls() === 'missing') {
                    setVideoError('This file is no longer available.');
                    setIsInitialLoading(false);
                    return;
                  }
                  setMediaEpoch((n) => n + 1);
                  setRetryKey((n) => n + 1);
                }}
                className="linear-btn-secondary px-4 h-8 text-white font-medium rounded-full text-[12px] cursor-pointer select-none"
              >
                Retry Playback
              </button>
            )}
          </div>
        )}

        {/* Keyboard shortcuts HUD help overlay map */}
        {showShortcuts && (
          <div className="absolute inset-0 bg-black/80 z-40 flex items-center justify-center p-6">
            <div className="linear-panel p-6 max-w-sm w-full flex flex-col gap-4 relative text-fg">
              <button 
                onClick={() => setShowShortcuts(false)} 
                className="absolute top-4 right-4 text-muted hover:text-fg text-sm cursor-pointer p-1 rounded-md hover:bg-surface-elevated transition-colors" 
                aria-label="Close shortcuts map"
              >
                ✕
              </button>
              <h3 className="font-semibold text-[16px] border-b border-custom-border pb-3 flex items-center gap-2 text-fg select-none">
                Keyboard Shortcuts
              </h3>
              <div className="flex flex-col gap-3 font-medium text-[13px]">
                <div className="flex justify-between items-center"><span className="text-muted">Play / Pause</span><kbd className="bg-surface-elevated border border-custom-border px-2 py-0.5 rounded text-[11px] font-mono">Space</kbd></div>
                <div className="flex justify-between items-center"><span className="text-muted">Skip Forward 10s</span><kbd className="bg-surface-elevated border border-custom-border px-2 py-0.5 rounded text-[11px] font-mono">→</kbd></div>
                <div className="flex justify-between items-center"><span className="text-muted">Skip Backward 10s</span><kbd className="bg-surface-elevated border border-custom-border px-2 py-0.5 rounded text-[11px] font-mono">←</kbd></div>
                <div className="flex justify-between items-center"><span className="text-muted">Toggle Fullscreen</span><kbd className="bg-surface-elevated border border-custom-border px-2 py-0.5 rounded text-[11px] font-mono">F</kbd></div>
                <div className="flex justify-between items-center"><span className="text-muted">Toggle Mute</span><kbd className="bg-surface-elevated border border-custom-border px-2 py-0.5 rounded text-[11px] font-mono">M</kbd></div>
                <div className="flex justify-between items-center"><span className="text-muted">Toggle Shortcuts Map</span><kbd className="bg-surface-elevated border border-custom-border px-2 py-0.5 rounded text-[11px] font-mono">?</kbd></div>
              </div>
            </div>
          </div>
        )}
 
        {/* Custom HUD Player Controls */}
        <div 
          className="absolute bottom-0 left-0 right-0 w-full p-2.5 md:p-4 pb-3 md:pb-5 flex flex-col gap-1.5 md:gap-2.5 bg-gradient-to-t from-black/95 via-black/55 to-transparent z-20"
          style={{ 
            opacity: showControls ? 1 : 0, 
            pointerEvents: showControls ? 'auto' : 'none',
            transition: 'opacity 0.3s ease'
          }}
        >
          {/* Timeline scrub */}
          <div className="relative w-full flex items-center px-1">
            <input 
              type="range" 
              min="0" 
              max="100" 
              step="0.1"
              value={progressPercent}
              onChange={handleScrub}
              onMouseMove={handleScrubMove}
              onMouseLeave={() => setScrubHover(null)}
              className="progress-slider w-full cursor-pointer accent-accent h-1 rounded-full outline-none appearance-none hover:h-1.5 transition-all duration-150"
              style={{
                background: `linear-gradient(to right, var(--color-accent) ${progressPercent}%, oklch(100% 0 0 / 0.1) ${progressPercent}%)`
              }}
              aria-label="Playback timeline"
            />
            {/* Hover time tooltip */}
            {scrubHover && (
              <div
                className="absolute -top-8 pointer-events-none bg-black/80 backdrop-blur-sm text-white text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded-md border border-white/10 whitespace-nowrap"
                style={{ left: `calc(${scrubHover.pct}% - 18px)` }}
              >
                {scrubHover.time}
              </div>
            )}
          </div>
 
          <div className="flex justify-between items-center w-full px-0.5 sm:px-1 gap-2">
            <div className="flex items-center gap-2.5 sm:gap-5 min-w-0">
              <button onClick={() => skip(-10)} className="text-white hover:text-accent hover:scale-110 active:scale-95 transition-all cursor-pointer shrink-0" aria-label="Rewind 10s">
                <RotateCcw size={18} className="md:w-5 md:h-5" trigger="parent" />
              </button>
              <button onClick={handlePlayPause} className="text-white hover:text-accent hover:scale-110 active:scale-95 transition-all cursor-pointer shrink-0" aria-label={isPlaying ? 'Pause' : 'Play'}>
                {isPlaying ? <Pause size={21} className="md:w-6 md:h-6" trigger="parent" /> : <Play size={21} className="md:w-6 md:h-6" trigger="parent" />}
              </button>
              <button onClick={() => skip(10)} className="text-white hover:text-accent hover:scale-110 active:scale-95 transition-all cursor-pointer shrink-0" aria-label="Forward 10s">
                <SkipForward size={18} className="md:w-5 md:h-5" trigger="parent" />
              </button>
              
              <div className="text-[11px] sm:text-sm font-mono text-white/95 whitespace-nowrap">
                {formatTime(currentTime)} <span className="opacity-40">/</span> {formatTime(duration)}
              </div>

              {/* Volume control */}
              <div
                ref={volumeAreaRef}
                className="hidden sm:flex items-center gap-2 group/vol relative"
                onMouseEnter={() => setShowVolumeSlider(true)}
                onMouseLeave={() => setShowVolumeSlider(false)}
              >
                <button
                  onClick={toggleMute}
                  className="text-white hover:text-accent hover:scale-110 active:scale-95 transition-all cursor-pointer"
                  aria-label={isMuted || volume === 0 ? 'Unmute' : 'Mute'}
                >
                  {isMuted || volume === 0
                    ? <VolumeX size={18} className="md:w-5 md:h-5" trigger="parent" />
                    : <Volume size={18} className="md:w-5 md:h-5" trigger="parent" />}
                </button>
                <div className="w-[72px] overflow-hidden">
                  <div
                    className="origin-left transition-[transform,opacity] duration-160 ease-[cubic-bezier(0.23,1,0.32,1)]"
                    style={{
                      transform: showVolumeSlider ? 'scaleX(1)' : 'scaleX(0)',
                      opacity: showVolumeSlider ? 1 : 0,
                      pointerEvents: showVolumeSlider ? 'auto' : 'none'
                    }}
                  >
                    <input
                      type="range"
                      min="0"
                      max="1"
                      step="0.05"
                      value={isMuted ? 0 : volume}
                      onChange={handleVolumeChange}
                      className="progress-slider w-full cursor-pointer h-1 rounded-full outline-none appearance-none"
                      style={{
                        background: `linear-gradient(to right, var(--color-accent) ${(isMuted ? 0 : volume) * 100}%, oklch(100% 0 0 / 0.2) ${(isMuted ? 0 : volume) * 100}%)`
                      }}
                      aria-label="Volume"
                    />
                  </div>
                </div>
              </div>
            </div>
 
            <div className="flex items-center gap-2.5 sm:gap-5 relative shrink-0">
              {/* Ping latency status badge (hidden on mobile/small viewports) */}
              {ping !== null && (
                <div className="hidden sm:flex items-center gap-1.5 text-[10px] font-mono font-bold select-none cursor-help whitespace-nowrap" title="Latency to stream bridge API server">
                  <span className={`w-1.5 h-1.5 rounded-full ${
                    ping === -1 ? 'bg-rose-500 animate-pulse' :
                    ping < 100 ? 'bg-emerald-400' :
                    ping < 220 ? 'bg-amber-400' : 'bg-rose-400'
                  }`}></span>
                  <span className="text-white/60">
                    {ping === -1 ? 'Offline' : `${ping}ms`}
                  </span>
                </div>
              )}

              {/* Resolution selection overlay selector */}
              <div className="relative">
                {isHlsActive && qualities.length > 0 ? (
                  <>
                    <button 
                      onClick={() => setShowQualityMenu(!showQualityMenu)} 
                      className="text-white hover:text-accent text-[11px] font-mono font-semibold px-2 py-0.5 rounded bg-white/10 hover:bg-white/20 select-none cursor-pointer whitespace-nowrap shrink-0"
                      aria-label="Quality selection"
                    >
                      {currentResolution === 'Auto' ? (
                        <>Auto{activeResolution ? <span className="hidden sm:inline"> ({activeResolution.split(' ')[0]})</span> : null}</>
                      ) : currentResolution.split(' ')[0]}
                    </button>
                    <AnimatePresence>
                      {showQualityMenu && (
                        <m.div
                          initial={{ opacity: 0, scale: 0.96 }}
                          animate={{ opacity: 1, scale: 1 }}
                          exit={{ opacity: 0, scale: 0.96 }}
                          transition={{ duration: DURATION.fast, ease: EASE_OUT }}
                          className="origin-bottom-right absolute bottom-9 right-0 bg-surface-elevated border border-custom-border rounded-lg p-1 z-30 flex flex-col w-36"
                        >
                          {qualities.length > 0 ? (
                            qualities.map(q => (
                              <button 
                                key={`${q.id}-${q.name}`} 
                                onClick={() => handleQualityChange(q)}
                                className={`px-3 py-2 text-left rounded-lg text-xs font-semibold hover:bg-white/5 cursor-pointer flex items-center justify-between ${currentResolution === q.name ? 'text-accent' : 'text-fg'}`}
                              >
                                <span>{q.name}</span>
                                {currentResolution === q.name && <CircleCheck size={12} trigger="parent" />}
                              </button>
                            ))
                          ) : (
                            <div className="px-3 py-2 text-xs text-fg/50">Loading qualities…</div>
                          )}
                        </m.div>
                      )}
                    </AnimatePresence>
                  </>
                ) : (
                  <div className="text-white/60 text-[11px] font-mono font-semibold px-2 py-0.5 rounded bg-white/5 select-none cursor-default">
                    {activeResolution || 'Original'}
                  </div>
                )}
              </div>

              {/* Speed selection Dropdown Menu */}
              <div className="relative">
                <DropdownMenu>
                  <DropdownMenuTrigger render={
                    <button className="text-white hover:text-accent font-mono text-xs font-semibold cursor-pointer flex items-center gap-0.5 outline-none">
                      <span>{playbackRate.toFixed(1)}x</span>
                      <ChevronDown size={12} className="opacity-70" trigger="parent" />
                    </button>
                  } />
                  <DropdownMenuContent align="end" side="top" className="w-20 bg-surface-elevated border border-custom-border rounded-lg overflow-hidden p-1 flex flex-col z-[110]">
                    {[0.5, 1.0, 1.25, 1.5, 2.0].map(speed => (
                      <DropdownMenuItem
                        key={speed}
                        onClick={() => handleSpeedChange(speed)}
                        className={`px-2.5 py-1.5 text-left hover:bg-white/10 w-full transition-colors flex items-center justify-between text-xs cursor-pointer rounded-md outline-none ${playbackRate === speed ? 'text-accent font-bold' : 'text-white/80'}`}
                      >
                        <span>{speed.toFixed(1)}x</span>
                        {playbackRate === speed && <CircleCheck size={12} trigger="parent" />}
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>

              {/* Help Keyboard map shortcuts panel */}
              <button 
                onClick={() => setShowShortcuts(!showShortcuts)} 
                className="text-white hover:text-accent hover:scale-110 active:scale-95 transition-all cursor-pointer hidden md:block" 
                aria-label="Keyboard shortcuts"
              >
                <CircleHelp size={20} trigger="parent" />
              </button>

              {/* Fullscreen toggle */}
              <button onClick={toggleFullscreen} className="text-white hover:text-accent hover:scale-110 active:scale-95 transition-all cursor-pointer shrink-0" aria-label={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}>
                {isFullscreen ? <Minimize size={20} trigger="parent" /> : <Maximize size={20} trigger="parent" />}
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Details Side Panel */}
      <aside className="p-4 sm:p-6 lg:border-l border-t lg:border-t-0 border-custom-border bg-surface lg:overflow-y-auto flex flex-col gap-4 sm:gap-5 h-auto lg:h-full">
        <div>
          <h1 className="text-[17px] sm:text-[19px] font-semibold leading-snug tracking-[-0.015em] text-fg mb-2.5 sm:mb-3 break-words break-all">{video.title}</h1>
          <div className="flex gap-2 flex-wrap animate-fade-in">
            <span className="text-[11px] font-bold text-muted bg-surface-elevated border border-custom-border rounded-lg px-2.5 py-1 tracking-wider uppercase">
              {activeResolution ? activeResolution.toUpperCase() : '�'}
            </span>
            <span className="text-[11px] font-bold text-muted bg-surface-elevated border border-custom-border rounded-lg px-2.5 py-1 tracking-wider uppercase">{video.size}</span>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap sm:grid sm:grid-cols-2 sm:gap-2.5 shrink-0">
          <a 
            href={video.downloadUrl || video.videoUrl || ''}
            download={video.title + ".mp4"}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => showToast('Download started', 'success')}
            className="linear-btn-primary flex-1 min-w-[110px] sm:flex-none h-9 flex items-center justify-center gap-1.5 px-3 rounded-full font-medium text-[12px] cursor-pointer text-center select-none"
          >
            <Download size={14} trigger="parent" />
            <span>Download</span>
          </a>

          <button 
            aria-label={video.favorite ? 'Liked' : 'Like'}
            title={video.favorite ? 'Liked' : 'Like'}
            className={"linear-btn-secondary w-9 sm:w-auto h-9 flex items-center justify-center gap-1.5 px-0 sm:px-3 rounded-full font-medium text-[12px] cursor-pointer " + (video.favorite ? "!border-accent !text-accent" : "")}
            onClick={() => {
              onToggleFavorite(video.id);
              showToast(video.favorite ? 'Removed from liked' : 'Added to liked', 'success');
            }}
          >
            <Heart size={14} fill={video.favorite ? "currentColor" : "none"} trigger="parent" />
            <span className="hidden sm:inline">{video.favorite ? 'Liked' : 'Like'}</span>
          </button>
          
          <button 
            aria-label="Share"
            title="Share"
            className="linear-btn-secondary w-9 sm:w-auto h-9 flex items-center justify-center gap-1.5 px-0 sm:px-3 rounded-full font-medium text-[12px] cursor-pointer"
            onClick={handleShare}
          >
            <Share size={14} trigger="parent" />
            <span className="hidden sm:inline">Share</span>
          </button>
          
          <button 
            aria-label="Copy Link"
            title="Copy Link"
            className="linear-btn-secondary w-9 sm:w-auto h-9 flex items-center justify-center gap-1.5 px-0 sm:px-3 rounded-full font-medium text-[12px] cursor-pointer"
            onClick={handleCopyLink}
          >
            <Copy size={14} trigger="parent" />
            <span className="hidden sm:inline">Copy Link</span>
          </button>

          <button 
            aria-label="Delete Video"
            title="Delete Video"
            className="w-9 sm:w-auto sm:col-span-2 h-9 flex items-center justify-center gap-1.5 px-0 sm:px-3 rounded-full border border-rose-500/25 bg-rose-500/10 hover:bg-rose-500/15 font-medium text-[12px] text-rose-400 transition-colors cursor-pointer"
            onClick={() => onDeleteVideo && onDeleteVideo(video.id)}
          >
            <Trash size={14} trigger="parent" />
            <span className="hidden sm:inline">Delete Video</span>
          </button>
        </div>

        <div className="border-t border-custom-border pt-5">
          <div className="font-semibold text-[14px] text-fg mb-3">Up Next</div>
          
          <div className="flex flex-col gap-2.5">
            {relatedVideos.filter(v => v.id !== video.id).map(relVideo => (
              <div 
                key={relVideo.id} 
                className="flex gap-3 p-2 rounded-lg hover:bg-surface-elevated cursor-pointer group transition-colors" 
                onClick={() => handleRelatedClick(relVideo)}
              >
                <div className="w-24 aspect-video bg-surface-elevated border border-custom-border rounded-md overflow-hidden shrink-0 flex items-center justify-center relative">
                  <img 
                    src={relVideo.thumbnail} 
                    alt="" 
                    onError={(e) => {
                      const fallback = 'https://i.ibb.co/wbdZsJ5/x.jpg';
                      if (e.target.src !== fallback) {
                        e.target.src = fallback;
                      }
                    }}
                    className="absolute inset-0 w-full h-full object-cover blur-md opacity-35 scale-110 pointer-events-none select-none" 
                  />
                  <img 
                    src={relVideo.thumbnail} 
                    alt={relVideo.title} 
                    onError={(e) => {
                      const fallback = 'https://i.ibb.co/wbdZsJ5/x.jpg';
                      if (e.target.src !== fallback) {
                        e.target.src = fallback;
                      }
                    }}
                    className="relative z-10 max-w-full max-h-full object-contain" 
                  />
                </div>
                <div className="flex flex-col justify-center min-w-0">
                  <h4 className="font-medium text-[12px] text-fg leading-snug line-clamp-2">{relVideo.title}</h4>
                  <div className="text-[11px] text-muted font-mono mt-1">{relVideo.size} • {relVideo.duration}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </aside>

      {/* Toast notification stack */}
      <div className="fixed bottom-6 right-6 z-[9999] flex flex-col gap-2 pointer-events-none">
        <AnimatePresence initial={false}>
          {toasts.map(toast => (
            <m.div
              key={toast.id}
              initial={{ opacity: 0, y: 12, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -8, scale: 0.96 }}
              transition={{ duration: DURATION.base, ease: EASE_OUT }}
              className="linear-panel flex items-center gap-2.5 px-3.5 py-2.5 text-[13px] font-medium text-fg pointer-events-auto"
            >
              <span className={`w-2 h-2 rounded-full shrink-0 ${toast.type === 'error' ? 'bg-rose-400' : toast.type === 'info' ? 'bg-accent' : 'bg-semantic-success'}`} />
              {toast.message}
            </m.div>
          ))}
        </AnimatePresence>
      </div>
    </div>
  );
}

