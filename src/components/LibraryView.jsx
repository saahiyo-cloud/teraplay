import React, { useState, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Search, Filter, Layers } from 'kubai-icons-react/duotone';
import { m, AnimatePresence } from 'motion/react';
import { SPRING_LAYOUT } from '../lib/motion';
import VideoCard from './VideoCard';
import LoadMore from './LoadMore';

export default function LibraryView({ videos, onVideoSelect, onPreviewImage, onDeleteVideo, onShareVideo }) {
  const [searchQuery, setSearchQuery] = useState('');
  const [sortKey, setSortKey] = useState('date');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [visibleCount, setVisibleCount] = useState(16);
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();

  const categories = ['All', 'General', 'Cinema', 'Lo-Fi', 'Animation', 'Nature', 'Tech', 'Tutorials'];

  const activeTab = searchParams.get('tab') || 'all';

  useEffect(() => {
    setVisibleCount(16);
  }, [searchQuery, activeTab, selectedCategory, sortKey]);
  const setActiveTab = (tab) => {
    setSearchParams({ tab });
  };

  let filtered = [...videos];
  if (activeTab === 'favorites') {
    filtered = filtered.filter(v => v.favorite);
  } else if (activeTab === 'recent') {
    filtered = filtered.filter(v => v.progress > 0);
  }

  if (searchQuery.trim()) {
    const query = searchQuery.toLowerCase();
    filtered = filtered.filter(v => 
      v.title.toLowerCase().includes(query) || 
      (v.description && v.description.toLowerCase().includes(query))
    );
  }

  const filteredBeforeCategory = [...filtered];

  if (selectedCategory !== 'All') {
    filtered = filtered.filter(v => (v.category || 'General') === selectedCategory);
  }

  filtered.sort((a, b) => {
    if (sortKey === 'title') {
      return a.title.localeCompare(b.title);
    } else if (sortKey === 'size') {
      const getVal = (str) => {
        const num = parseFloat(str);
        if (str.includes('GB')) return num * 1024;
        return num;
      };
      return getVal(b.size) - getVal(a.size);
    } else {
      return new Date(b.addedDate) - new Date(a.addedDate);
    }
  });

  const cycleSort = () => {
    if (sortKey === 'date') setSortKey('title');
    else if (sortKey === 'title') setSortKey('size');
    else setSortKey('date');
  };

  const getSortLabel = () => {
    if (sortKey === 'title') return 'Sort: A-Z';
    if (sortKey === 'size') return 'Sort: Size';
    return 'Sort: Date Added';
  };

  const handleCardClick = (video) => {
    onVideoSelect(video);
    navigate(`/player/${video.id}`);
  };

  const allCount = videos.length;
  const favoritesCount = videos.filter(v => v.favorite).length;
  const recentCount = videos.filter(v => v.progress > 0).length;

  const isVideoFile = (fileName) => {
    if (!fileName) return false;
    const ext = fileName.split('.').pop().toLowerCase();
    return ['mp4', 'mkv', 'webm', 'avi', 'mov', 'flv', '3gp', 'm4v', 'ts', 'm3u8'].includes(ext);
  };

  const libraryVideos = filtered.filter(v => isVideoFile(v.title || v.name));
  const libraryOtherFiles = filtered.filter(v => !isVideoFile(v.title || v.name));

  return (
    <div className="flex-1 min-w-0 w-full flex flex-col">
      <header className="mb-8 flex flex-col gap-4 min-w-0">
        <div className="flex items-baseline gap-2.5 select-none">
          <h1 className="text-2xl sm:text-[28px] font-semibold tracking-[-0.02em] text-fg">My Library</h1>
          <span className="text-[13px] font-medium text-muted font-mono">({allCount} {allCount === 1 ? 'file' : 'files'})</span>
        </div>
        
        <div className="flex flex-col lg:flex-row justify-between items-stretch lg:items-center gap-3 flex-wrap">
          {/* Tabs */}
          <div className="flex gap-1 bg-surface p-1 rounded-full border border-custom-border shrink-0 overflow-x-auto scrollbar-none flex-nowrap max-w-full">
            {[
              { id: 'all', label: 'All Videos', count: allCount },
              { id: 'favorites', label: 'Favorites', count: favoritesCount },
              { id: 'recent', label: 'Recent', count: recentCount }
            ].map(tab => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  className={`relative px-3.5 py-1.5 rounded-full font-medium text-[12px] transition-colors cursor-pointer shrink-0 whitespace-nowrap flex items-center gap-2 ${active ? 'text-fg' : 'text-muted hover:text-fg'}`}
                  onClick={() => setActiveTab(tab.id)}
                >
                  {active && (
                    <m.span
                      layoutId="library-tab-pill"
                      transition={SPRING_LAYOUT}
                      className="absolute inset-0 rounded-full bg-surface-elevated border border-custom-border"
                    />
                  )}
                  <span className="relative z-10">{tab.label}</span>
                  <span className="relative z-10 text-[11px] px-1.5 py-0.5 rounded-full font-mono bg-bg text-muted">
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Search and Sort */}
          <div className="flex gap-2.5 flex-1 lg:max-w-xl">
            <div className="flex-1 bg-[#070809] light:bg-bg border border-custom-border px-3.5 py-1 rounded-full text-fg text-[13px] flex items-center gap-2.5 shadow-[inset_0_1px_2px_rgba(0,0,0,0.45)] focus-within:border-hairline-strong focus-within:ring-2 focus-within:ring-accent-focus/35 transition-[border-color,box-shadow] duration-150">
              <Search className="text-ink-tertiary shrink-0 w-4 h-4" trigger="parent" />
              <input 
                type="text" 
                placeholder="Search your library..." 
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full bg-transparent border-none outline-none text-fg h-7 placeholder:text-ink-tertiary text-[13px]"
                aria-label="Search library"
              />
            </div>
            <button 
              className="linear-btn-secondary flex items-center justify-center gap-1.5 px-4 h-9 rounded-full font-medium text-[12px] select-none cursor-pointer shrink-0"
              onClick={cycleSort} 
              aria-label="Sort library"
            >
              <Filter className="shrink-0 w-3.5 h-3.5 text-muted" trigger="parent" />
              <span className="hidden sm:inline">{getSortLabel()}</span>
              <span className="inline sm:hidden">{getSortLabel().replace('Sort: ', '')}</span>
            </button>
          </div>
        </div>

        {/* Category Pill Tabs */}
        <div className="flex gap-1.5 overflow-x-auto scrollbar-none flex-nowrap pt-3 border-t border-custom-border">
          {categories.map(cat => {
            const isSelected = selectedCategory === cat;
            const count = cat === 'All' ? filteredBeforeCategory.length : filteredBeforeCategory.filter(v => (v.category || 'General') === cat).length;
            return (
              <button
                key={cat}
                onClick={() => setSelectedCategory(cat)}
                className={`relative px-3 py-1.5 rounded-full font-medium text-[12px] transition-colors cursor-pointer shrink-0 whitespace-nowrap select-none flex items-center gap-1.5 ${isSelected ? 'text-fg' : 'text-muted hover:text-fg'}`}
              >
                {isSelected && (
                  <m.span
                    layoutId="library-category-pill"
                    transition={SPRING_LAYOUT}
                    className="absolute inset-0 rounded-full bg-surface-elevated border border-hairline-strong"
                  />
                )}
                <span className="relative z-10">{cat}</span>
                <span className="relative z-10 text-[11px] font-mono text-ink-tertiary">
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      </header>

      {libraryVideos.length > 0 || libraryOtherFiles.length > 0 ? (
        <div className="flex flex-col gap-10">
          {libraryVideos.length > 0 && (
            <section>
              <h2 className="text-[13px] font-medium tracking-[0.4px] text-ink-muted mb-4 flex items-center gap-2 select-none uppercase">
                <span className="w-1.5 h-1.5 rounded-full bg-accent"></span>
                <span>Videos</span>
                <span className="text-[12px] font-normal text-muted font-mono">({libraryVideos.length})</span>
              </h2>
              <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-3 sm:gap-5">
                <AnimatePresence initial={false}>
                  {libraryVideos.slice(0, visibleCount).map(video => (
                    <VideoCard
                      key={video.id}
                      video={video}
                      variant="library"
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
                totalItems={libraryVideos.length}
                stepSize={16}
                onLoadMore={() => setVisibleCount((c) => c + 16)}
                itemLabel="videos"
              />
            </section>
          )}

          {libraryOtherFiles.length > 0 && (
            <section className={libraryVideos.length > 0 ? "border-t border-custom-border/40 pt-8" : ""}>
              <h2 className="text-sm md:text-base font-bold tracking-tight text-fg mb-4 flex items-center gap-2 select-none uppercase">
                <span className="w-1.5 h-1.5 rounded-full bg-muted"></span>
                <span>Images & Other Files</span>
                <span className="text-xs font-normal text-muted font-mono">({libraryOtherFiles.length})</span>
              </h2>
              <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-4 md:gap-8">
                <AnimatePresence initial={false}>
                  {libraryOtherFiles.map(video => (
                    <VideoCard
                      key={video.id}
                      video={video}
                      variant="library"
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
        </div>
      ) : (
        <div className="flex-1 flex flex-col items-center justify-center py-24 px-6 text-center border border-dashed border-custom-border rounded-xl bg-surface/40">
          <div className="w-16 h-16 bg-surface-elevated border border-custom-border rounded-full grid place-items-center mb-6 text-muted">
            <Layers size={28} trigger="parent" />
          </div>
          <h2 className="font-bold text-xl mb-2 text-fg">No items found</h2>
          <p className="text-muted text-sm max-w-xs leading-relaxed">
            {searchQuery 
              ? 'No matching files match your search query. Try another keyword.' 
              : activeTab === 'favorites' 
                ? 'Mark videos as favorites to see them here!' 
                : 'No playback history recorded yet.'
            }
          </p>
        </div>
      )}

    </div>
  );
}
