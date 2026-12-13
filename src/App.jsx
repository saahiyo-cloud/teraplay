import { useState, useEffect, Suspense, lazy } from 'react';
import { LazyMotion, MotionConfig, domMax, m, AnimatePresence, useReducedMotion } from 'motion/react';
import { EASE_OUT, DURATION } from './lib/motion';
import { createHashRouter, RouterProvider, Routes, Route, useNavigate, Link, useLocation } from 'react-router-dom';
import { Loader, CircleAlert, Play, History, User, Settings, CircleX } from 'kubai-icons-react/duotone';
import Sidebar from './components/Sidebar';
import ErrorBoundary from './components/ErrorBoundary';
import ConfirmDialog from './components/ConfirmDialog';
import ShareModal from './components/ShareModal';
import CommandPalette from './components/CommandPalette';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { api } from './lib/api';
import { useDocumentMeta } from './hooks/useDocumentMeta';
import { useProfile } from './hooks/useProfile';
import { useSettings } from './hooks/useSettings';
import { useDiscover } from './hooks/useDiscover';
import { useHistory } from './hooks/useHistory';
import { useVideos } from './hooks/useVideos';
import { useFetch } from './hooks/useFetch';

// Lazy-load route views to split the bundle. Heavy dependencies like hls.js
// (via PlayerRouteWrapper/PlayerView), framer-motion, and view-only code are
// only fetched when the route is accessed.
const HomeView = lazy(() => import('./components/HomeView'));
const DiscoverView = lazy(() => import('./components/DiscoverView'));
const LibraryView = lazy(() => import('./components/LibraryView'));
const ProfileView = lazy(() => import('./components/ProfileView'));
const SettingsView = lazy(() => import('./components/SettingsView'));
const HistoryView = lazy(() => import('./components/HistoryView'));
const LandingPage = lazy(() => import('./components/LandingPage'));
const AuthScreen = lazy(() => import('./components/AuthScreen'));
const NotFoundView = lazy(() => import('./components/NotFoundView'));
const PlayerRouteWrapper = lazy(() => import('./components/PlayerRouteWrapper'));
const FilesView = lazy(() => import('./components/FilesView'));

const SuspenseFallback = () => (
  <div className="fixed inset-0 bg-bg z-[9999] flex items-center justify-center font-body">
    <Loader size={40} className="text-accent animate-spin" trigger="parent" />
  </div>
);

const RouteSuspenseFallback = () => (
  <div className="flex-1 flex items-center justify-center min-h-[50vh] font-body">
    <Loader size={28} className="text-accent animate-spin" trigger="parent" />
  </div>
);

// Synchronously apply theme and migrate/clear mock data from localStorage
(() => {
  // Apply theme mode to prevent FOUC (Flash of Unstyled Content)
  const savedTheme = localStorage.getItem('teraplay_theme_mode') || 'dark';
  const root = document.documentElement;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (savedTheme === 'light') {
    root.classList.add('light');
    root.classList.remove('dark');
    if (meta) meta.setAttribute('content', '#ffffff');
  } else if (savedTheme === 'dark') {
    root.classList.add('dark');
    root.classList.remove('light');
    if (meta) meta.setAttribute('content', '#010102');
  } else if (savedTheme === 'system') {
    const isDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    root.classList.toggle('dark', isDark);
    root.classList.toggle('light', !isDark);
    if (meta) meta.setAttribute('content', isDark ? '#010102' : '#ffffff');
  }

  const saved = localStorage.getItem('teraplay_accent');
  if (saved) {
    try {
      const color = JSON.parse(saved);
      document.documentElement.style.setProperty('--color-accent', color.value);
      document.documentElement.style.setProperty('--color-accent-muted', color.muted);
      document.documentElement.style.setProperty('--accent', color.value);
      document.documentElement.style.setProperty('--accent-muted', color.muted);
    } catch (e) {
      console.error('Failed to parse theme color on boot: ', e);
    }
  }

  if (!localStorage.getItem('teraplay_mock_cleaned_v2')) {
    localStorage.removeItem('teraplay_videos');
    localStorage.removeItem('teraplay_downloads');
    localStorage.removeItem('teraplay_history');
    localStorage.setItem('teraplay_mock_cleaned_v2', 'true');
  }

  const params = new URLSearchParams(window.location.search);
  const sharedVideoId = params.get('id');
  if (sharedVideoId) {
    window.history.replaceState(null, '', window.location.pathname);
    window.location.hash = `/player/${sharedVideoId}`;
  }
})();

function AppShell() {
  const navigate = useNavigate();
  const location = useLocation();
  const { currentUser, authLoading } = useAuth();
  const reduceMotion = useReducedMotion();

  // Redirect logged-in users away from the /auth page to prevent the 404 view
  useEffect(() => {
    if (currentUser && location.pathname === '/auth') {
      navigate('/', { replace: true });
    }
  }, [currentUser, location.pathname, navigate]);

  // Warm the lazy Player+hls.js chunk after login so first paste→play isn't
  // blocked on downloading ~560KB of player code.
  useEffect(() => {
    if (!currentUser) return;
    const idle = window.requestIdleCallback
      ? window.requestIdleCallback(() => { import('./components/PlayerRouteWrapper'); }, { timeout: 2500 })
      : window.setTimeout(() => { import('./components/PlayerRouteWrapper'); }, 800);
    return () => {
      if (window.cancelIdleCallback && typeof idle === 'number') {
        try { window.cancelIdleCallback(idle); } catch {}
      } else {
        clearTimeout(idle);
      }
    };
  }, [currentUser]);

  // Sidebar (local UI state)
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => {
    return localStorage.getItem('teraplay_sidebar_collapsed') === 'true';
  });
  const handleToggleSidebar = () => {
    setSidebarCollapsed(prev => {
      const next = !prev;
      localStorage.setItem('teraplay_sidebar_collapsed', next.toString());
      return next;
    });
  };

  // Data hooks
  const { userProfile } = useProfile(currentUser);
  const { settings, handleUpdateSettings, handleResetData } = useSettings(currentUser);
  


  const { discoverVideos, discoverVideosRef, dbCategories, topCreators } = useDiscover(currentUser);
  const { history, historyRef, setHistoryInDb, handleRemoveHistoryItem, clearAllHistory } = useHistory(currentUser);
  const {
    videos, videosRef, deletingVideoIdRef, setVideosInDb,
    handleImportVideo, handleToggleFavorite, handleUpdateVideo, handleIncrementVideoViewsAndPlays
  } = useVideos(currentUser);
  const { isFetching, fetchError, fetchStep, handleFetch, setFetchError } = useFetch(
    currentUser, navigate, { videosRef, historyRef, userProfile, setVideosInDb, setHistoryInDb, shareToDiscover: settings.shareToDiscover === true }
  );

  useDocumentMeta(location, videos, discoverVideos);

  // UI modal state
  const [confirmDialog, setConfirmDialog] = useState({ isOpen: false, title: '', message: '', onConfirm: null });
  const [previewImage, setPreviewImage] = useState(null);
  const [shareVideo, setShareVideo] = useState(null);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);

  // Sync public metadata updates into the current user's private library
  useEffect(() => {
    if (!currentUser || !videos || videos.length === 0 || !discoverVideos || discoverVideos.length === 0) {
      return;
    }

    // O(1) lookup by ID instead of O(n) find inside an O(n) map.
    const discoverById = new Map(discoverVideos.map(pv => [String(pv.id), pv]));

    let mutated = false;
    const synced = videos.map(v => {
      const publicVid = discoverById.get(String(v.id));
      if (!publicVid) return v;

      const updates = {};
      if (publicVid.duration && publicVid.duration !== '02:00' && publicVid.duration !== v.duration) {
        updates.duration = publicVid.duration;
      }
      if (publicVid.resolution && publicVid.resolution !== 'Auto' && publicVid.resolution !== v.resolution) {
        updates.resolution = publicVid.resolution;
      }
      if (publicVid.category && publicVid.category !== v.category) {
        updates.category = publicVid.category;
      }
      if (typeof publicVid.views === 'number' && publicVid.views !== v.views) {
        updates.views = publicVid.views;
      }
      if (typeof publicVid.plays === 'number' && publicVid.plays !== v.plays) {
        updates.plays = publicVid.plays;
      }

      if (Object.keys(updates).length === 0) return v;

      mutated = true;
      return { ...v, ...updates };
    });

    if (mutated) {
      setVideosInDb(synced);
    }
  }, [currentUser, videos, discoverVideos, setVideosInDb]);

  // --- Orchestration handlers ---

  const handleVideoSelect = (video) => {
    const currentVideos = videosRef.current;
    const currentHistory = historyRef.current;
    const vidIdStr = String(video.id);

    const updatedVideos = currentVideos.map(v => {
      const isSelected = String(v.id) === vidIdStr;
      const currentProgress = typeof v.progress === 'number' && !isNaN(v.progress) ? v.progress : 0;
      return {
        ...v,
        progress: isSelected
          ? (currentProgress === 0 ? 1 : currentProgress)
          : currentProgress,
        relativeTime: isSelected ? 'Just now' : (v.relativeTime || 'Just now'),
        addedDate: isSelected ? new Date().toISOString() : (v.addedDate || new Date().toISOString())
      };
    });

    const filteredHistory = currentHistory.filter(h => String(h.videoId) !== vidIdStr);
    const videoProgress = typeof video.progress === 'number' && !isNaN(video.progress) ? video.progress : 0;
    const newRecord = {
      id: `h_${Date.now()}`,
      videoId: video.id,
      title: video.title,
      size: video.size,
      duration: video.duration,
      thumbnail: video.thumbnail,
      progress: videoProgress === 0 ? 1 : videoProgress,
      watchedAt: new Date().toISOString()
    };
    const updatedHistory = [newRecord, ...filteredHistory].slice(0, 50);

    setVideosInDb(updatedVideos);
    setHistoryInDb(updatedHistory);

    // Warm the signed HLS manifest before navigation finishes mounting PlayerView.
    if (video?.videoUrl) {
      try {
        fetch(video.videoUrl, { mode: 'cors', credentials: 'omit' }).catch(() => {});
      } catch { /* ignore */ }
    }
  };

  const handleDeleteVideo = (videoId) => {
    const vidIdStr = String(videoId);
    deletingVideoIdRef.current = vidIdStr;
    const matched = videosRef.current.find(v => String(v.id) === vidIdStr);
    const title = matched ? matched.title : 'this video';
    setConfirmDialog({
      isOpen: true,
      title: 'Delete Video',
      message: `Are you sure you want to delete "${title}" from your library?`,
      onConfirm: () => {
        setConfirmDialog(d => ({ ...d, isOpen: false }));

        const currentVideos = videosRef.current;
        const currentHistory = historyRef.current;
        const updatedVideos = currentVideos.filter(v => String(v.id) !== vidIdStr);
        const updatedHistory = currentHistory.filter(h => String(h.videoId) !== vidIdStr);

        if (window.location.hash.includes(vidIdStr)) {
          navigate('/', { replace: true });
        }

        setVideosInDb(updatedVideos);
        setHistoryInDb(updatedHistory);
        if (currentUser) {
          api.deleteProgress(videoId).catch((err) =>
            console.error('Failed to delete progress from database:', err)
          );
        }

        setTimeout(() => {
          if (deletingVideoIdRef.current === vidIdStr) {
            deletingVideoIdRef.current = null;
          }
        }, 100);
      },
      onCancel: () => {
        setConfirmDialog(d => ({ ...d, isOpen: false }));
        deletingVideoIdRef.current = null;
      }
    });
  };

  const handleClearAllHistory = () => {
    setConfirmDialog({
      isOpen: true,
      title: 'Clear Watch History',
      message: 'Are you sure you want to clear your complete watch history? This cannot be undone.',
      onConfirm: () => {
        clearAllHistory();
        setConfirmDialog(d => ({ ...d, isOpen: false }));
      },
    });
  };

  const handlePlayFromHistory = (videoId) => {
    const matched = videos.find(v => String(v.id) === String(videoId));
    if (matched) {
      handleVideoSelect(matched);
      navigate(`/player/${videoId}`);
    } else {
      navigate('/');
    }
  };

  const onToggleFavorite = (videoId) => handleToggleFavorite(videoId, discoverVideosRef);

  const onResetData = () => {
    handleResetData(() => {
      localStorage.removeItem('teraplay_videos');
      localStorage.removeItem('teraplay_history');
      setVideosInDb([]);
      setHistoryInDb([]);
      if (currentUser) {
        api.clearAllProgress().catch((err) => console.error('Failed to clear progress:', err));
      }
    });
  };

  // --- Auth guards ---

  if (authLoading) {
    return (
      <div className="fixed inset-0 bg-bg z-[9999] flex items-center justify-center font-body">
        <div className="flex flex-col items-center gap-4 text-center">
          <Loader size={40} className="text-accent animate-spin" trigger="parent" />
          <p className="text-sm text-muted animate-pulse font-medium">Initializing Secure Connection...</p>
        </div>
      </div>
    );
  }

  if (!currentUser) {
    if (location.pathname === '/auth') {
      const initialIsSignUp = location.state?.isSignUp || false;
      return (
        <Suspense fallback={<SuspenseFallback />}>
          <AuthScreen onClose={() => navigate('/')} initialIsSignUp={initialIsSignUp} />
        </Suspense>
      );
    }
    if (location.pathname.startsWith('/player/')) {
      return (
        <div className="min-h-screen bg-bg text-fg flex flex-col">
          <header className="h-16 border-b border-custom-border bg-glass backdrop-blur-2xl px-4 md:px-8 flex items-center justify-between">
            <Link to="/" className="flex items-center gap-2 font-bold text-base text-fg">
              <div className="w-7 h-7 bg-accent rounded-lg grid place-items-center text-bg">
                <Play size={12} className="ml-0.5" trigger="parent" />
              </div>
              <span>TeraPlay</span>
            </Link>
            <button
              onClick={() => navigate('/auth')}
              className="linear-btn-inverse px-4 h-9 rounded-full text-[13px] font-medium cursor-pointer"
            >
              Sign In
            </button>
          </header>
          <main className="flex-1 p-4 md:p-8 max-w-[1400px] w-full mx-auto">
            <Suspense fallback={<SuspenseFallback />}>
              <Routes>
                <Route path="/player/:id?" element={
                  <PlayerRouteWrapper
                    videos={[]}
                    discoverVideos={[]}
                    currentUser={null}
                    onShareVideo={setShareVideo}
                    settings={settings} trigger="parent" />
                } />
              </Routes>
            </Suspense>
          </main>
          <ShareModal
            isOpen={!!shareVideo}
            onClose={() => setShareVideo(null)}
            video={shareVideo}
          />
        </div>
      );
    }
    return (
      <Suspense fallback={<SuspenseFallback />}>
        <LandingPage onNavigateToAuth={(isSignUp) => navigate('/auth', { state: { isSignUp } })} />
      </Suspense>
    );
  }

  return (
    <div className="flex min-h-screen bg-bg relative text-fg overflow-x-hidden">
      <Sidebar 
        isCollapsed={sidebarCollapsed} 
        onToggleCollapse={handleToggleSidebar} 
        onOpenCommandPalette={() => setCommandPaletteOpen(true)}
        settings={settings}
        onUpdateSettings={handleUpdateSettings} trigger="parent" />

      <header className="fixed top-0 left-0 right-0 h-14 bg-glass border-b border-custom-border z-[90] flex items-center justify-between px-4 md:hidden select-none">
        <Link to="/" className="flex items-center gap-2.5 font-semibold text-[15px] tracking-tight text-fg cursor-pointer">
          <div className="w-7 h-7 bg-accent rounded-md grid place-items-center text-white">
            <Play size={12} className="ml-0.5" trigger="parent" />
          </div>
          <span>TeraPlay</span>
        </Link>
        <div className="flex items-center gap-1">
          <Link to="/history" className="p-2 text-muted hover:text-fg hover:bg-surface-elevated rounded-md transition-colors" aria-label="Watch history">
            <History size={18} trigger="parent" />
          </Link>
          <Link to="/profile" className="p-2 text-muted hover:text-fg hover:bg-surface-elevated rounded-md transition-colors" aria-label="Profile">
            <User size={18} trigger="parent" />
          </Link>
          <Link to="/settings" className="p-2 text-muted hover:text-fg hover:bg-surface-elevated rounded-md transition-colors" aria-label="Settings">
            <Settings size={18} trigger="parent" />
          </Link>
        </div>
      </header>

      <main className={`flex-1 min-w-0 ${sidebarCollapsed ? 'md:ml-16' : 'md:ml-60'} transition-[margin-left] duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] p-4 pt-20 md:p-8 lg:p-10 min-h-screen pb-24 md:pb-10 box-border flex flex-col`}>
        <div className="max-w-[1280px] w-full min-w-0 mx-auto flex-1 flex flex-col relative">
          <Suspense fallback={<RouteSuspenseFallback />}>
            <AnimatePresence mode="popLayout" initial={false}>
              <m.div
                key={location.pathname}
                initial={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 6, scale: 0.99 }}
                animate={reduceMotion ? { opacity: 1 } : { opacity: 1, y: 0, scale: 1, transition: { duration: DURATION.swap, ease: EASE_OUT } }}
                exit={reduceMotion ? { opacity: 0, transition: { duration: DURATION.fast } } : { opacity: 0, y: -4, scale: 0.99, transition: { duration: DURATION.fast, ease: EASE_OUT } }}
                transition={{ duration: DURATION.swap, ease: EASE_OUT }}
                className="w-full flex-1 flex flex-col min-w-0"
              >
                <Routes location={location}>
              <Route path="/" element={
                <HomeView
                  videos={videos}
                  userProfile={userProfile}
                  onVideoSelect={handleVideoSelect}
                  onFetch={handleFetch}
                  onPreviewImage={setPreviewImage}
                  onDeleteVideo={handleDeleteVideo}
                  onShareVideo={setShareVideo}
                  currentUser={currentUser}
                  settings={settings}
                  onUpdateSettings={handleUpdateSettings} trigger="parent" />
              } />
              <Route path="/player/:id?" element={
                <PlayerRouteWrapper
                  videos={videos}
                  discoverVideos={discoverVideos}
                  handleToggleFavorite={onToggleFavorite}
                  handleVideoSelect={handleVideoSelect}
                  handleUpdateVideo={handleUpdateVideo}
                  handleIncrementVideoViewsAndPlays={handleIncrementVideoViewsAndPlays}
                  currentUser={currentUser}
                  onDeleteVideo={handleDeleteVideo}
                  onShareVideo={setShareVideo}
                  settings={settings} trigger="parent" />
              } />
              <Route path="/discover" element={
                <DiscoverView
                  videos={videos}
                  discoverVideos={discoverVideos}
                  onVideoSelect={handleVideoSelect}
                  onPreviewImage={setPreviewImage}
                  onShareVideo={setShareVideo}
                  onImportVideo={handleImportVideo}
                  currentUser={currentUser}
                  dbCategories={dbCategories}
                  topCreators={topCreators} trigger="parent" />
              } />
              <Route path="/files" element={
                <FilesView onPreviewImage={setPreviewImage} trigger="parent" />
              } />
              <Route path="/library" element={
                <LibraryView
                  videos={videos}
                  onVideoSelect={handleVideoSelect}
                  onPreviewImage={setPreviewImage}
                  onDeleteVideo={handleDeleteVideo}
                  onShareVideo={setShareVideo} trigger="parent" />
              } />
              <Route path="/profile" element={
                <ProfileView videos={videos} history={history} currentUser={currentUser} userProfile={userProfile} onVideoSelect={handleVideoSelect} trigger="parent" />
              } />
              <Route path="/settings" element={
                <SettingsView settings={settings} onUpdateSettings={handleUpdateSettings} onResetData={onResetData} currentUser={currentUser} trigger="parent" />
              } />
              <Route path="/history" element={
                <HistoryView
                  history={history}
                  onClearHistory={handleClearAllHistory}
                  onRemoveItem={handleRemoveHistoryItem}
                  onPlayVideo={handlePlayFromHistory} trigger="parent" />
              } />
              <Route path="*" element={<NotFoundView trigger="parent" />} />
                </Routes>
              </m.div>
            </AnimatePresence>
          </Suspense>
        </div>
      </main>

      {isFetching && (
        <div className="fixed inset-0 bg-black/75 z-[9999] flex items-center justify-center p-4">
          <m.div
            initial={reduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.96 }}
            animate={reduceMotion ? { opacity: 1 } : { opacity: 1, scale: 1 }}
            transition={{ duration: DURATION.base, ease: EASE_OUT }}
            className="linear-panel p-6 max-w-sm w-full text-center flex flex-col items-center gap-4"
          >
            <div className="w-10 h-10 rounded-lg bg-surface-elevated border border-custom-border flex items-center justify-center">
              <Loader size={20} className="text-accent animate-spin" trigger="parent" />
            </div>
            <div>
              <h3 className="text-[16px] font-semibold text-fg mb-1">Resolving TeraBox URL</h3>
              <p className="text-[12px] font-mono text-accent">{fetchStep}</p>
            </div>
            <p className="text-[13px] text-muted leading-relaxed">
              Connecting to the cache resolver to construct your stream.
            </p>
          </m.div>
        </div>
      )}

      {fetchError && (
        <div className="fixed inset-0 bg-black/75 z-[9999] flex items-center justify-center p-4">
          <m.div
            initial={reduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.96 }}
            animate={reduceMotion ? { opacity: 1 } : { opacity: 1, scale: 1 }}
            transition={{ duration: DURATION.base, ease: EASE_OUT }}
            className="linear-panel p-6 max-w-md w-full relative flex flex-col items-center text-center gap-4"
          >
            <button
              onClick={() => setFetchError(null)}
              className="absolute top-4 right-4 text-muted hover:text-fg rounded-md p-1 hover:bg-surface-elevated transition-colors cursor-pointer"
              aria-label="Dismiss error"
            >
              <CircleX size={16} trigger="parent" />
            </button>
            <div className="w-10 h-10 rounded-lg bg-rose-500/10 border border-rose-500/20 grid place-items-center text-rose-400">
              <CircleAlert size={20} trigger="parent" />
            </div>
            <div>
              <h3 className="text-[16px] font-semibold text-fg mb-1.5">Resolution failed</h3>
              <p className="text-[13px] text-muted leading-relaxed break-words">{fetchError}</p>
            </div>
            <button
              onClick={() => setFetchError(null)}
              className="linear-btn-secondary w-full h-9 px-4 font-medium rounded-full text-[13px] cursor-pointer"
            >
              Dismiss
            </button>
          </m.div>
        </div>
      )}

      <ConfirmDialog
        isOpen={confirmDialog.isOpen}
        title={confirmDialog.title}
        message={confirmDialog.message}
        confirmLabel="Yes, proceed"
        danger={true}
        onConfirm={confirmDialog.onConfirm}
        onCancel={confirmDialog.onCancel || (() => setConfirmDialog(d => ({ ...d, isOpen: false })))}
      />

      <ShareModal
        isOpen={!!shareVideo}
        onClose={() => setShareVideo(null)}
        video={shareVideo}
      />

      <CommandPalette
        isOpen={commandPaletteOpen}
        onOpen={() => setCommandPaletteOpen(true)}
        onClose={() => setCommandPaletteOpen(false)}
        videos={videos}
        onVideoSelect={handleVideoSelect}
        onFetch={handleFetch}
      />

      {previewImage && (
        <div
          className="fixed inset-0 bg-black/90 backdrop-blur-md z-[9999] flex flex-col items-center justify-center animate-fade-in p-4 cursor-zoom-out select-none"
          onClick={() => setPreviewImage(null)}
        >
          <button
            type="button"
            onClick={() => setPreviewImage(null)}
            className="absolute top-6 right-6 text-white/70 hover:text-white hover:bg-white/10 rounded-full p-2.5 transition-all cursor-pointer"
            aria-label="Close preview"
          >
            <CircleX size={24} trigger="parent" />
          </button>
          <div
            className="max-w-4xl max-h-[85vh] flex flex-col items-center gap-4 animate-in fade-in zoom-in-95 duration-200 cursor-default"
            onClick={(e) => e.stopPropagation()}
          >
            <img
              src={previewImage.url}
              alt={previewImage.title}
              className="max-w-full max-h-[75vh] object-contain rounded-xl border border-custom-border"
            />
            <p className="text-white/90 text-sm font-semibold text-center px-4 line-clamp-2 select-text max-w-2xl">{previewImage.title}</p>
          </div>
        </div>
      )}
    </div>
  );
}

const router = createHashRouter([
  {
    path: '*',
    element: <AppShell />
  }
]);

export default function App() {
  return (
    <ErrorBoundary>
      <MotionConfig reducedMotion="user">
        <LazyMotion features={domMax}>
          <AuthProvider>
            <RouterProvider router={router} />
          </AuthProvider>
        </LazyMotion>
      </MotionConfig>
    </ErrorBoundary>
  );
}
