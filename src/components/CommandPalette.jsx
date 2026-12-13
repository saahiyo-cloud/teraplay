import React, { useState, useEffect, useRef, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Search,
  Home,
  Compass,
  Layers,
  Heart,
  History,
  User,
  Settings,
  Play,
  Link as LinkIcon,
} from 'kubai-icons-react/duotone';

const TERABOX_DOMAINS = [
  'terabox', 'dubox', '1024tera', 'teraboxapp', 'terashare',
  'neotbx', 'freeterabox', 'tibianbox', 'momotbox', 'sharestb', 'mixtb',
  'teraboxshare',
];

function isTeraboxUrl(value) {
  if (!value) return false;
  const val = value.trim().toLowerCase();
  if (!val.startsWith('http://') && !val.startsWith('https://')) {
    return false;
  }
  return TERABOX_DOMAINS.some((domain) => val.includes(domain));
}

const NAV_ITEMS = [
  { id: 'nav-home', label: 'Home', path: '/', icon: Home, keywords: 'home dashboard paste url' },
  { id: 'nav-discover', label: 'Discover', path: '/discover', icon: Compass, keywords: 'discover explore public' },
  { id: 'nav-library', label: 'My Library', path: '/library', icon: Layers, keywords: 'library videos collection' },
  { id: 'nav-favorites', label: 'Favorites', path: '/library?tab=favorites', icon: Heart, keywords: 'favorites liked saved' },
  { id: 'nav-history', label: 'History', path: '/history', icon: History, keywords: 'history recent watched' },
  { id: 'nav-profile', label: 'Profile', path: '/profile', icon: User, keywords: 'profile account stats' },
  { id: 'nav-settings', label: 'Settings', path: '/settings', icon: Settings, keywords: 'settings preferences theme' },
];

export default function CommandPalette({
  isOpen,
  onOpen,
  onClose,
  videos = [],
  onVideoSelect,
  onFetch,
}) {
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef(null);
  const listRef = useRef(null);

  const isMac = useMemo(
    () =>
      typeof navigator !== 'undefined' &&
      /Mac|iPod|iPhone|iPad/i.test(navigator.platform || navigator.userAgent || ''),
    []
  );

  // Global Ctrl+K / Cmd+K and Escape handler
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && isOpen) {
        e.preventDefault();
        onClose();
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        if (isOpen) {
          e.preventDefault();
          onClose();
          return;
        }

        const target = e.target;
        const tag = target?.tagName?.toLowerCase();
        const isEditable =
          tag === 'input' ||
          tag === 'textarea' ||
          tag === 'select' ||
          target?.isContentEditable;

        if (isEditable) return;

        e.preventDefault();
        onOpen();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onOpen, onClose]);

  // Focus input and reset state when opened
  useEffect(() => {
    if (isOpen) {
      setQuery('');
      setActiveIndex(0);
      // Synchronous/microtask focus so input is ready immediately
      requestAnimationFrame(() => {
        inputRef.current?.focus();
      });
    }
  }, [isOpen]);

  const trimmedQuery = query.trim();
  const lowerQuery = trimmedQuery.toLowerCase();
  const urlMatch = isTeraboxUrl(trimmedQuery);

  const filteredNav = useMemo(() => {
    if (!lowerQuery) return NAV_ITEMS;
    return NAV_ITEMS.filter(
      (item) =>
        item.label.toLowerCase().includes(lowerQuery) ||
        item.keywords.includes(lowerQuery)
    );
  }, [lowerQuery]);

  const filteredVideos = useMemo(() => {
    if (!Array.isArray(videos) || videos.length === 0) return [];
    if (!lowerQuery) return videos.slice(0, 5);
    return videos
      .filter((v) => (v.title || '').toLowerCase().includes(lowerQuery))
      .slice(0, 8);
  }, [videos, lowerQuery]);

  const items = useMemo(() => {
    const list = [];
    if (urlMatch) {
      list.push({
        type: 'fetch',
        id: 'fetch-terabox-url',
        url: trimmedQuery,
      });
    }
    for (const nav of filteredNav) {
      list.push({ type: 'nav', ...nav });
    }
    for (const video of filteredVideos) {
      list.push({ type: 'video', id: `video-${video.id}`, video });
    }
    return list;
  }, [urlMatch, trimmedQuery, filteredNav, filteredVideos]);

  // Keep activeIndex in bounds when filtered results change
  useEffect(() => {
    setActiveIndex(0);
  }, [trimmedQuery]);

  // Scroll highlighted item into view
  useEffect(() => {
    if (!isOpen || !listRef.current) return;
    const activeEl = listRef.current.querySelector(`[data-palette-index="${activeIndex}"]`);
    if (activeEl) {
      activeEl.scrollIntoView({ block: 'nearest' });
    }
  }, [activeIndex, isOpen]);

  const executeItem = (item) => {
    if (!item) return;
    if (item.type === 'fetch') {
      onClose();
      onFetch?.(item.url);
      return;
    }
    if (item.type === 'nav') {
      onClose();
      navigate(item.path);
      return;
    }
    if (item.type === 'video') {
      onClose();
      onVideoSelect?.(item.video);
      navigate(`/player/${item.video.id}`);
    }
  };

  const handleInputKeyDown = (e) => {
    if (items.length === 0) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1) % items.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) => (prev - 1 + items.length) % items.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      executeItem(items[activeIndex]);
    }
  };

  if (!isOpen) return null;

  let currentIndex = 0;

  return (
    <div
      className="fixed inset-0 z-[9990] bg-black/65 backdrop-blur-[2px] flex items-start justify-center pt-[14vh] px-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label="Command Palette"
    >
      <div className="linear-panel w-full max-w-xl overflow-hidden flex flex-col border border-custom-border shadow-2xl">
        {/* Search Input Row */}
        <div className="flex items-center gap-3 px-3.5 py-3 border-b border-custom-border bg-[#070809] light:bg-bg">
          <Search size={16} className="text-ink-tertiary shrink-0" trigger="parent" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleInputKeyDown}
            placeholder="Jump to page, search library, or paste TeraBox URL..."
            className="flex-1 bg-transparent text-[14px] text-fg placeholder:text-ink-tertiary focus:outline-none min-w-0"
            spellCheck={false}
            autoComplete="off"
          />
          <kbd className="font-mono text-[11px] text-ink-tertiary bg-surface-elevated border border-custom-border rounded-md px-1.5 py-0.5 shrink-0">
            ESC
          </kbd>
        </div>

        {/* Results List */}
        <div
          ref={listRef}
          className="max-h-[56vh] overflow-y-auto p-2 flex flex-col gap-1"
          role="listbox"
        >
          {items.length === 0 ? (
            <div className="py-10 text-center text-[13px] text-muted">
              No matching commands or videos found.
            </div>
          ) : (
            <>
              {/* TeraBox URL Action */}
              {urlMatch && (() => {
                const idx = currentIndex++;
                const isActive = idx === activeIndex;
                return (
                  <div className="mb-1">
                    <div className="px-2.5 py-1 text-[10px] uppercase tracking-[0.5px] font-medium text-ink-tertiary">
                      Stream Link
                    </div>
                    <button
                      type="button"
                      data-palette-index={idx}
                      role="option"
                      aria-selected={isActive}
                      onMouseEnter={() => setActiveIndex(idx)}
                      onClick={() => executeItem(items[idx])}
                      className={`w-full flex items-center justify-between gap-3 px-2.5 py-2 rounded-md text-left cursor-pointer ${
                        isActive
                          ? 'bg-surface-elevated text-fg border border-custom-border'
                          : 'text-muted hover:text-fg border border-transparent'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-6 h-6 rounded-full bg-accent/15 text-accent flex items-center justify-center shrink-0">
                          <LinkIcon size={13} trigger="parent" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-[13px] font-medium text-fg truncate">
                            Resolve &amp; Stream TeraBox URL
                          </div>
                          <div className="text-[11px] font-mono text-ink-tertiary truncate">
                            {trimmedQuery}
                          </div>
                        </div>
                      </div>
                      <kbd className="font-mono text-[10px] text-ink-tertiary bg-surface border border-custom-border rounded-full px-2 py-0.5 shrink-0">
                        ↵ Enter
                      </kbd>
                    </button>
                  </div>
                );
              })()}

              {/* Navigation Section */}
              {filteredNav.length > 0 && (
                <div>
                  <div className="px-2.5 py-1 text-[10px] uppercase tracking-[0.5px] font-medium text-ink-tertiary">
                    Navigation
                  </div>
                  {filteredNav.map((nav) => {
                    const idx = currentIndex++;
                    const isActive = idx === activeIndex;
                    const Icon = nav.icon;
                    return (
                      <button
                        key={nav.id}
                        type="button"
                        data-palette-index={idx}
                        role="option"
                        aria-selected={isActive}
                        onMouseEnter={() => setActiveIndex(idx)}
                        onClick={() => executeItem(items[idx])}
                        className={`w-full flex items-center justify-between gap-3 px-2.5 py-2 rounded-md text-left cursor-pointer ${
                          isActive
                            ? 'bg-surface-elevated text-fg border border-custom-border'
                            : 'text-muted hover:text-fg border border-transparent'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <Icon
                            size={15}
                            className={`shrink-0 ${isActive ? 'text-accent' : ''}`}
                            trigger="parent"
                          />
                          <span className="text-[13px] font-medium truncate">
                            {nav.label}
                          </span>
                        </div>
                        <span className="font-mono text-[11px] text-ink-tertiary shrink-0">
                          {nav.path}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Library Videos Section */}
              {filteredVideos.length > 0 && (
                <div className={filteredNav.length > 0 ? 'mt-1 pt-1 border-t border-custom-border' : ''}>
                  <div className="px-2.5 py-1 text-[10px] uppercase tracking-[0.5px] font-medium text-ink-tertiary">
                    Library Videos
                  </div>
                  {filteredVideos.map((video) => {
                    const idx = currentIndex++;
                    const isActive = idx === activeIndex;
                    return (
                      <button
                        key={video.id}
                        type="button"
                        data-palette-index={idx}
                        role="option"
                        aria-selected={isActive}
                        onMouseEnter={() => setActiveIndex(idx)}
                        onClick={() => executeItem(items[idx])}
                        className={`w-full flex items-center justify-between gap-3 px-2.5 py-2 rounded-md text-left cursor-pointer ${
                          isActive
                            ? 'bg-surface-elevated text-fg border border-custom-border'
                            : 'text-muted hover:text-fg border border-transparent'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="w-6 h-6 rounded-full bg-surface border border-custom-border flex items-center justify-center shrink-0">
                            <Play
                              size={11}
                              className={isActive ? 'text-accent ml-0.5' : 'text-muted ml-0.5'}
                              trigger="parent"
                            />
                          </div>
                          <span className="text-[13px] font-medium truncate">
                            {video.title || 'Untitled Video'}
                          </span>
                        </div>
                        {video.duration && (
                          <span className="font-mono text-[11px] text-ink-tertiary rounded-full bg-surface border border-custom-border px-2 py-0.5 shrink-0">
                            {video.duration}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer Hints */}
        <div className="px-3.5 py-2 border-t border-custom-border bg-[#070809] light:bg-bg flex items-center justify-between text-[11px] text-ink-tertiary">
          <div className="flex items-center gap-3">
            <span className="flex items-center gap-1">
              <kbd className="font-mono bg-surface-elevated border border-custom-border rounded px-1 py-0.5 text-[10px]">
                ↑↓
              </kbd>
              Navigate
            </span>
            <span className="flex items-center gap-1">
              <kbd className="font-mono bg-surface-elevated border border-custom-border rounded px-1 py-0.5 text-[10px]">
                ↵
              </kbd>
              Select
            </span>
          </div>
          <span className="font-mono text-[10px]">
            {isMac ? '⌘K' : 'Ctrl K'} to toggle
          </span>
        </div>
      </div>
    </div>
  );
}
