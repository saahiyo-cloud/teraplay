import React, { useState } from 'react';
import { Trash, Play, Calendar, Clock, EyeOff } from 'kubai-icons-react/duotone';
import LoadMore from './LoadMore';

export default function HistoryView({ history, onClearHistory, onRemoveItem, onPlayVideo }) {
  const [visibleCount, setVisibleCount] = useState(15);
  const stepSize = 15;
  
  const groupHistory = (items) => {
    const today = [];
    const yesterday = [];
    const earlier = [];

    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const startOfYesterday = new Date(startOfToday.getTime() - 24 * 60 * 60 * 1000);

    items.forEach(item => {
      const date = new Date(item.watchedAt);
      if (date >= startOfToday) {
        today.push(item);
      } else if (date >= startOfYesterday) {
        yesterday.push(item);
      } else {
        earlier.push(item);
      }
    });

    return { today, yesterday, earlier };
  };

  const formatWatchTime = (isoString) => {
    const date = new Date(isoString);
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  };

  const formatWatchDate = (isoString) => {
    const date = new Date(isoString);
    return date.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });
  };

  const visibleHistory = history.slice(0, visibleCount);
  const { today, yesterday, earlier } = groupHistory(visibleHistory);

  const renderHistoryList = (list, sectionTitle) => {
    if (list.length === 0) return null;
    return (
      <div className="mb-8 animate-fade-in">
        <h3 className="flex items-center gap-2 text-xs font-bold text-muted uppercase tracking-wider mb-4 select-none">
          <Calendar size={14} className="text-accent" trigger="parent" />
          <span>{sectionTitle}</span>
        </h3>
        <div className="flex flex-col gap-3">
          {list.map(item => (
            <div 
              key={item.id} 
              className="linear-panel p-3.5 flex items-center gap-3.5 group hover:bg-surface-elevated hover:border-hairline-strong transition-colors"
            >
              {/* Thumbnail */}
              <div 
                className="w-20 md:w-28 aspect-video bg-surface-elevated rounded-lg overflow-hidden shrink-0 relative cursor-pointer select-none"
                onClick={() => onPlayVideo(item.videoId)}
              >
                <img 
                  src={item.thumbnail} 
                  alt={item.title} 
                  onError={(e) => {
                    const fallback = 'https://i.ibb.co/wbdZsJ5/x.jpg';
                    if (e.target.src !== fallback) {
                      e.target.src = fallback;
                    }
                  }}
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300" 
                />
                <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity duration-200 flex items-center justify-center">
                  <div className="w-8 h-8 rounded-full bg-accent text-bg grid place-items-center shadow-soft">
                    <Play size={14} className="ml-0.5" trigger="parent" />
                  </div>
                </div>
                <div className="absolute bottom-0 left-0 w-full h-1 bg-white/10 z-20">
                  <div className="h-full bg-accent" style={{ width: `${item.progress}%` }}></div>
                </div>
              </div>

              {/* Meta details */}
              <div className="flex-1 min-w-0 flex flex-col gap-1">
                <h4 
                  onClick={() => onPlayVideo(item.videoId)}
                  className="font-semibold text-xs md:text-sm text-fg leading-snug line-clamp-2 hover:text-accent cursor-pointer transition-colors duration-100"
                >
                  {item.title}
                </h4>
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[10px] md:text-xs text-muted font-medium">
                  <span className="flex items-center gap-1"><Clock size={11} trigger="parent" /> {formatWatchTime(item.watchedAt)}</span>
                  {sectionTitle === 'Earlier' && <span className="opacity-60">• {formatWatchDate(item.watchedAt)}</span>}
                  <span className="opacity-60">• {item.size}</span>
                  <span className="font-mono text-accent">({item.progress}% watched)</span>
                </div>
              </div>

              {/* Actions */}
              <div className="flex items-center gap-2 shrink-0">
                <button 
                  onClick={() => onRemoveItem(item.id)} 
                  className="btn-icon text-muted hover:text-rose-400 cursor-pointer"
                  aria-label="Delete history log"
                >
                  <Trash size={16} trigger="parent" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  };

  return (
    <div className="max-w-5xl w-full flex-1 flex flex-col">
      <header className="flex flex-col sm:flex-row justify-between items-start sm:items-end gap-4 mb-8">
        <div>
          <h1 className="text-2xl sm:text-[28px] font-semibold tracking-[-0.02em] text-fg">Watch History</h1>
          <p className="text-muted text-[13px] mt-1">Monitor streaming logs and manage your chronological watch log.</p>
        </div>
        {history.length > 0 && (
          <button 
            onClick={onClearHistory}
            className="linear-btn-secondary flex items-center gap-1.5 px-3.5 h-8 rounded-full text-[12px] font-medium text-muted hover:text-fg cursor-pointer"
          >
            <Trash className="w-3.5 h-3.5" trigger="parent" />
            <span>Clear history</span>
          </button>
        )}
      </header>

      {history.length > 0 ? (
        <>
          <div className="flex flex-col">
            {renderHistoryList(today, 'Today')}
            {renderHistoryList(yesterday, 'Yesterday')}
            {renderHistoryList(earlier, 'Earlier')}
          </div>
          <LoadMore
            visibleCount={visibleCount}
            totalItems={history.length}
            stepSize={stepSize}
            onLoadMore={() => setVisibleCount((c) => c + stepSize)}
            itemLabel="entries"
          />
        </>
      ) : (
        <div className="flex-1 flex flex-col items-center justify-center py-24 px-6 text-center border border-dashed border-custom-border rounded-xl bg-surface/40">
          <div className="w-16 h-16 bg-surface-elevated border border-custom-border rounded-full grid place-items-center mb-6 text-muted">
            <EyeOff size={28} trigger="parent" />
          </div>
          <h2 className="font-bold text-xl mb-2 text-fg">Your history is clean</h2>
          <p className="text-muted text-sm max-w-xs leading-relaxed mb-6">
            Videos played from your dashboard will automatically appear on this timeline.
          </p>
        </div>
      )}
    </div>
  );
}
