import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { Link as LinkIcon, ClipboardPaste, Zap, Play, CircleX } from 'kubai-icons-react/duotone';
import { AnimatePresence, m } from 'motion/react';
import { SPRING_LAYOUT } from '../lib/motion';
import VideoCard from './VideoCard';
import LoadMore from './LoadMore';
import { resolveUserAvatar, handleAvatarError } from '../utils/getAvatarUrl';

export default function HomeView({ videos, userProfile, onVideoSelect, onFetch, onPreviewImage, onDeleteVideo, onShareVideo, currentUser, settings = { autoFetch: true }, onUpdateSettings }) {
  const [url, setUrl] = useState('');
  const [pasteFeedback, setPasteFeedback] = useState(false);
  const [activeFilter, setActiveFilter] = useState('all');
  const [visibleCount, setVisibleCount] = useState(16);

  useEffect(() => {
    setVisibleCount(16);
  }, [activeFilter]);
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

  const sortedVideos = [...videos].sort(
    (a, b) => new Date(b.lastWatched || b.addedDate) - new Date(a.lastWatched || a.addedDate)
  );
  const inProgressCount = sortedVideos.filter(v => v.progress > 0 && v.progress < 100).length;
  const unwatchedCount = sortedVideos.filter(v => !v.progress || v.progress === 0).length;

  const displayedVideos = sortedVideos.filter((v) => {
    if (activeFilter === 'in_progress') return v.progress > 0 && v.progress < 100;
    if (activeFilter === 'unwatched') return !v.progress || v.progress === 0;
    return true;
  });

  return (
    <div className="flex-1 flex flex-col">
      <header className="linear-panel p-6 sm:p-8 mb-8 flex flex-col justify-center">
        <div className="flex items-center gap-3 mb-2">
          <div className="w-9 h-9 rounded-full overflow-hidden shrink-0 bg-surface-elevated border border-custom-border">
            <img
              src={resolveUserAvatar(userProfile?.avatar || currentUser?.photoURL, currentUser?.uid || userProfile?.username || 'teraplay', 'ink')}
              alt="Profile"
              onError={(e) => handleAvatarError(e, userProfile?.username || currentUser?.displayName || 'S')}
              className="w-full h-full object-cover"
            />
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
          <div className="w-full max-w-2xl bg-[#070809] light:bg-bg border border-custom-border rounded-xl sm:rounded-full flex flex-col sm:flex-row items-stretch sm:items-center p-1.5 sm:pl-4 gap-1.5 shadow-[inset_0_1px_2px_rgba(0,0,0,0.45)] transition-[border-color,box-shadow] duration-150 focus-within:border-hairline-strong focus-within:ring-2 focus-within:ring-accent-focus/35">
            <div className="flex items-center gap-2.5 flex-1 min-w-0 pl-2 sm:pl-0 pr-1">
              <LinkIcon size={15} className="text-ink-tertiary shrink-0" />
              <input
                type="text"
                placeholder="Paste TeraBox link..."
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                className="flex-1 min-w-0 bg-transparent border-none outline-none text-fg h-8 text-[13px] placeholder:text-ink-tertiary"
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
                className="linear-btn-secondary h-8 flex items-center justify-center gap-1.5 px-3 rounded-full text-[12px] font-medium text-ink-muted hover:text-fg cursor-pointer shrink-0 select-none"
                onClick={handlePaste}
                style={{
                  background: pasteFeedback ? 'var(--color-accent-muted)' : undefined,
                  borderColor: pasteFeedback ? 'var(--color-accent)' : undefined
                }}
              >
                <ClipboardPaste size={13} trigger="parent" />
                <span>{pasteFeedback ? 'Copied' : 'Paste'}</span>
              </button>
            </div>

            <button
              type="submit"
              className="linear-btn-primary h-8 w-full sm:w-auto flex items-center justify-center gap-1.5 px-4 rounded-full font-medium text-[12px] tracking-[-0.01em] cursor-pointer shrink-0"
            >
              <Zap size={13} trigger="parent" />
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

      <section className="mb-10 flex-1 flex flex-col">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
          <h2 className="text-[18px] font-semibold tracking-[-0.015em] text-fg">Your Videos</h2>

          {sortedVideos.length > 0 && (
            <div className="flex gap-1 bg-surface p-1 rounded-full border border-custom-border self-start sm:self-auto">
              {[
                { id: 'all', label: 'All', count: sortedVideos.length },
                { id: 'in_progress', label: 'Continue Watching', count: inProgressCount },
                { id: 'unwatched', label: 'Unwatched', count: unwatchedCount },
              ].map((tab) => {
                const isActive = activeFilter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveFilter(tab.id)}
                    className={`relative px-3 py-1 rounded-full text-[12px] font-medium transition-colors cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
                      isActive ? 'text-fg' : 'text-muted hover:text-fg'
                    }`}
                  >
                    {isActive && (
                      <m.span
                        layoutId="home-video-tab"
                        transition={SPRING_LAYOUT}
                        className="absolute inset-0 rounded-full bg-surface-elevated border border-custom-border"
                      />
                    )}
                    <span className="relative z-10">{tab.label}</span>
                    <span className="relative z-10 text-[10px] font-mono text-ink-tertiary">{tab.count}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {sortedVideos.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center p-12 border border-dashed border-custom-border rounded-xl bg-surface/40 text-center gap-3 select-none">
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
        ) : displayedVideos.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center p-10 border border-dashed border-custom-border rounded-xl bg-surface/30 text-center gap-2 select-none">
            <p className="text-[13px] text-muted">
              {activeFilter === 'in_progress'
                ? 'No videos currently in progress.'
                : 'No unwatched videos remaining.'}
            </p>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3 sm:gap-5">
              <AnimatePresence initial={false}>
                {displayedVideos.slice(0, visibleCount).map(video => (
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
            <LoadMore
              visibleCount={visibleCount}
              totalItems={displayedVideos.length}
              stepSize={16}
              onLoadMore={() => setVisibleCount((c) => c + 16)}
              itemLabel="videos"
            />
          </>
        )}
      </section>
    </div>
  );
}
