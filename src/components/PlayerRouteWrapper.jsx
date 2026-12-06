import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import PlayerView from './PlayerView';
import { api } from '../lib/api';

export default function PlayerRouteWrapper({ videos = [], discoverVideos = [], handleToggleFavorite, handleVideoSelect, handleUpdateVideo, handleIncrementVideoViewsAndPlays, currentUser, onDeleteVideo, onShareVideo, settings }) {
  const { id } = useParams();
  const navigate = useNavigate();

  const activeDiscover = discoverVideos || [];

  const activeVideoId = id || (videos.length > 0 ? videos[0].id : (activeDiscover.length > 0 ? activeDiscover[0].id : null));

  let activeVideo = videos.find(v => String(v.id) === String(activeVideoId));
  if (!activeVideo) {
    activeVideo = activeDiscover.find(v => String(v.id) === String(activeVideoId));
  }

  const [sharedVideo, setSharedVideo] = useState(null);
  const [loadingShare, setLoadingShare] = useState(false);

  useEffect(() => {
    if (activeVideo || !id) {
      setSharedVideo(null);
      setLoadingShare(false);
      return;
    }
    let cancelled = false;
    setLoadingShare(true);
    api.getShare(id)
      .then((data) => {
        if (!cancelled) setSharedVideo(data || null);
      })
      .catch(() => {
        if (!cancelled) setSharedVideo(null);
      })
      .finally(() => {
        if (!cancelled) setLoadingShare(false);
      });
    return () => {
      cancelled = true;
    };
  }, [id, activeVideo]);

  const resolvedVideo = activeVideo || sharedVideo;

  if (loadingShare) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-center text-muted gap-4">
        <Loader2 size={32} className="text-accent animate-spin" />
        <p className="text-sm">Loading shared video...</p>
      </div>
    );
  }

  if (!resolvedVideo) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-center text-muted gap-4">
        <p>No video selected.</p>
        <button
          className="px-5 py-2 bg-accent text-bg rounded-xl font-semibold hover:opacity-90 cursor-pointer"
          onClick={() => navigate('/')}
        >
          Go back Home
        </button>
      </div>
    );
  }

  const combinedRelated = [...videos, ...activeDiscover.filter(dv => !videos.some(v => String(v.id) === String(dv.id)))];

  return (
    <PlayerView
      video={resolvedVideo}
      relatedVideos={combinedRelated}
      onVideoSelect={handleVideoSelect}
      onBack={() => (currentUser ? navigate(-1) : navigate('/'))}
      onToggleFavorite={handleToggleFavorite}
      onUpdateVideo={handleUpdateVideo}
      onIncrementViewsAndPlays={handleIncrementVideoViewsAndPlays}
      currentUser={currentUser}
      onDeleteVideo={onDeleteVideo}
      onShareVideo={onShareVideo}
      settings={settings}
    />
  );
}
