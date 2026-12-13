import React, { useState, useRef, useEffect } from 'react';
import { Play, CircleCheck, CirclePlus, Share, Maximize, Trash } from 'kubai-icons-react/duotone';
import { m, useReducedMotion } from 'motion/react';
import { EASE_OUT, DURATION, SPRING_PRESS } from '../lib/motion';
import { resolveUserAvatar, handleAvatarError } from '../utils/getAvatarUrl';
import { formatRelativeTime } from '../utils/formatRelativeTime';

const FALLBACK_THUMBNAIL = 'https://i.ibb.co/wbdZsJ5/x.jpg';

export default function VideoCard({ 
  video, 
  variant = 'library', 
  inLibrary = false, 
  onSelect, 
  onDelete, 
  onShare, 
  onPreview, 
  onImport 
}) {
  const [imgSrc, setImgSrc] = useState(video.thumbnail || FALLBACK_THUMBNAIL);
  const [imageLoaded, setImageLoaded] = useState(false);
  const [usedFallback, setUsedFallback] = useState(false);
  const sharpImgRef = useRef(null);
  const reduceMotion = useReducedMotion();

  const markLoaded = () => setImageLoaded(true);

  useEffect(() => {
    setImgSrc(video.thumbnail || FALLBACK_THUMBNAIL);
    setImageLoaded(false);
    setUsedFallback(false);
  }, [video.thumbnail]);

  // Cached images often skip onLoad — clear spinner if already decoded.
  useEffect(() => {
    const img = sharpImgRef.current;
    if (!img) return;

    const syncCached = () => {
      if (img.complete && img.naturalWidth > 0) {
        setImageLoaded(true);
        return true;
      }
      return false;
    };

    if (syncCached()) return;

    // microtask + rAF covers late cache paint after src attach
    const id = requestAnimationFrame(() => syncCached());
    const t = setTimeout(() => {
      if (syncCached()) return;
      // Hung thumbnail URL: stop spinning forever
      if (!usedFallback) {
        setUsedFallback(true);
        setImgSrc(FALLBACK_THUMBNAIL);
      } else {
        setImageLoaded(true);
      }
    }, 8000);

    return () => {
      cancelAnimationFrame(id);
      clearTimeout(t);
    };
  }, [imgSrc, usedFallback]);

  const handleImageError = () => {
    if (!usedFallback) {
      setUsedFallback(true);
      setImgSrc(FALLBACK_THUMBNAIL);
      return;
    }
    setImageLoaded(true);
  };

  const handleCardClick = () => {
    if (onSelect) onSelect(video);
  };

  const handleImportClick = (e) => {
    e.stopPropagation();
    if (onImport) onImport(e, video);
  };

  const handleDeleteClick = (e) => {
    e.stopPropagation();
    if (onDelete) onDelete(video.id);
  };

  const handleShareClick = (e) => {
    e.stopPropagation();
    if (onShare) onShare(video);
  };

  const handlePreviewClick = (e) => {
    e.stopPropagation();
    if (onPreview) onPreview({ url: imgSrc, title: video.title });
  };

  return (
    <m.div
      initial={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 4 }}
      animate={reduceMotion ? { opacity: 1 } : { opacity: 1, y: 0 }}
      exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 4 }}
      whileTap={reduceMotion ? undefined : { scale: 0.985 }}
      transition={{
        duration: DURATION.base,
        ease: EASE_OUT,
        scale: SPRING_PRESS,
      }}
      className="linear-panel group cursor-pointer overflow-hidden flex flex-col relative hover:bg-surface-elevated hover:border-hairline-strong transition-colors"
      onClick={handleCardClick}
    >
      <div className="aspect-video bg-surface-elevated relative overflow-hidden shrink-0 flex items-center justify-center">
        {!imageLoaded && (
          <div className="absolute inset-0 bg-fg/5 animate-pulse flex items-center justify-center z-10">
            <div className="w-8 h-8 border-2 border-accent/25 border-t-transparent rounded-full animate-spin"></div>
          </div>
        )}

        <img 
          src={imgSrc} 
          alt="" 
          onError={handleImageError}
          className="absolute inset-0 w-full h-full object-cover blur-md opacity-35 scale-110 pointer-events-none select-none" 
        />
        <img 
          ref={sharpImgRef}
          src={imgSrc} 
          alt={video.title} 
          loading="lazy"
          decoding="async"
          onLoad={markLoaded}
          onError={handleImageError}
          className={`relative z-10 max-w-full max-h-full object-contain transition-[transform,opacity] duration-300 ease-[cubic-bezier(0.23,1,0.32,1)] hover-scale-subtle ${imageLoaded ? 'opacity-90 group-hover:opacity-100' : 'opacity-0'}`} 
        />
        
        {variant === 'discover' ? (
          <>
            <button
              type="button"
              onClick={handleShareClick}
              className="hidden md:flex absolute top-2.5 left-2.5 z-20 w-8 h-8 rounded-lg bg-black/60 hover:bg-accent hover:text-bg border border-white/10 hover:border-accent active:scale-95 items-center justify-center transition-[opacity,background-color,border-color,color,transform] cursor-pointer md:opacity-0 md:group-hover:opacity-100 duration-150 text-white/75 hover:text-white"
              title="Share Video"
            >
              <Share size={14} trigger="parent" />
            </button>

            <button
              type="button"
              disabled={inLibrary}
              onClick={handleImportClick}
              className={`hidden md:flex absolute top-2.5 left-12 z-20 w-8 h-8 rounded-lg border items-center justify-center transition-[opacity,background-color,border-color,color,transform] md:opacity-0 md:group-hover:opacity-100 duration-150 cursor-pointer ${inLibrary ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400 cursor-default' : 'bg-black/60 hover:bg-accent hover:text-bg border-white/10 hover:border-accent active:scale-95 text-white/75 hover:text-white'}`}
              title={inLibrary ? "In Library" : "Import to Library"}
            >
              {inLibrary ? <CircleCheck size={14} trigger="parent" /> : <CirclePlus size={14} trigger="parent" />}
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              onClick={handleDeleteClick}
              className="hidden md:flex absolute top-2.5 left-2.5 z-20 w-8 h-8 rounded-lg bg-black/60 hover:bg-rose-500 hover:text-white border border-white/10 hover:border-rose-500 active:scale-95 items-center justify-center transition-[opacity,background-color,border-color,color,transform] cursor-pointer md:opacity-0 md:group-hover:opacity-100 duration-150 text-white/75 hover:text-white"
              title="Delete Video"
            >
              <Trash size={14} trigger="parent" />
            </button>

            <button
              type="button"
              onClick={handleShareClick}
              className="hidden md:flex absolute top-2.5 left-12 z-20 w-8 h-8 rounded-lg bg-black/60 hover:bg-accent hover:text-bg border border-white/10 hover:border-accent active:scale-95 items-center justify-center transition-[opacity,background-color,border-color,color,transform] cursor-pointer md:opacity-0 md:group-hover:opacity-100 duration-150 text-white/75 hover:text-white"
              title="Share Video"
            >
              <Share size={14} trigger="parent" />
            </button>
          </>
        )}

        <button
          type="button"
          onClick={handlePreviewClick}
          className="hidden md:flex absolute top-2.5 right-2.5 z-20 w-8 h-8 rounded-lg bg-black/60 hover:bg-black/90 text-white/80 hover:text-white border border-white/10 hover:border-white/20 active:scale-95 items-center justify-center transition-[opacity,background-color,border-color,color,transform] cursor-pointer md:opacity-0 md:group-hover:opacity-100 duration-150"
          title="Enlarge Thumbnail"
        >
          <Maximize size={14} trigger="parent" />
        </button>

        <div className="absolute bottom-2 right-2 sm:bottom-2.5 sm:right-2.5 bg-black/75 backdrop-blur-sm px-1.5 py-0.5 sm:px-2 sm:py-0.5 rounded text-[10px] font-mono font-semibold border border-white/10 text-white z-20">
          {video.duration}
        </div>
        
        {variant === 'discover' && video.resolution && (
          <div className="hidden sm:block absolute bottom-2.5 left-2.5 bg-black/75 backdrop-blur-sm px-2 py-0.5 rounded text-[9px] font-mono border border-white/10 text-accent font-semibold z-20">
            {video.resolution}
          </div>
        )}

        <div className="absolute inset-0 flex items-center justify-center bg-black/35 opacity-0 group-hover:opacity-100 transition-opacity duration-200">
          <div className="w-10 h-10 bg-accent rounded-full grid place-items-center text-white">
            <Play size={16} className="ml-0.5" trigger="parent" />
          </div>
        </div>

        {variant !== 'discover' && video.progress > 0 && (
          <div className="absolute bottom-0 left-0 w-full h-1 bg-white/15 z-20">
            <div className="h-full bg-accent" style={{ width: `${video.progress}%` }}></div>
          </div>
        )}
      </div>

      <div className="p-2.5 sm:p-4 flex-1 flex flex-col gap-2 sm:gap-3">
        <h3 className="font-medium text-[12px] sm:text-[14px] leading-snug line-clamp-1 sm:line-clamp-2 text-fg">
          {video.title}
        </h3>
        
        {variant === 'discover' ? (
          <div className="flex justify-between items-center gap-2 text-[10px] sm:text-[11px] mt-auto border-t border-custom-border/40 pt-2 sm:pt-2.5">
            <div className="flex items-center gap-1.5 min-w-0 flex-1">
              {video.uploader && (
                <>
                  <img 
                    src={resolveUserAvatar(video.uploader.avatar, video.uploader.uid || video.uploader.username, 'ink', 64)} 
                    alt="" 
                    onError={(e) => handleAvatarError(e, video.uploader.username)}
                    className="w-4 h-4 rounded-full object-cover border border-custom-border/50 shrink-0" 
                  />
                  <span className="text-muted truncate font-medium">{video.uploader.username}</span>
                </>
              )}
              <span className="hidden sm:inline-flex px-1.5 py-0.5 rounded bg-accent/10 border border-accent/25 text-[8px] font-bold text-accent uppercase tracking-wider shrink-0">
                {video.category || 'General'}
              </span>
            </div>
            
            <div className="flex items-center gap-1 text-muted font-mono font-medium shrink-0">
              {video.views > 0 && (
                <span className="hidden sm:inline">
                  {video.views >= 1000 ? `${(video.views/1000).toFixed(0)}K` : video.views} views •
                </span>
              )}
              <span>{video.size}</span>
            </div>
          </div>
        ) : variant === 'home' ? (
          <div className="flex justify-between items-center gap-2 text-[10px] sm:text-xs text-muted mt-auto font-medium">
            <span className="font-mono shrink-0">{video.size}</span>
            <span className="truncate">{video.timeLeft || formatRelativeTime(video.lastWatched || video.addedDate, video.relativeTime || 'In progress')}</span>
          </div>
        ) : (
          <div className="flex justify-between items-center gap-2 text-[10px] sm:text-xs text-muted mt-auto font-medium">
            <span className="font-mono shrink-0">{video.size}</span>
            <div className="flex items-center gap-1.5 min-w-0 shrink-0">
              <span className="hidden sm:inline-flex px-1.5 py-0.5 rounded bg-accent/10 border border-accent/25 text-[8px] font-bold text-accent uppercase tracking-wider">
                {video.category || 'General'}
              </span>
              <span className="hidden sm:inline">•</span>
              <span className="truncate">{formatRelativeTime(video.lastWatched || video.addedDate, video.relativeTime || 'Library')}</span>
            </div>
          </div>
        )}
      </div>
    </m.div>
  );
}

export function VideoCardSkeleton() {
  return (
    <div className="linear-panel animate-pulse flex flex-col overflow-hidden">
      <div className="aspect-video bg-surface-elevated relative overflow-hidden shrink-0 flex items-center justify-center">
        <div className="absolute inset-0 bg-fg/5"></div>
      </div>
      <div className="p-4 flex-1 flex flex-col gap-3">
        <div className="h-4 bg-fg/10 rounded w-5/6"></div>
        <div className="h-3 bg-fg/5 rounded w-2/3 mt-1"></div>
        <div className="flex justify-between items-center mt-auto border-t border-custom-border pt-3">
          <div className="h-3 bg-fg/5 rounded w-1/4"></div>
          <div className="h-3 bg-fg/5 rounded w-1/4"></div>
        </div>
      </div>
    </div>
  );
}
