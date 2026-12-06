import React, { useRef, useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import Hls from 'hls.js';
import { 
  ChevronLeft, Play, Pause, RotateCcw, Volume2, VolumeX, Maximize2, Minimize2,
  Download, Heart, Share2, Copy, SkipForward,
  HelpCircle, Check, AlertCircle, X, Trash2, ChevronDown
} from 'lucide-react';
import { api } from '../lib/api';
import { useAuth } from '../contexts/AuthContext';
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem
} from "@/components/ui/dropdown-menu";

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

function rewriteApiUrl(rawUrl, apiBase) {
  if (!rawUrl || !apiBase) return rawUrl;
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
      return wasRelative ? urlObj.toString() : rawUrl;
    }
    urlObj.protocol = apiBaseUrl.protocol;
    urlObj.host = apiBaseUrl.host;
    return urlObj.toString();
  } catch {
    return rawUrl;
  }
}

class CustomLoader extends Hls.DefaultConfig.loader {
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
}

const HLS_DEBUG = false;
const hlsLog = (...args) => { if (HLS_DEBUG) console.log(...args); };

function isSignedUrlExpired(rawUrl) {
  if (!rawUrl) return false;
  try {
    const exp = Number(new URL(rawUrl, 'http://localhost').searchParams.get('exp'));
    if (!exp) return false;
    return Date.now() / 1000 >= exp - 60;
  } catch {
    return false;
  }
}

export default function PlayerView({ video, relatedVideos, onVideoSelect, onBack, onToggleFavorite, onUpdateVideo, onIncrementViewsAndPlays, currentUser, onDeleteVideo, onShareVideo, settings = { autoplay: true, rememberProgress: true, resolution: 'auto' } }) {
  const { apiBase } = useAuth();
  const activeApiBase = apiBase || '';
  const apiBaseRef = useRef(activeApiBase);
  apiBaseRef.current = activeApiBase;
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  const [streamOverride, setStreamOverride] = useState(null);
  const reResolvedForIdRef = useRef(null);
  const activeVideoUrl = (streamOverride?.id === video.id ? streamOverride.videoUrl : null) ?? video.videoUrl;
  const activeDownloadUrl = (streamOverride?.id === video.id ? streamOverride.downloadUrl : null) ?? video.downloadUrl;

  const refreshStreamUrls = useCallback(async () => {
    if (!video.originalUrl && currentUser) return false;
    try {
      let fresh = null;
      if (currentUser && video.originalUrl) {
        const data = await api.resolveMedia(video.originalUrl, 'stream');
        const match = (data?.files || []).find(
          (f) => String(f.fs_id) === String(video.id) || f.filename === video.title
        ) || (data?.files || []).find((f) => !f.is_directory);
        if (match) {
          fresh = {
            videoUrl: match.stream_url || video.videoUrl,
            downloadUrl: match.dlink || video.downloadUrl,
          };
        }
      } else if (!currentUser && video.id) {
        const shared = await api.getShare(video.id);
        if (shared?.videoUrl || shared?.downloadUrl) {
          fresh = {
            videoUrl: shared.videoUrl || video.videoUrl,
            downloadUrl: shared.downloadUrl || video.downloadUrl,
          };
        }
      }
      if (!fresh) return false;
      setStreamOverride({ id: video.id, ...fresh });
      if (onUpdateVideo && currentUser) {
        onUpdateVideo({ ...video, ...fresh });
      }
      return true;
    } catch (err) {
      console.warn('[PlayerView] Failed to refresh stream URLs:', err);
      return false;
    }
  }, [video, currentUser, onUpdateVideo]);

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
  const [bufferingResolution, setBufferingResolution] = useState('');

  // Quality switch tracking — suppresses false buffering overlays during HLS level transitions
  const qualitySwitchingRef = useRef(false);
  const bufferDebounceRef = useRef(null);

  // Quality / resolution
  const [currentResolution, setCurrentResolution] = useState(video.resolution || 'Auto');
  const [activeResolution, setActiveResolution] = useState('');
  const [showQualityMenu, setShowQualityMenu] = useState(false);
  const [qualities, setQualities] = useState([]);

  // Shortcuts overlay
  const [showShortcuts, setShowShortcuts] = useState(false);

  // Category dropdown state
  const [showCategoryDropdown, setShowCategoryDropdown] = useState(false);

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

  // When TeraBox serves fMP4 chunks disguised as HLS .ts, fall back to progressive MP4.
  const [isUsingFallback, setIsUsingFallback] = useState(false);
  // Resolved CDN URL for progressive fallback (skip ship 307 hop).
  const [fallbackSrc, setFallbackSrc] = useState(null);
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
  const mediaRecoveriesRef = useRef(0);
  const [isTranscoding, setIsTranscoding] = useState(false);
  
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
    setCurrentResolution(video.resolution || 'Auto');
    setQualities([]);
    setShowQualityMenu(false);
    setIsBuffering(false);
    setIsInitialLoading(true);
    setActiveResolution('');
    setVideoError(null);
    setIsUsingFallback(false);
    setFallbackSrc(null);
    setMediaEpoch(0);
    setIsTranscoding(false);
    progressRestoredRef.current = false;
    pendingSeekRef.current = 0;
    mediaRecoveriesRef.current = 0;
    wantAutoplayRef.current = true;
    if (reResolvedForIdRef.current !== video.id) {
      setStreamOverride(null);
    }
    if (isSignedUrlExpired(video.videoUrl) && reResolvedForIdRef.current !== video.id) {
      reResolvedForIdRef.current = video.id;
      refreshStreamUrls();
    }
  }, [video.id]);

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
    let abrUnlockTimer = null;
    let bufferedForAbr = 0;
    let disposed = false;
    wantAutoplayRef.current = true;
    mutedAutoplayToastRef.current = false;
    setIsPlaying(false);
    setIsInitialLoading(true);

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

    const playDirect = (reason) => {
      const direct = activeDownloadUrl;
      if (fallbackLockRef.current || fallbackStarted) return;
      fallbackLockRef.current = true;
      fallbackStarted = true;
      console.warn('[PlayerView] Falling back to direct MP4:', reason, direct);
      if (abrUnlockTimer) {
        clearTimeout(abrUnlockTimer);
        abrUnlockTimer = null;
      }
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
      // Use ship /api/download (proxied with TeraBox cookies). Resolving to the
      // raw freeterabox CDN URL fails with 403 / MEDIA_ERR_SRC_NOT_SUPPORTED
      // because the browser has no upstream cookies.
      const proxied = rewriteApiUrl(direct, apiBaseRef.current);
      setIsInitialLoading(true);
      if (fallbackAppliedRef.current) return;
      fallbackAppliedRef.current = true;
      setFallbackSrc(proxied);
      setIsUsingFallback(true);
      setMediaEpoch((n) => (n > 0 ? n : 1));
    };

    if (activeVideoUrl) {
      if (Hls.isSupported()) {
        const apiBaseNow = apiBaseRef.current;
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
          maxMaxBufferLength: 60,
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
          manifestLoadingTimeOut: 5000,
          manifestLoadingMaxRetry: 4,
          manifestLoadingRetryDelay: 500,
          levelLoadingTimeOut: 5000,
          levelLoadingMaxRetry: 4,
          levelLoadingRetryDelay: 500,
          fragLoadingTimeOut: 3500,
          fragLoadingMaxRetry: 6,
          fragLoadingRetryDelay: 500,
          loader: CustomLoader,
          fLoader: CustomLoader,
          pLoader: CustomLoader,
          apiBase: apiBaseNow,
          onTranscoding: () => scheduleTranscodePoll(),
        });
        hls.loadSource(rewriteApiUrl(activeVideoUrl, apiBaseNow));
        hls.attachMedia(videoElement);
        hlsRef.current = hls;

        const unlockAbr = () => {
          if (!hls) return;
          const savedRes = (settings.resolution || 'auto').toLowerCase();
          if (savedRes !== 'auto') return;
          if (hls.autoLevelEnabled) return;
          hls.currentLevel = -1;
          hlsLog('[PlayerView][HLS] ABR unlocked after stable start');
        };

        hls.on(Hls.Events.MANIFEST_PARSED, () => {
          hlsLog("[PlayerView][HLS] MANIFEST_PARSED levels:", hls.levels?.length);
          setIsTranscoding(false);
          transcodeAttempts = 0;
          const levels = hls.levels.map((level, index) => {
            let name = level.name;
            if (!name || /^level\s+\d+$/i.test(name.trim())) {
              if (level.height) {
                name = `${level.height}p`;
              } else if (level.bitrate) {
                name = level.bitrate > 1000000 
                  ? `${(level.bitrate / 1000000).toFixed(1)} Mbps` 
                  : `${Math.round(level.bitrate / 1000)} kbps`;
              } else if (video.resolution) {
                name = video.resolution;
              } else {
                name = name || `Level ${index}`;
              }
            }
            return { id: index, name };
          });
          
          const seen = new Set();
          const uniqueQualities = [];
          
          uniqueQualities.push({ id: -1, name: "Auto" });
          seen.add("Auto");
          
          levels.forEach(lvl => {
            if (!seen.has(lvl.name)) {
              uniqueQualities.push(lvl);
              seen.add(lvl.name);
            }
          });
          
          setQualities(uniqueQualities);
          setCurrentResolution("Auto");
          
          const activeLvlName = levels[hls.currentLevel]?.name || levels[0]?.name || '';
          setActiveResolution(activeLvlName);

          const savedRes = settings.resolution || 'auto';
          const resHeightMap = { '4k': 2160, '1080p': 1080, '720p': 720, '480p': 480 };
          const targetHeight = resHeightMap[savedRes];
          if (targetHeight) {
            const matchIdx = hls.levels.findIndex(l => l.height && Math.abs(l.height - targetHeight) < targetHeight * 0.25);
            if (matchIdx >= 0) {
              hls.currentLevel = matchIdx;
              const matched = hls.levels[matchIdx];
              const mName = matched.name || `${matched.height}p`;
              setCurrentResolution(mName);
              setActiveResolution(mName);
            } else {
              hls.currentLevel = 0;
              abrUnlockTimer = setTimeout(unlockAbr, 5000);
            }
          } else {
            hls.currentLevel = 0;
            abrUnlockTimer = setTimeout(unlockAbr, 5000);
          }
          
          playSafe(videoElement);
        });

        hls.on(Hls.Events.LEVEL_SWITCHING, (event, data) => {
          hlsLog("[PlayerView][HLS] LEVEL_SWITCHING to level:", data.level);
          qualitySwitchingRef.current = true;
        });

        hls.on(Hls.Events.LEVEL_SWITCHED, (event, data) => {
          hlsLog("[PlayerView][HLS] LEVEL_SWITCHED event. Level Index:", data.level);
          const currentLevel = hls.levels[data.level];
          if (currentLevel) {
            let name = currentLevel.name;
            if (!name || /^level\s+\d+$/i.test(name.trim())) {
              if (currentLevel.height) {
                name = `${currentLevel.height}p`;
              } else if (currentLevel.bitrate) {
                name = currentLevel.bitrate > 1000000 
                  ? `${(currentLevel.bitrate / 1000000).toFixed(1)} Mbps` 
                  : `${Math.round(currentLevel.bitrate / 1000)} kbps`;
              } else if (video.resolution) {
                name = video.resolution;
              } else {
                name = name || `Level ${data.level}`;
              }
            }
            setActiveResolution(name);
            if (hls.autoLevelEnabled) {
              setBufferingResolution(name);
            }
          }
        });

        hls.on(Hls.Events.FRAG_BUFFERED, () => {
          bufferedForAbr += 1;
          if (bufferedForAbr >= 2) unlockAbr();
          if (qualitySwitchingRef.current) {
            qualitySwitchingRef.current = false;
            if (bufferDebounceRef.current) {
              clearTimeout(bufferDebounceRef.current);
              bufferDebounceRef.current = null;
            }
            setIsBuffering(false);
          }
        });

        hls.on(Hls.Events.ERROR, (event, data) => {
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
            if (qualitySwitchingRef.current) {
              hlsLog("[PlayerView][HLS] Non-fatal error during quality switch (suppressed):", data.details);
              return;
            }
            return;
          }
          switch (data.type) {
            case Hls.ErrorTypes.NETWORK_ERROR: {
              const code = data.response?.code || data.response?.status || 0;
              if (code === 202) {
                scheduleTranscodePoll();
                break;
              }
              if ((code === 401 || code === 403 || code === 410) && reResolvedForIdRef.current !== video.id) {
                reResolvedForIdRef.current = video.id;
                refreshStreamUrls().then((ok) => {
                  if (!ok && activeDownloadUrl) playDirect(`HLS ${code}`);
                });
                break;
              }
              // Back off; prefer lowest tier before another storm.
              try { hls.nextLoadLevel = 0; } catch {}
              const delay = code === 429 ? 2500 : Math.min(4000, 400 * (1 + mediaRecoveriesRef.current));
              console.warn("HLS fatal network error, recovering in", delay, "ms:", data.details, code || '');
              setTimeout(() => {
                try { hls.startLoad(); } catch {}
              }, delay);
              break;
            }
            case Hls.ErrorTypes.MEDIA_ERROR:
              qualitySwitchingRef.current = false;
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
              qualitySwitchingRef.current = false;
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
        videoElement.setAttribute('playsinline', 'true');
        videoElement.src = rewriteApiUrl(activeVideoUrl, apiBaseRef.current);
        videoElement.load();
        playSafe(videoElement);
      }
    } else if (activeDownloadUrl) {
      playDirect('no HLS url');
    }

    setCurrentTime(0);

    return () => {
      disposed = true;
      if (!fallbackAppliedRef.current) fallbackLockRef.current = false;
      wantAutoplayRef.current = false;
      videoElement.removeEventListener('canplay', resumeIfWanted);
      videoElement.removeEventListener('seeked', resumeIfWanted);
      videoElement.removeEventListener('loadeddata', resumeIfWanted);
      if (videoElement && settingsRef.current?.rememberProgress) {
        saveProgress(videoElement.currentTime, videoElement.duration);
      }
      if (abrUnlockTimer) clearTimeout(abrUnlockTimer);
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
  }, [activeVideoUrl, activeDownloadUrl, video.id, retryKey]);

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
  }, [isUsingFallback, video.id, video.downloadUrl, video.videoUrl]);

  const resetControlsTimer = () => {
    setShowControls(true);
    if (controlsTimeoutRef.current) clearTimeout(controlsTimeoutRef.current);
    // Only auto-hide when playing and not buffering
    if (isPlaying && !isBuffering) {
      controlsTimeoutRef.current = setTimeout(() => setShowControls(false), 3000);
    }
  };

  useEffect(() => {
    resetControlsTimer();
    return () => {
      if (controlsTimeoutRef.current) clearTimeout(controlsTimeoutRef.current);
      if (actionTimeoutRef.current) clearTimeout(actionTimeoutRef.current);
      if (skipFeedbackTimeoutRef.current) clearTimeout(skipFeedbackTimeoutRef.current);
    };
  }, [isPlaying, isBuffering]);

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
      videoRef.current.play()
        .then(() => setIsPlaying(true))
        .catch(() => setIsPlaying(false));
      triggerClickAction('play');
    }
    resetControlsTimer();
  };

  // ── Autoplay: advance to the next video when the current one ends ──
  const handleEnded = () => {
    setIsPlaying(false);
    // Clear saved progress — video finished
    saveProgress(0, duration);

    const autoplay = settings.autoplay;
    if (!autoplay || !relatedVideos || relatedVideos.length === 0) return;

    // Find the next playable video after the current one
    const currentIdx = relatedVideos.findIndex(v => v.id === video.id);
    const after = relatedVideos.slice(currentIdx + 1);
    const nextVideo = after.find(v => !v.is_directory) || relatedVideos.find(v => !v.is_directory && v.id !== video.id);

    if (nextVideo && onVideoSelect) {
      onVideoSelect(nextVideo);
      navigate(`/player/${nextVideo.id}`);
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
      const ct = videoRef.current.currentTime;
      const dur = videoRef.current.duration;
      setCurrentTime(ct);

      if (Math.abs(ct - lastSavedTimeRef.current) >= 5) {
        lastSavedTimeRef.current = ct;
        saveProgress(ct, dur);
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
      if (!hlsRef.current && videoRef.current.videoHeight) {
        setActiveResolution(`${videoRef.current.videoHeight}p`);
      }
      // Prefetch saved position but DON'T seek yet — seeking into an unbuffered
      // range right as autoplay starts stalls the player at t=0 forever.
      if (settings.rememberProgress && !progressRestoredRef.current) {
        let savedTime = 0;
        if (currentUser) {
          try {
            const data = await api.getProgress(video.id);
            if (data?.time != null) {
              savedTime = parseFloat(data.time || '0');
            }
          } catch (e) {
            console.error("Failed to restore progress from database:", e);
          }
        } else {
          savedTime = parseFloat(localStorage.getItem(`progress_${video.id}`) || '0');
        }

        if (savedTime > 5 && savedTime < (dur || Infinity) * 0.95) {
          pendingSeekRef.current = savedTime;
        }
      }
    }
  };

  const handleScrub = (e) => {
    if (!videoRef.current || !duration) return;
    const clickPercent = parseFloat(e.target.value);
    const newTime = (clickPercent / 100) * duration;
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

  // ── Production-grade HLS Quality Switcher (Zero-Stall) ──
  // Uses `nextLoadLevel` which tells HLS.js: "load the NEXT segment at this
  // quality, but keep playing the existing buffer at the OLD quality until
  // then." This means:
  //   - NO buffer flush
  //   - NO playback interruption
  //   - NO seeking
  //   - The old quality keeps playing seamlessly until new segments arrive
  // This is how YouTube, Netflix, and all production players work.
  const handleQualityChange = (quality) => {
    const qName = typeof quality === 'string' ? quality : quality.name;
    if (qName === currentResolution) return;
    
    setShowQualityMenu(false);
    setCurrentResolution(qName);
    
    if (hlsRef.current && typeof quality === 'object' && quality.id !== undefined) {
      // Mark transition so we suppress any false buffering events
      qualitySwitchingRef.current = true;
      
      if (quality.id === -1) {
        // "Auto" — re-enable ABR controller, let it pick the best level
        hlsRef.current.nextLoadLevel = -1;  // ABR picks next segment quality
        hlsRef.current.loadLevel = -1;       // Unlock load level
        hlsRef.current.nextLevel = -1;       // Unlock next level
        // Remove any capping so ABR can use all levels
        hlsRef.current.autoLevelCapping = -1;
      } else {
        // Manual quality selection:
        // nextLoadLevel = changes quality for the NEXT segment to be loaded.
        // The existing buffered segments at the old quality keep playing.
        // Zero stall. Zero flush. Zero gap.
        hlsRef.current.nextLoadLevel = quality.id;
        // Briefly raise the ABR floor so an unlocked Auto path won't instantly
        // downgrade after the user picked a higher tier.
        const lvl = hlsRef.current.levels?.[quality.id];
        if (lvl?.bitrate) {
          const prevMin = hlsRef.current.minAutoBitrate || 0;
          hlsRef.current.minAutoBitrate = Math.max(prevMin, Math.floor(lvl.bitrate * 0.85));
          setTimeout(() => {
            if (hlsRef.current) hlsRef.current.minAutoBitrate = prevMin;
          }, 8000);
        }
      }
      
      hlsLog(`[PlayerView][HLS] Quality switch requested: ${qName} (level ${quality.id}) via nextLoadLevel (no buffer flush)`);
      
      // Safety timeout: clear the flag if FRAG_BUFFERED doesn't fire within 10s
      setTimeout(() => {
        if (qualitySwitchingRef.current) {
          hlsLog("[PlayerView][HLS] Quality switch safety timeout, clearing flag");
          qualitySwitchingRef.current = false;
        }
      }, 10000);
    }
    // For non-HLS sources, just update the resolution label
  };

  // ── Debounced buffering indicator ──
  // During HLS quality switches, the video element fires rapid waiting/playing
  // events as HLS.js flushes and refills the source buffer. A raw `waiting`
  // handler would flash a full-screen overlay for 100–300ms, which looks broken.
  // Instead, we debounce: only show the overlay after 750ms of continuous stall.
  // During an active quality switch we suppress the overlay entirely.
  const handleWaiting = () => {
    // During a quality switch, HLS.js manages the buffer gap internally.
    // Suppress the overlay — playback will resume once new segments arrive.
    if (qualitySwitchingRef.current) return;
    
    // Debounce: only show overlay if the stall persists for 750ms.
    // Brief stalls (< 750ms) during normal playback are invisible to the user.
    if (bufferDebounceRef.current) clearTimeout(bufferDebounceRef.current);
    bufferDebounceRef.current = setTimeout(() => {
      // Double-check the video is actually still waiting
      if (videoRef.current && videoRef.current.readyState < 3) {
        setIsBuffering(true);
        setBufferingResolution('');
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

    // Resume saved position only after playback has actually started, so autoplay
    // isn't killed by an early seek into cold buffer.
    const seekTo = pendingSeekRef.current;
    if (seekTo > 0 && !progressRestoredRef.current && videoRef.current) {
      progressRestoredRef.current = true;
      pendingSeekRef.current = 0;
      const el = videoRef.current;
      const hls = hlsRef.current;

      const doSeek = () => {
        const onSeeked = () => {
          el.removeEventListener('seeked', onSeeked);
          // After jumping into a cold range, nudge HLS to refill from there.
          if (hls) {
            try { hls.startLoad(seekTo); } catch {}
          }
          if (wantAutoplayRef.current) {
            el.play().then(() => setIsPlaying(true)).catch(() => {});
          }
        };
        el.addEventListener('seeked', onSeeked);
        try {
          el.currentTime = seekTo;
        } catch {
          el.removeEventListener('seeked', onSeeked);
        }
        lastSavedTimeRef.current = seekTo;
      };

      // Progressive: wait until seekable covers the target (moov / Range filled).
      if (!hls && el.seekable && el.seekable.length > 0) {
        const end = el.seekable.end(el.seekable.length - 1);
        if (seekTo > end + 0.5) {
          const onProgress = () => {
            if (!el.seekable?.length) return;
            if (seekTo <= el.seekable.end(el.seekable.length - 1) + 0.5) {
              el.removeEventListener('progress', onProgress);
              doSeek();
            }
          };
          el.addEventListener('progress', onProgress);
          setTimeout(() => {
            el.removeEventListener('progress', onProgress);
            doSeek();
          }, 5000);
          return;
        }
      }
      doSeek();
    }
  };

  const handleLoadedData = () => {
    setIsInitialLoading(false);
    if (!hlsRef.current && videoRef.current && videoRef.current.videoHeight) {
      setActiveResolution(`${videoRef.current.videoHeight}p`);
    }
  };

  const handleVideoError = (e) => {
    const videoElement = videoRef.current;
    if (!videoElement) return;
    
    console.error("Video element error:", videoElement.error);
    
    // If HLS.js is active, let it handle its own errors. The native video element
    // often fires misleading format support errors during source transitions.
    if (hlsRef.current) {
      return;
    }
    // Ignore abort/empty-src errors during fallback remount.
    if (videoElement.error?.code === 1) return;
    if (!videoElement.currentSrc && !videoElement.src) return;
    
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
          errorMsg = "Direct stream blocked by CDN (hotlink/cookie). Retrying via proxy…";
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
  const progressiveSrc = isUsingFallback
    ? (fallbackSrc || activeDownloadUrl || activeVideoUrl)
    : (!isHlsActive ? activeVideoUrl : undefined);
  // fallbackSrc is already rewritten in playDirect — don't rewrite twice (string
  // churn would reassign <video src> and abort the download).
  const progressiveSrcResolved = !progressiveSrc
    ? undefined
    : (fallbackSrc && progressiveSrc === fallbackSrc
        ? fallbackSrc
        : rewriteApiUrl(progressiveSrc, activeApiBase));
  const progressPercent = duration ? (currentTime / duration) * 100 : 0;

  return (
    <div 
      className="w-full grid grid-cols-1 lg:grid-cols-[1fr_400px] lg:overflow-hidden rounded-3xl border border-custom-border bg-surface shadow-glass relative h-auto lg:h-[calc(100vh-120px)]" 
      onMouseMove={resetControlsTimer}
    >
      {/* Floating Back Button */}
      <div className="absolute top-3 left-3 md:top-6 md:left-6 z-50">
        <button 
          onClick={onBack} 
          className="w-10 h-10 md:w-12 md:h-12 rounded-full bg-black/50 backdrop-blur-md grid place-items-center text-white border border-white/10 hover:bg-black/80 hover:text-accent hover:-translate-x-1 transition-all cursor-pointer" 
          aria-label="Go back to home"
        >
          <ChevronLeft size={20} className="md:w-6 md:h-6" />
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
          onCanPlay={handlePlaying}
          onLoadedData={handleLoadedData}
          playsInline
          preload="auto"
        />

        {/* Play/Pause HUD Animation Indicator */}
        {clickAction && (
          <div className="absolute inset-0 flex items-center justify-center z-10 pointer-events-none select-none">
            <div className="w-20 h-20 rounded-full bg-black/55 backdrop-blur-md border border-white/10 flex items-center justify-center text-white animate-hud-ping">
              {clickAction === 'play' ? <Play fill="currentColor" size={32} className="ml-1" /> : <Pause fill="currentColor" size={32} />}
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
                  ? <RotateCcw size={26} />
                  : <SkipForward size={26} />}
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

        {/* buffering loader overlay */}
        {isBuffering && (
          <div className="absolute inset-0 bg-black/85 backdrop-blur-sm z-30 flex flex-col items-center justify-center gap-4 animate-fade-in text-center">
            <div className="w-12 h-12 border-4 border-accent border-t-transparent rounded-full animate-spin"></div>
            <p className="text-sm font-semibold tracking-wide text-fg">
              {bufferingResolution ? `Optimizing buffer for ${bufferingResolution}...` : 'Buffering stream...'}
            </p>
          </div>
        )}

        {/* Video Load Error Overlay */}
        {videoError && (
          <div className="absolute inset-0 bg-black/90 backdrop-blur-sm z-30 flex flex-col items-center justify-center p-6 text-center gap-4 animate-fade-in">
            <div className="w-12 h-12 rounded-full bg-rose-500/10 border border-rose-500/20 grid place-items-center text-rose-400 select-none">
              <AlertCircle size={24} />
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
                  setVideoError(null);
                  setIsInitialLoading(true);
                  if (video.originalUrl) {
                    await refreshStreamUrls();
                  }
                  setMediaEpoch((n) => n + 1);
                  setRetryKey((n) => n + 1);
                }}
                className="px-4 py-2 bg-white/10 hover:bg-white/20 border border-white/10 text-white font-semibold rounded-xl text-xs transition-all cursor-pointer select-none"
              >
                Retry Playback
              </button>
            )}
          </div>
        )}

        {/* Keyboard shortcuts HUD help overlay map */}
        {showShortcuts && (
          <div className="absolute inset-0 bg-black/80 backdrop-blur-md z-40 flex items-center justify-center p-6 animate-fade-in">
            <div className="glass p-6 md:p-8 rounded-2xl border border-custom-border max-w-sm w-full shadow-glass flex flex-col gap-5 relative text-fg">
              <button 
                onClick={() => setShowShortcuts(false)} 
                className="absolute top-4 right-4 text-muted hover:text-fg font-bold text-lg cursor-pointer" 
                aria-label="Close shortcuts map"
              >
                ✕
              </button>
              <h3 className="font-bold text-lg border-b border-custom-border/50 pb-3 flex items-center gap-2 text-accent select-none">
                Keyboard Shortcuts
              </h3>
              <div className="flex flex-col gap-3.5 font-medium text-xs md:text-sm">
                <div className="flex justify-between items-center"><span className="text-muted">Play / Pause</span><kbd className="bg-surface-elevated border border-custom-border px-2 py-0.5 rounded-md text-xs font-mono">Space</kbd></div>
                <div className="flex justify-between items-center"><span className="text-muted">Skip Forward 10s</span><kbd className="bg-surface-elevated border border-custom-border px-2 py-0.5 rounded-md text-xs font-mono">➡ Arrow</kbd></div>
                <div className="flex justify-between items-center"><span className="text-muted">Skip Backward 10s</span><kbd className="bg-surface-elevated border border-custom-border px-2 py-0.5 rounded-md text-xs font-mono">⬅ Arrow</kbd></div>
                <div className="flex justify-between items-center"><span className="text-muted">Toggle Fullscreen</span><kbd className="bg-surface-elevated border border-custom-border px-2 py-0.5 rounded-md text-xs font-mono">F</kbd></div>
                <div className="flex justify-between items-center"><span className="text-muted">Toggle Mute</span><kbd className="bg-surface-elevated border border-custom-border px-2 py-0.5 rounded-md text-xs font-mono">M</kbd></div>
                <div className="flex justify-between items-center"><span className="text-muted">Toggle Shortcuts Map</span><kbd className="bg-surface-elevated border border-custom-border px-2 py-0.5 rounded-md text-xs font-mono">?</kbd></div>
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
 
          <div className="flex justify-between items-center w-full px-1">
            <div className="flex items-center gap-3.5 md:gap-6">
              <button onClick={() => skip(-10)} className="text-white hover:text-accent hover:scale-110 active:scale-95 transition-all cursor-pointer" aria-label="Rewind 10s">
                <RotateCcw size={18} className="md:w-5 md:h-5" />
              </button>
              <button onClick={handlePlayPause} className="text-white hover:text-accent hover:scale-110 active:scale-95 transition-all cursor-pointer" aria-label={isPlaying ? 'Pause' : 'Play'}>
                {isPlaying ? <Pause fill="currentColor" size={22} className="md:w-6 md:h-6" /> : <Play fill="currentColor" size={22} className="md:w-6 md:h-6" />}
              </button>
              <button onClick={() => skip(10)} className="text-white hover:text-accent hover:scale-110 active:scale-95 transition-all cursor-pointer" aria-label="Forward 10s">
                <SkipForward size={18} className="md:w-5 md:h-5" />
              </button>
              
              <div className="text-xs md:text-sm font-mono text-white/95 whitespace-nowrap">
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
                    ? <VolumeX size={18} className="md:w-5 md:h-5" />
                    : <Volume2 size={18} className="md:w-5 md:h-5" />}
                </button>
                <div
                  className="overflow-hidden transition-all duration-200"
                  style={{ width: showVolumeSlider ? '72px' : '0px', opacity: showVolumeSlider ? 1 : 0 }}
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
 
            <div className="flex items-center gap-4 md:gap-6 relative">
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
                {isHlsActive ? (
                  <>
                    <button 
                      onClick={() => setShowQualityMenu(!showQualityMenu)} 
                      className="text-white hover:text-accent text-[11px] font-mono font-semibold px-2 py-0.5 rounded bg-white/10 hover:bg-white/20 select-none cursor-pointer"
                      aria-label="Quality selection"
                    >
                      {currentResolution === 'Auto' 
                        ? `Auto${activeResolution ? ` (${activeResolution.split(' ')[0]})` : ''}` 
                        : currentResolution.split(' ')[0]}
                    </button>
                    {showQualityMenu && (
                      <div className="absolute bottom-9 right-0 bg-surface-elevated border border-custom-border rounded-xl p-1 shadow-glass z-30 flex flex-col w-36">
                        {qualities.length > 0 ? (
                          qualities.map(q => (
                            <button 
                              key={`${q.id}-${q.name}`} 
                              onClick={() => handleQualityChange(q)}
                              className={`px-3 py-2 text-left rounded-lg text-xs font-semibold hover:bg-white/5 cursor-pointer flex items-center justify-between ${currentResolution === q.name ? 'text-accent' : 'text-fg'}`}
                            >
                              <span>{q.name}</span>
                              {currentResolution === q.name && <Check size={12} />}
                            </button>
                          ))
                        ) : (
                          ['Auto', '720p', '480p', '360p'].map(res => (
                            <button 
                              key={res} 
                              onClick={() => handleQualityChange(res)}
                              className={`px-3 py-2 text-left rounded-lg text-xs font-semibold hover:bg-white/5 cursor-pointer flex items-center justify-between ${currentResolution === res ? 'text-accent' : 'text-fg'}`}
                            >
                              <span>{res}</span>
                              {currentResolution === res && <Check size={12} />}
                            </button>
                          ))
                        )}
                      </div>
                    )}
                  </>
                ) : (
                  <div className="text-white/60 text-[11px] font-mono font-semibold px-2 py-0.5 rounded bg-white/5 select-none cursor-default">
                    {activeResolution ? activeResolution.split(' ')[0] : (video.resolution ? video.resolution.split(' ')[0] : 'Original')}
                  </div>
                )}
              </div>

              {/* Speed selection Dropdown Menu */}
              <div className="relative">
                <DropdownMenu>
                  <DropdownMenuTrigger render={
                    <button className="text-white hover:text-accent font-mono text-xs font-semibold cursor-pointer flex items-center gap-0.5 outline-none">
                      <span>{playbackRate.toFixed(1)}x</span>
                      <ChevronDown size={12} className="opacity-70" />
                    </button>
                  } />
                  <DropdownMenuContent align="end" side="top" className="w-20 bg-zinc-950 border border-white/10 rounded-xl overflow-hidden shadow-2xl p-1 flex flex-col z-[110]">
                    {[0.5, 1.0, 1.25, 1.5, 2.0].map(speed => (
                      <DropdownMenuItem
                        key={speed}
                        onClick={() => handleSpeedChange(speed)}
                        className={`px-2.5 py-1.5 text-left hover:bg-white/10 w-full transition-colors flex items-center justify-between text-xs cursor-pointer rounded-md outline-none ${playbackRate === speed ? 'text-accent font-bold' : 'text-white/80'}`}
                      >
                        <span>{speed.toFixed(1)}x</span>
                        {playbackRate === speed && <Check size={12} />}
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
                <HelpCircle size={20} />
              </button>

              {/* Fullscreen toggle */}
              <button onClick={toggleFullscreen} className="text-white hover:text-accent hover:scale-110 active:scale-95 transition-all cursor-pointer" aria-label={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}>
                {isFullscreen ? <Minimize2 size={20} /> : <Maximize2 size={20} />}
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Details Side Panel */}
      <aside className="p-5 md:p-8 lg:border-l border-t lg:border-t-0 border-custom-border bg-surface lg:overflow-y-auto flex flex-col gap-6 h-auto lg:h-full">
        <div>
          <h1 className="text-2xl font-bold leading-tight tracking-tight text-fg mb-4 break-words break-all">{video.title}</h1>
          <div className="flex gap-2 flex-wrap animate-fade-in">
            <span className="text-[11px] font-bold text-muted bg-surface-elevated border border-custom-border rounded-lg px-2.5 py-1 tracking-wider uppercase">
              {activeResolution ? activeResolution.toUpperCase() : (video.resolution || 'AUTO')}
            </span>
            <span className="text-[11px] font-bold text-muted bg-surface-elevated border border-custom-border rounded-lg px-2.5 py-1 tracking-wider uppercase">{video.size}</span>
            {isHlsActive ? (
              <span className="text-[11px] font-bold text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 rounded-lg px-2.5 py-1 tracking-wider uppercase">⚡ HLS Stream</span>
            ) : (
              <span className="text-[11px] font-bold text-amber-400 bg-amber-500/10 border border-amber-500/20 rounded-lg px-2.5 py-1 tracking-wider uppercase">🔗 Direct Link {isUsingFallback ? '(Fallback)' : ''}</span>
            )}
          </div>

          {/* Interactive Category Selector with Dropdown */}
          <div className="mt-5 flex flex-col gap-2 relative w-fit">
            <div className="text-[10px] font-bold text-muted uppercase tracking-wider pl-0.5">Category</div>
            <button 
              onClick={() => setShowCategoryDropdown(!showCategoryDropdown)}
              className="w-fit flex items-center justify-between gap-6 px-4 py-2 bg-surface-elevated hover:bg-surface-elevated/85 border border-custom-border hover:border-muted rounded-xl text-xs font-semibold text-fg transition-all cursor-pointer text-left shadow-glass"
            >
              <span className="flex items-center gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-accent animate-[pulse_2s_infinite] glow-accent"></span>
                <span>{video.category || 'General'}</span>
              </span>
              <span className="text-accent text-[10px] font-bold">Edit</span>
            </button>
            {showCategoryDropdown && (
              <div className="absolute top-full left-0 mt-2 bg-surface-elevated border border-custom-border rounded-xl shadow-glass z-[100] p-1 flex flex-col gap-0.5 max-h-48 overflow-y-auto min-w-[150px]">
                {['General', 'Cinema', 'Lo-Fi', 'Animation', 'Nature', 'Tech', 'Tutorials'].map(cat => (
                  <button
                    key={cat}
                    onClick={() => {
                      if (onUpdateVideo) {
                        onUpdateVideo({ ...video, category: cat });
                      }
                      setShowCategoryDropdown(false);
                      showToast(`Category updated to ${cat}`, 'success');
                    }}
                    className={`w-full px-3 py-2 text-left rounded-lg text-xs font-semibold transition-all hover:bg-white/5 cursor-pointer flex items-center justify-between ${video.category === cat || (!video.category && cat === 'General') ? 'text-accent bg-accent/5' : 'text-fg'}`}
                  >
                    <span>{cat}</span>
                    {(video.category === cat || (!video.category && cat === 'General')) && <Check size={12} />}
                  </button>
                ))}
              </div>
            )}
          </div>

        </div>

        <div className="grid grid-cols-2 gap-3 shrink-0">
          <a 
            href={video.downloadUrl || video.videoUrl || ''}
            download={video.title + ".mp4"}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => showToast('Download started', 'success')}
            className="flex items-center justify-center gap-2 p-3 rounded-xl bg-accent text-bg font-semibold text-xs shadow-[0_4px_12px_var(--color-accent-muted)] hover:shadow-[0_8px_20px_var(--color-accent-muted)] hover:-translate-y-0.5 transition-all cursor-pointer text-center select-none"
          >
            <Download size={16} />
            <span>Download</span>
          </a>

          <button 
            className={"flex items-center justify-center gap-2 p-3 rounded-xl border border-custom-border bg-surface-elevated font-semibold text-xs text-fg hover:bg-custom-border hover:-translate-y-0.5 transition-all cursor-pointer " + (video.favorite ? "border-accent text-accent" : "")}
            onClick={() => {
              onToggleFavorite(video.id);
              showToast(video.favorite ? 'Removed from favorites' : 'Added to favorites', 'success');
            }}
          >
            <Heart size={16} fill={video.favorite ? "currentColor" : "none"} />
            <span>{video.favorite ? 'Favorited' : 'Favorite'}</span>
          </button>
          
          <button 
            className="flex items-center justify-center gap-2 p-3 rounded-xl border border-custom-border bg-surface-elevated font-semibold text-xs text-fg hover:bg-custom-border hover:-translate-y-0.5 transition-all cursor-pointer"
            onClick={handleShare}
          >
            <Share2 size={16} />
            <span>Share</span>
          </button>
          
          <button 
            className="flex items-center justify-center gap-2 p-3 rounded-xl border border-custom-border bg-surface-elevated font-semibold text-xs text-fg hover:bg-custom-border hover:-translate-y-0.5 transition-all cursor-pointer"
            onClick={handleCopyLink}
          >
            <Copy size={16} />
            <span>Copy Link</span>
          </button>

          <button 
            className="col-span-2 flex items-center justify-center gap-2 p-3 rounded-xl border border-rose-500/20 bg-rose-500/5 hover:bg-rose-500/10 font-semibold text-xs text-rose-400 hover:border-rose-500/30 transition-all cursor-pointer"
            onClick={() => onDeleteVideo && onDeleteVideo(video.id)}
          >
            <Trash2 size={16} />
            <span>Delete Video</span>
          </button>
        </div>

        <p className="text-sm text-muted leading-relaxed font-normal">
          {isHlsActive 
            ? `Imported from TeraBox URL. High-speed HLS stream proxied via TeraBridge. Original Path: ${video.path || '/'}`
            : `Imported from TeraBox URL. Direct stream link. Original Path: ${video.path || '/'}`}
        </p>

        <div className="border-t border-custom-border pt-6">
          <div className="font-bold text-base text-fg mb-4">Up Next</div>
          
          <div className="flex flex-col gap-4">
            {relatedVideos.filter(v => v.id !== video.id).map(relVideo => (
              <div 
                key={relVideo.id} 
                className="flex gap-4 p-2 rounded-xl hover:bg-surface-elevated cursor-pointer group transition-colors duration-200" 
                onClick={() => handleRelatedClick(relVideo)}
              >
                <div className="w-24 aspect-video bg-surface-elevated border border-custom-border rounded-lg overflow-hidden shrink-0 flex items-center justify-center relative">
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
                    className="relative z-10 max-w-full max-h-full object-contain group-hover:scale-105 transition-transform duration-300" 
                  />
                </div>
                <div className="flex flex-col justify-center min-w-0">
                  <h4 className="font-semibold text-xs text-fg leading-snug line-clamp-2 group-hover:text-accent transition-colors duration-100">{relVideo.title}</h4>
                  <div className="text-[10px] text-muted font-mono mt-1">{relVideo.size} • {relVideo.duration}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </aside>

      {/* Toast notification stack */}
      <div className="fixed bottom-6 right-6 z-[9999] flex flex-col gap-2 pointer-events-none">
        {toasts.map(toast => (
          <div
            key={toast.id}
            className="flex items-center gap-2.5 px-4 py-3 rounded-xl bg-surface border border-custom-border shadow-glass backdrop-blur-md text-sm font-medium text-fg animate-fade-in pointer-events-auto"
          >
            <span className={`w-2 h-2 rounded-full shrink-0 ${toast.type === 'error' ? 'bg-rose-400' : toast.type === 'info' ? 'bg-accent' : 'bg-emerald-400'}`} />
            {toast.message}
          </div>
        ))}
      </div>
    </div>
  );
}
