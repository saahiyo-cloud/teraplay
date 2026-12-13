import React, { useState, useEffect } from 'react';
import VideoCard from './VideoCard';
import LoadMore from './LoadMore';
import { resolveUserAvatar, handleAvatarError } from '../utils/getAvatarUrl';
import { useNavigate } from 'react-router-dom';
import { Compass, Search, Filter, CircleCheck } from 'kubai-icons-react/duotone';
import { m, AnimatePresence } from 'motion/react';
import { SPRING_LAYOUT } from '../lib/motion';
export default function DiscoverView({ videos = [], discoverVideos = [], onVideoSelect, onPreviewImage, onShareVideo, onImportVideo, dbCategories = [], topCreators = [] }) {
  const navigate = useNavigate();
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [selectedCreator, setSelectedCreator] = useState('all');
  const [sortKey, setSortKey] = useState('date');
  const [visibleCount, setVisibleCount] = useState(16);
  const [toasts, setToasts] = useState([]);

  useEffect(() => {
    setVisibleCount(16);
  }, [searchQuery, selectedCategory, selectedCreator, sortKey]);

  const isVideoFile = (fileName) => {
    if (!fileName) return false;
    const ext = fileName.split('.').pop().toLowerCase();
    return ['mp4', 'mkv', 'webm', 'avi', 'mov', 'flv', '3gp', 'm4v', 'ts', 'm3u8'].includes(ext);
  };

  const activeDiscoverVideos = (discoverVideos || []).filter(v => isVideoFile(v.title || v.name));

  // Setup list of unique creators from discover videos
  const creators = React.useMemo(() => {
    const list = [{ uid: 'all', username: 'All Creators', avatar: '' }];
    topCreators.forEach(creator => {
      if (creator && creator.uid) {
        list.push({
          uid: creator.uid,
          username: creator.username,
          avatar: creator.avatar
        });
      }
    });
    return list;
  }, [topCreators]);

  // Filter categories: static dynamic filters + DB categories
  const categories = React.useMemo(() => {
    const base = ['All', 'Trending', 'Popular', 'Recent'];
    return [...base, ...dbCategories];
  }, [dbCategories]);

  // Handle toast notifications
  const triggerToast = (message) => {
    const id = Date.now();
    setToasts(prev => [...prev, { id, message }]);
    setTimeout(() => {
      setToasts(prev => prev.filter(t => t.id !== id));
    }, 3000);
  };

  // Helper to check if a video is already in the user's library
  const isVideoInLibrary = (videoId) => {
    return videos.some(v => String(v.id) === String(videoId));
  };

  // Handle card click (to play)
  const handleCardClick = (video) => {
    onVideoSelect(video);
    navigate(`/player/${video.id}`);
  };

  // Handle importing video to library
  const handleImport = (e, video) => {
    e.stopPropagation();
    onImportVideo(video);
    triggerToast(`"${video.title}" imported to My Library!`);
  };



  // Filtering and sorting discover videos
  let filtered = [...activeDiscoverVideos];

  // Apply search query
  if (searchQuery.trim()) {
    const query = searchQuery.toLowerCase();
    filtered = filtered.filter(v => 
      v.title.toLowerCase().includes(query) || 
      (v.description && v.description.toLowerCase().includes(query)) ||
      (v.uploader && v.uploader.username.toLowerCase().includes(query))
    );
  }

  // Apply category filter
  if (selectedCategory !== 'All' && selectedCategory !== 'Trending' && selectedCategory !== 'Popular' && selectedCategory !== 'Recent') {
    filtered = filtered.filter(v => v.category === selectedCategory);
  }

  // Apply creator filter
  if (selectedCreator !== 'all') {
    filtered = filtered.filter(v => v && v.uploader && v.uploader.uid === selectedCreator);
  }

  // Apply sorting
  filtered.sort((a, b) => {
    if (selectedCategory === 'Popular') {
      return (b.views || 0) - (a.views || 0);
    }
    if (selectedCategory === 'Trending') {
      const playsB = typeof b.plays === 'number' ? b.plays : 0;
      const playsA = typeof a.plays === 'number' ? a.plays : 0;
      if (playsB !== playsA) return playsB - playsA;
      return (b.views || 0) - (a.views || 0);
    }
    if (selectedCategory === 'Recent') {
      return new Date(b.addedDate || 0) - new Date(a.addedDate || 0);
    }

    if (sortKey === 'title') {
      return (a.title || '').localeCompare(b.title || '');
    } else if (sortKey === 'size') {
      const getVal = (str) => {
        if (typeof str !== 'string') return 0;
        const num = parseFloat(str);
        if (str.includes('GB')) return num * 1024;
        return num || 0;
      };
      return getVal(b.size) - getVal(a.size);
    } else if (sortKey === 'duration') {
      const getVal = (str) => {
        if (typeof str !== 'string') return 0;
        if (str === 'Live') return 99999;
        const parts = str.split(':').map(Number);
        if (parts.length === 2) return parts[0] * 60 + parts[1];
        if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
        return 0;
      };
      return getVal(b.duration) - getVal(a.duration);
    } else {
      // Default: Date Added (Newest First)
      return new Date(b.addedDate || 0) - new Date(a.addedDate || 0);
    }
  });

  const getSortLabel = () => {
    if (sortKey === 'title') return 'Sort: A-Z';
    if (sortKey === 'size') return 'Sort: Size';
    if (sortKey === 'duration') return 'Sort: Length';
    return 'Sort: Newest';
  };

  const cycleSort = () => {
    if (sortKey === 'date') setSortKey('title');
    else if (sortKey === 'title') setSortKey('size');
    else if (sortKey === 'size') setSortKey('duration');
    else setSortKey('date');
  };

  return (
    <div className="flex-1 min-w-0 w-full flex flex-col relative pb-10">
      {/* Page Header */}
      <div className="flex items-center gap-3 mb-6 select-none">
        <div className="w-9 h-9 rounded-lg bg-surface-elevated border border-custom-border flex items-center justify-center text-accent">
          <Compass size={18} trigger="parent" />
        </div>
        <div>
          <h1 className="text-2xl sm:text-[28px] font-semibold tracking-[-0.02em] text-fg">Discover</h1>
          <p className="text-[13px] text-muted mt-0.5">Stream shared vaults or import videos to your private library.</p>
        </div>
      </div>

      {/* Smart Filters Toolbar */}
      <section className="mb-8 flex flex-col gap-4 min-w-0">
        {/* Search and Sort Row */}
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex-1 min-w-0 bg-[#070809] light:bg-bg border border-custom-border px-3.5 py-1 rounded-full text-fg text-[13px] flex items-center gap-2.5 shadow-[inset_0_1px_2px_rgba(0,0,0,0.45)] focus-within:border-hairline-strong focus-within:ring-2 focus-within:ring-accent-focus/35 transition-[border-color,box-shadow] duration-150">
            <Search className="text-ink-tertiary shrink-0 w-4 h-4" trigger="parent" />
            <input 
              type="text" 
              placeholder="Search by title or creator..." 
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full bg-transparent border-none outline-none text-fg h-7 placeholder:text-ink-tertiary text-[13px]"
              aria-label="Search discover videos"
            />
          </div>
          
          <button 
            className="linear-btn-secondary flex items-center justify-center gap-1.5 px-4 h-9 rounded-full font-medium text-[12px] select-none cursor-pointer shrink-0"
            onClick={cycleSort} 
            aria-label="Sort discover videos"
          >
            <Filter className="shrink-0 w-3.5 h-3.5 text-muted" trigger="parent" />
            <span className="hidden sm:inline">{getSortLabel()}</span>
            <span className="inline sm:hidden">{getSortLabel().replace('Sort: ', '')}</span>
          </button>
        </div>

        {/* Creators Directory */}
        <div className="flex flex-col gap-2 min-w-0">
          <div className="text-[11px] font-medium text-ink-tertiary uppercase tracking-[0.4px]">Creators</div>
          <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-none snap-x snap-mandatory select-none min-w-0 max-w-full">
            {creators.map(creator => {
              const isSelected = selectedCreator === creator.uid;
              const count = creators.indexOf(creator) === 0 ? activeDiscoverVideos.length : activeDiscoverVideos.filter(v => v?.uploader?.uid === creator.uid).length;
              return (
                <button
                  key={creator.uid}
                  onClick={() => setSelectedCreator(creator.uid)}
                  className={`flex items-center gap-2.5 px-3 py-1.5 rounded-full border snap-start cursor-pointer transition-colors whitespace-nowrap text-left shrink-0 ${isSelected ? 'bg-surface-elevated border-hairline-strong text-fg' : 'bg-surface border-custom-border text-muted hover:border-hairline-strong hover:text-fg'}`}
                >
                  {creator.avatar || creator.uid !== 'all' ? (
                    <img
                      src={resolveUserAvatar(creator.avatar, creator.uid || creator.username, 'ink', 64)}
                      alt=""
                      onError={(e) => handleAvatarError(e, creator.username)}
                      className="w-5 h-5 rounded-full object-cover shrink-0"
                    />
                  ) : (
                    <div className={`w-5 h-5 rounded-full bg-surface-3 flex items-center justify-center text-[10px] font-medium ${isSelected ? 'text-accent' : 'text-muted'}`}>
                      All
                    </div>
                  )}
                  <div>
                    <div className="text-[12px] font-medium leading-tight">{creator.username}</div>
                    <div className="text-[10px] text-ink-tertiary">{count} {count === 1 ? 'video' : 'videos'}</div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Category Pill Tabs */}
        <div className="flex gap-1.5 overflow-x-auto scrollbar-none flex-nowrap py-0.5 min-w-0 max-w-full">
          {categories.map(cat => {
            const isSelected = selectedCategory === cat;
            return (
              <button
                key={cat}
                onClick={() => setSelectedCategory(cat)}
                className={`relative px-3.5 py-1.5 rounded-full font-medium text-[12px] transition-colors cursor-pointer shrink-0 whitespace-nowrap select-none ${isSelected ? 'text-fg' : 'text-muted hover:text-fg'}`}
              >
                {isSelected && (
                  <m.span
                    layoutId="discover-category-pill"
                    transition={SPRING_LAYOUT}
                    className="absolute inset-0 rounded-full bg-surface-elevated border border-hairline-strong"
                  />
                )}
                <span className="relative z-10">{cat}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Discover Video Grid */}
      {filtered.length > 0 ? (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3 sm:gap-5">
            <AnimatePresence initial={false}>
              {filtered.slice(0, visibleCount).map(video => (
                <VideoCard
                  key={video.id}
                  video={video}
                  variant="discover"
                  inLibrary={isVideoInLibrary(video.id)}
                  onSelect={handleCardClick}
                  onShare={onShareVideo}
                  onPreview={onPreviewImage}
                  onImport={handleImport}
                />
              ))}
            </AnimatePresence>
          </div>
          <LoadMore
            visibleCount={visibleCount}
            totalItems={filtered.length}
            stepSize={16}
            onLoadMore={() => setVisibleCount((c) => c + 16)}
            itemLabel="videos"
          />
        </>
      ) : (
        <div className="flex-1 flex flex-col items-center justify-center py-20 border border-dashed border-custom-border rounded-xl bg-surface/40 text-center gap-4 select-none">
          <div className="w-16 h-16 rounded-full bg-accent/10 border border-accent/20 grid place-items-center text-accent">
            <Compass size={24} className="animate-pulse" trigger="parent" />
          </div>
          <div>
            <h3 className="text-base font-bold text-fg mb-1">No matching videos</h3>
            <p className="text-xs text-muted max-w-xs leading-relaxed">
              We couldn&apos;t find any shared videos matching your search filters. Try selecting a different category or creator.
            </p>
          </div>
        </div>
      )}

      {/* Premium Toast System */}
      <div className="fixed bottom-24 right-6 md:bottom-8 md:right-8 z-[9999] flex flex-col gap-2.5 pointer-events-none max-w-sm w-full">
        <AnimatePresence>
          {toasts.map(toast => (
              <m.div
                key={toast.id}
                initial={{ opacity: 0, y: 20, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -12, scale: 0.96, transition: { duration: 0.15 } }}
                className="linear-panel p-3.5 flex items-center gap-3 text-emerald-400 pointer-events-auto w-full select-none"
              >
              <div className="w-8 h-8 rounded-full bg-emerald-500/10 border border-emerald-500/20 grid place-items-center shrink-0">
                <CircleCheck size={16} trigger="parent" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-xs font-bold text-fg leading-none">Import Successful</p>
                <p className="text-[10px] text-muted truncate mt-1 leading-snug">{toast.message}</p>
              </div>
              </m.div>
          ))}
        </AnimatePresence>
      </div>
    </div>
  );
}
