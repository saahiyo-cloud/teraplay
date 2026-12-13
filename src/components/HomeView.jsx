import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { Link as LinkIcon, ClipboardPaste, Zap, Play, CircleX, User } from 'kubai-icons-react/duotone';
import { AnimatePresence } from 'motion/react';
import VideoCard from './VideoCard';

export default function HomeView({ videos, userProfile, onVideoSelect, onFetch, onPreviewImage, onDeleteVideo, onShareVideo, currentUser, settings = { autoFetch: true }, onUpdateSettings }) {
  const [url, setUrl] = useState('');
  const [pasteFeedback, setPasteFeedback] = useState(false);
  const autoFetch = settings.autoFetch;
  const navigate = useNavigate();
  const autoFetchTimerRef = useRef(null);
  const lastFetchedUrlRef = useRef('');

  const isValidLink = (value) => {
    if (!value) return null;
    const val = value.trim().toLowerCase();
    if (!val.startsWith('http://') && !val.startsWith('https://')) {
      return false;
    }
    const teraboxDomains = [
      'terabox', 'dubox', '1024tera', 'teraboxapp', 'terashare', 
      'neotbx', 'freeterabox', 'tibianbox', 'momotbox', 'sharestb', 'mixtb',
      'teraboxshare'
    ];
    return teraboxDomains.some(domain => val.includes(domain));
  };

  const triggerFetch = (raw) => {
    const trimmed = (raw || '').trim();
    if (!trimmed) return;
    if (autoFetchTimerRef.current) {
      clearTimeout(autoFetchTimerRef.current);
      autoFetchTimerRef.current = null;
    }
    // Skip duplicate in-flight/just-fetched URL (autofetch + Enter race)
    if (lastFetchedUrlRef.current === trimmed) return;
    lastFetchedUrlRef.current = trimmed;
    onFetch(trimmed);
  };

  const onFetchRef = useRef(onFetch);
  onFetchRef.current = onFetch;
  const prevUrlRef = useRef('');

  useEffect(() => {
    if (prevUrlRef.current !== url) {
      lastFetchedUrlRef.current = '';
      prevUrlRef.current = url;
    }
    if (autoFetch && url) {
      const valid = isValidLink(url);
      if (valid) {
        if (autoFetchTimerRef.current) clearTimeout(autoFetchTimerRef.current);
        autoFetchTimerRef.current = setTimeout(() => {
          autoFetchTimerRef.current = null;
          const trimmed = url.trim();
          if (!trimmed || lastFetchedUrlRef.current === trimmed) return;
          lastFetchedUrlRef.current = trimmed;
          onFetchRef.current(trimmed);
        }, 600); // 600ms debounce
        return () => {
          if (autoFetchTimerRef.current) {
            clearTimeout(autoFetchTimerRef.current);
            autoFetchTimerRef.current = null;
          }
        };
      }
    }
  }, [url, autoFetch]);

  const handlePaste = async () => {
    try {
      const text = await navigator.clipboard.readText();
      setUrl(text);
      setPasteFeedback(true);
      setTimeout(() => setPasteFeedback(false), 800);
    } catch (err) {
      console.error('Failed to read clipboard: ', err);
    }
  };

  const handleFetchSubmit = (e) => {
    e.preventDefault();
    triggerFetch(url);
  };

  const handleCardClick = (video) => {
    onVideoSelect(video);
    navigate(`/player/${video.id}`);
  };

  const continueWatching = videos
    .filter(v => v.progress > 0 && v.progress < 100)
    .sort((a, b) => new Date(b.addedDate) - new Date(a.addedDate))
    .slice(0, 4);
  const recentlyAdded = [...videos].sort((a, b) => new Date(b.addedDate) - new Date(a.addedDate));

  return (
    <div className="flex-1 flex flex-col">
      <header className="linear-panel p-6 sm:p-8 mb-8 flex flex-col justify-center">
        <div className="flex items-center gap-3 mb-2">
          <div className="w-9 h-9 rounded-full overflow-hidden shrink-0 bg-surface-elevated border border-custom-border">
            {(userProfile?.avatar || currentUser?.photoURL) ? (
              <img src={userProfile?.avatar || currentUser?.photoURL} alt="Profile" className="w-full h-full object-cover" />
            ) : (
              <div className="w-full h-full flex items-center justify-center text-muted">
                <User size={18} trigger="parent" />
              </div>
            )}
          </div>
          <div>
            <h1 className="text-xl sm:text-[24px] font-semibold text-fg tracking-[-0.02em]">
              Welcome back, {userProfile?.username || currentUser?.displayName || 'Streamer'}
            </h1>
            <p className="text-muted text-[13px]">
              Paste a TeraBox, Dubox, or Teraboxapp link below to stream immediately.
            </p>
          </div>
        </div>

        <form onSubmit={handleFetchSubmit} className="w-full mt-5">
          <div className="w-full max-w-2xl bg-bg border border-custom-border rounded-lg flex flex-col sm:flex-row items-stretch sm:items-center p-1.5 gap-2 transition-[border-color,box-shadow] duration-150 focus-within:border-hairline-strong focus-within:ring-2 focus-within:ring-accent-focus/40">
            <div className="flex items-center gap-2 flex-1 min-w-0 px-2.5 py-1">
              <LinkIcon size={16} className="text-muted shrink-0" />
              <input
                type="text"
                placeholder="Paste your TeraBox link here..."
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                className="flex-1 min-w-0 bg-transparent border-none outline-none text-fg py-1 text-[14px] placeholder:text-ink-tertiary"
                aria-label="TeraBox video link"
              />
              {url && (
                <button
                  type="button"
                  onClick={() => setUrl('')}
                  className="p-1 text-muted hover:text-fg hover:bg-surface-elevated rounded transition-colors cursor-pointer shrink-0"
                  title="Clear input"
                >
                  <CircleX size={14} trigger="parent" />
                </button>
              )}
              <button
                type="button"
                className="flex items-center justify-center gap-1.5 px-2.5 py-1 bg-surface border border-custom-border hover:bg-surface-elevated rounded-md transition-colors text-[12px] font-medium text-fg cursor-pointer shrink-0 select-none"
                onClick={handlePaste}
                style={{
                  background: pasteFeedback ? 'var(--color-accent-muted)' : '',
                  borderColor: pasteFeedback ? 'var(--color-accent)' : ''
                }}
              >
                <ClipboardPaste size={13} trigger="parent" />
                <span>{pasteFeedback ? 'Copied' : 'Paste'}</span>
              </button>
            </div>

            <button
              type="submit"
              className="w-full sm:w-auto flex items-center justify-center gap-1.5 px-3.5 py-2 bg-accent hover:bg-accent-hover text-white rounded-md font-medium text-[13px] transition-colors cursor-pointer shrink-0"
            >
              <Zap size={14} trigger="parent" />
              <span>Fetch video</span>
            </button>
          </div>

          {/* Validation Status Message */}
          {url && (
            <div className="flex items-center gap-2 mt-3 text-xs pl-3 animate-fade-in">
              {isValidLink(url) ? (
                <span className="text-emerald-400 flex items-center gap-1.5 font-medium">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
                  Valid TeraBox link detected {autoFetch && "— Fetching automatically..."}
                </span>
              ) : (
                <span className="text-amber-400/90 flex items-center gap-1.5 font-medium">
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-400"></span>
                  Please enter a valid TeraBox link.
                </span>
              )}
            </div>
          )}

          {/* Settings Toggle / Analyzing indicator */}
          <div className="flex flex-wrap items-center justify-between gap-4 mt-4 px-3 text-xs text-muted">
            <label className="flex items-center gap-2 cursor-pointer group select-none">
              <input 
                type="checkbox" 
                checked={autoFetch} 
                onChange={(e) => {
                  if (onUpdateSettings) {
                    onUpdateSettings({ autoFetch: e.target.checked });
                  }
                }}
                className="rounded border-custom-border bg-surface text-accent focus:ring-accent/50 w-3.5 h-3.5 cursor-pointer accent-accent"
              />
              <span className="group-hover:text-fg transition-colors">Auto-fetch valid links on paste</span>
            </label>
            
            {autoFetch && url && isValidLink(url) && (
              <div className="flex items-center gap-2 text-accent/80 font-medium">
                <span className="w-2 h-2 rounded-full bg-accent animate-ping"></span>
                <span>Analyzing URL...</span>
              </div>
            )}
          </div>
        </form>
      </header>

      {continueWatching.length > 0 && (
        <section className="mb-8">
          <div className="flex justify-between items-center mb-4">
            <h2 className="text-[18px] font-semibold tracking-[-0.015em] text-fg">Continue Watching</h2>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 sm:gap-5">
            <AnimatePresence initial={false}>
              {continueWatching.map(video => (
                <VideoCard
                  key={video.id}
                  video={video}
                  variant="home"
                  onSelect={handleCardClick}
                  onDelete={onDeleteVideo}
                  onShare={onShareVideo}
                  onPreview={onPreviewImage}
                />
              ))}
            </AnimatePresence>
          </div>
        </section>
      )}

      <section className="mb-10 flex-1 flex flex-col">
        <div className="flex justify-between items-center mb-4">
          <h2 className="text-[18px] font-semibold tracking-[-0.015em] text-fg">Recently Added</h2>
        </div>

        {recentlyAdded.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center p-12 border border-dashed border-custom-border rounded-xl bg-surface/40 text-center gap-3 animate-fade-in select-none">
            <div className="w-11 h-11 rounded-lg bg-surface-elevated border border-custom-border grid place-items-center text-accent">
              <Play size={18} className="ml-0.5" trigger="parent" />
            </div>
            <div>
              <h3 className="font-medium text-[15px] text-fg">No videos imported yet</h3>
              <p className="text-[13px] text-muted max-w-sm mt-1">
                Paste a valid TeraBox share link above to resolve and stream your media.
              </p>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 sm:gap-5">
            <AnimatePresence initial={false}>
              {recentlyAdded.map(video => (
                <VideoCard
                  key={video.id}
                  video={video}
                  variant="home"
                  onSelect={handleCardClick}
                  onDelete={onDeleteVideo}
                  onShare={onShareVideo}
                  onPreview={onPreviewImage}
                />
              ))}
            </AnimatePresence>
          </div>
        )}
      </section>
    </div>
  );
}
