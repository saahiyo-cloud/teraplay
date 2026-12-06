import { useState, useEffect, useRef, useCallback } from 'react';
import { api } from '../lib/api';

export function useVideos(currentUser) {
  const [videos, setVideos] = useState([]);
  const videosRef = useRef([]);
  const deletingVideoIdRef = useRef(null);

  useEffect(() => {
    videosRef.current = videos;
  }, [videos]);

  useEffect(() => {
    if (!currentUser) {
      setVideos([]);
      return;
    }

    let cancelled = false;
    (async () => {
      try {
        const data = await api.getVideos();
        if (cancelled) return;
        if (data) {
          setVideos(data);
        } else {
          const local = localStorage.getItem('teraplay_videos');
          if (local) {
            try {
              const parsed = JSON.parse(local);
              if (parsed && parsed.length > 0) {
                await api.putVideos(parsed);
                if (!cancelled) setVideos(parsed);
                localStorage.removeItem('teraplay_videos');
                return;
              }
            } catch (e) {
              console.error('Failed to parse local videos: ', e);
            }
          }
          setVideos([]);
        }
      } catch (e) {
        console.error('Failed to load videos:', e);
        if (!cancelled) setVideos([]);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [currentUser]);

  const setVideosInDb = (updated) => {
    setVideos(updated || []);
    if (currentUser) {
      api.putVideos(updated?.length ? updated : null).catch((err) =>
        console.error('Failed to save videos:', err)
      );
    }
  };

  const handleImportVideo = useCallback((video) => {
    const currentVideos = videosRef.current;
    const vidIdStr = String(video.id);
    if (currentVideos.some((v) => String(v.id) === vidIdStr)) {
      return;
    }

    const imported = {
      ...video,
      favorite: video.favorite || false,
      progress: 0,
      addedDate: new Date().toISOString(),
      relativeTime: 'Just now',
    };

    const updated = [imported, ...currentVideos];
    setVideos(updated);
    if (currentUser) {
      api.putVideos(updated).catch((err) => console.error('Failed to import video:', err));
    }
  }, [currentUser]);

  const handleToggleFavorite = (videoId, discoverVideosRef) => {
    const currentVideos = videosRef.current;
    const vidIdStr = String(videoId);
    const exists = currentVideos.some((v) => String(v.id) === vidIdStr);

    if (!exists) {
      const activeDiscover = discoverVideosRef?.current || [];
      const discVid = activeDiscover.find((v) => String(v.id) === vidIdStr);
      if (discVid) {
        handleImportVideo({ ...discVid, favorite: true });
        return;
      }
    }

    const updated = currentVideos.map((v) => {
      if (String(v.id) === vidIdStr) {
        return { ...v, favorite: !v.favorite };
      }
      return v;
    });
    setVideos(updated);
    if (currentUser) {
      api.putVideos(updated).catch((err) => console.error('Failed to toggle favorite:', err));
    }
  };

  const handleUpdateVideo = (updatedVideo) => {
    if (deletingVideoIdRef.current && String(updatedVideo.id) === String(deletingVideoIdRef.current)) {
      console.log('Skipping update/progress save for deleting video:', updatedVideo.id);
      return;
    }
    const currentVideos = videosRef.current;
    const safe = { ...updatedVideo };
    if (safe.progress === undefined || safe.progress === null || isNaN(safe.progress)) {
      safe.progress = 0;
    }
    const updated = currentVideos.map((v) => {
      const isTarget = String(v.id) === String(safe.id);
      const videoObj = isTarget ? { ...v, ...safe } : v;
      if (videoObj.progress === undefined || videoObj.progress === null || isNaN(videoObj.progress)) {
        videoObj.progress = 0;
      }
      return videoObj;
    });
    setVideos(updated);
    if (currentUser) {
      api.putVideos(updated).catch((err) => console.error('Failed to update video:', err));
      if (updatedVideo.uploader?.uid === currentUser.uid) {
        api.putDiscoverVideo(updatedVideo.id, {
          views: updatedVideo.views,
          plays: updatedVideo.plays,
          duration: updatedVideo.duration,
          category: updatedVideo.category,
        }).catch(() => {});
      }
    }
  };

  const handleIncrementVideoViewsAndPlays = (videoId) => {
    if (!currentUser) return;
    api.incrementDiscover(videoId).catch((err) =>
      console.error('Failed to increment views/plays:', err)
    );
  };

  return {
    videos,
    videosRef,
    deletingVideoIdRef,
    setVideosInDb,
    handleImportVideo,
    handleToggleFavorite,
    handleUpdateVideo,
    handleIncrementVideoViewsAndPlays,
  };
}
