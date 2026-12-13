import React, { useState, useEffect } from 'react';
import { m } from 'motion/react';
import { EASE_OUT, DURATION } from '../lib/motion';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { User, Mail, Shield, CircleCheck, Play, Clock, Heart, Activity, Camera, CircleX } from 'kubai-icons-react/duotone';
import { api } from '../lib/api';
import { getInkfolkAvatarUrl, resolveUserAvatar, handleAvatarError } from '../utils/getAvatarUrl';

const getPresetAvatars = (baseSeed) => [
  { name: 'Ink Classic', url: getInkfolkAvatarUrl(baseSeed, 'ink') },
  { name: 'Ink Nova', url: getInkfolkAvatarUrl(`${baseSeed}-nova`, 'ink') },
  { name: 'Ink Echo', url: getInkfolkAvatarUrl(`${baseSeed}-echo`, 'ink') },
  { name: 'Ink Orbit', url: getInkfolkAvatarUrl(`${baseSeed}-orbit`, 'ink') },
  { name: 'Ink Pulse', url: getInkfolkAvatarUrl(`${baseSeed}-pulse`, 'ink') },
  { name: 'Ink Flux', url: getInkfolkAvatarUrl(`${baseSeed}-flux`, 'ink') },
];

export default function ProfileView({ videos = [], history = [], currentUser, userProfile, onVideoSelect }) {
  const navigate = useNavigate();
  
  const defaultSeed = currentUser?.uid || userProfile?.username || currentUser?.email || 'teraplay';
  const presetAvatars = getPresetAvatars(defaultSeed);

  const [profile, setProfile] = useState(() => ({
    username: userProfile?.username || currentUser?.displayName || 'User',
    email: userProfile?.email || currentUser?.email || '',
    tier: userProfile?.tier || 'Premium Pro',
    avatar: resolveUserAvatar(userProfile?.avatar || currentUser?.photoURL, defaultSeed, 'ink')
  }));

  const [username, setUsername] = useState(profile.username);
  const [avatar, setAvatar] = useState(profile.avatar);
  const [saveFeedback, setSaveFeedback] = useState(false);
  const [errorFeedback, setErrorFeedback] = useState(null);
  const [showAvatarModal, setShowAvatarModal] = useState(false);

  // Synchronize local edit states with global userProfile prop when it changes
  useEffect(() => {
    if (userProfile) {
      const resolved = resolveUserAvatar(userProfile.avatar, currentUser?.uid || userProfile.username || userProfile.email, 'ink');
      setProfile({ ...userProfile, avatar: resolved });
      setUsername(userProfile.username || '');
      setAvatar(resolved);
    }
  }, [userProfile, currentUser]);

  useEffect(() => {
    if (showAvatarModal) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => {
      document.body.style.overflow = '';
    };
  }, [showAvatarModal]);

  const handleSave = async (e) => {
    e.preventDefault();
    setErrorFeedback(null);
    setSaveFeedback(false);

    try {
      if (!username.trim()) {
        throw new Error('Please enter a username');
      }

      if (currentUser) {
        const updatedProfile = {
          ...profile,
          username: username.trim(),
          avatar: avatar.trim(),
          email: currentUser.email
        };

        await api.putProfile(updatedProfile);
        setProfile(updatedProfile);

        setSaveFeedback(true);
        setTimeout(() => setSaveFeedback(false), 2000);
      }
    } catch (err) {
      console.error('Save profile error:', err);
      setErrorFeedback(err.message || 'Failed to save profile changes.');
    }
  };

  const handlePlayRecentVideo = (videoId) => {
    const matched = videos.find(v => String(v.id) === String(videoId));
    if (matched) {
      if (onVideoSelect) {
        onVideoSelect(matched);
      }
      navigate(`/player/${videoId}`);
    }
  };

  // Helper to parse duration string to seconds
  const parseDurationToSeconds = (durStr) => {
    if (!durStr) return 0;
    const parts = durStr.split(':').map(Number);
    if (parts.some(isNaN)) return 0;
    if (parts.length === 2) {
      return parts[0] * 60 + parts[1]; // mm:ss
    } else if (parts.length === 3) {
      return parts[0] * 3600 + parts[1] * 60 + parts[2]; // hh:mm:ss
    }
    return 0;
  };

  // Dynamically calculate accumulated watched time in seconds
  const totalPlaybackSeconds = history.reduce((sum, item) => {
    const secs = parseDurationToSeconds(item.duration);
    const progressFactor = (item.progress || 0) / 100;
    return sum + Math.round(secs * progressFactor);
  }, 0);

  const formatPlaybackTime = (totalSecs) => {
    if (totalSecs <= 0) return '0m';
    const hrs = Math.floor(totalSecs / 3600);
    const mins = Math.floor((totalSecs % 3600) / 60);
    if (hrs > 0) {
      return `${hrs}h ${mins}m`;
    }
    return `${mins}m`;
  };

  const formattedPlayback = formatPlaybackTime(totalPlaybackSeconds);

  // Dynamically compute a renewal date (1 month from today)
  const getNextRenewalDate = () => {
    const nextDate = new Date();
    nextDate.setMonth(nextDate.getMonth() + 1);
    return nextDate.toLocaleDateString('en-US', {
      month: 'long',
      day: 'numeric',
      year: 'numeric'
    });
  };

  const favoriteVideosCount = videos.filter(v => v.favorite).length;

  return (
    <div className="max-w-5xl w-full">
      <header className="mb-8 select-none">
        <h1 className="text-2xl sm:text-[28px] font-semibold tracking-[-0.02em] text-fg">My Profile</h1>
        <p className="text-muted text-[13px] mt-1">Manage your account credentials and monitor streaming metrics.</p>
      </header>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-5 mb-6">
        {/* Left Column: User & Subscription Details */}
        <div className="md:col-span-1 self-start">
          <div className="linear-panel p-6 flex flex-col items-center relative overflow-hidden h-full">
            {/* Tier Badge */}
            <div className="absolute top-4 right-4 text-accent bg-accent-muted border border-accent/25 px-2 py-0.5 rounded-md text-[10px] font-medium tracking-wide uppercase flex items-center gap-1 select-none">
              <Shield size={10} trigger="parent" />
              <span>{profile.tier}</span>
            </div>

            {/* Click-to-select Avatar */}
            <div 
              onClick={() => setShowAvatarModal(true)}
              className="relative w-20 h-20 rounded-full border border-hairline-strong p-0.5 mt-6 mb-4 shrink-0 cursor-pointer overflow-hidden select-none group/avatar"
              title="Click to change profile picture"
            >
              <img
                src={avatar || profile.avatar}
                alt="User Avatar"
                onError={(e) => handleAvatarError(e, profile.username)}
                className="w-full h-full object-cover rounded-full"
              />
              <div className="absolute inset-0 bg-black/50 rounded-full flex flex-col items-center justify-center opacity-0 group-hover/avatar:opacity-100 transition-opacity duration-150 text-[10px] font-medium text-white pointer-events-none">
                <Camera size={14} className="mb-0.5" trigger="parent" />
                <span>Change</span>
              </div>
            </div>

            <h2 className="text-[18px] font-semibold text-fg leading-tight mb-1 text-center">{profile.username}</h2>
            <p className="text-[12px] text-muted mb-6 text-center select-all">{profile.email}</p>

            {/* Subscription Details List */}
            <div className="w-full pt-5 border-t border-custom-border text-left mt-auto">
              <h3 className="text-[11px] font-medium text-ink-tertiary uppercase tracking-[0.4px] mb-3.5 select-none">Subscription</h3>
              <div className="flex flex-col gap-2.5 text-[12px]">
                <div className="flex justify-between border-b border-custom-border pb-2">
                  <span className="text-muted">Tier</span>
                  <span className="font-medium text-accent">{profile.tier}</span>
                </div>
                <div className="flex justify-between border-b border-custom-border pb-2">
                  <span className="text-muted">Price</span>
                  <span className="font-mono text-fg">$0.00 (Beta)</span>
                </div>
                <div className="flex justify-between pb-1">
                  <span className="text-muted">Renewal</span>
                  <span className="text-fg font-medium">{getNextRenewalDate()}</span>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Right Column: Stats, Profile Form & Activity */}
        <div className="md:col-span-2 flex flex-col gap-5">
          {/* Stats Grid */}
          <div className="grid grid-cols-3 gap-3 sm:gap-4">
            <div className="linear-panel p-4 flex flex-col items-center text-center gap-1.5 hover:bg-surface-elevated hover:border-hairline-strong transition-colors">
              <Play className="text-accent shrink-0 w-4 h-4" trigger="parent" />
              <div>
                <div className="text-xl sm:text-2xl font-mono font-semibold text-fg leading-tight">{history.length}</div>
                <div className="text-[10px] text-muted font-medium mt-0.5 uppercase tracking-[0.4px]">Total Streamed</div>
              </div>
            </div>

            <div className="linear-panel p-4 flex flex-col items-center text-center gap-1.5 hover:bg-surface-elevated hover:border-hairline-strong transition-colors">
              <Clock className="text-accent shrink-0 w-4 h-4" trigger="parent" />
              <div>
                <div className="text-xl sm:text-2xl font-mono font-semibold text-fg leading-tight">{formattedPlayback}</div>
                <div className="text-[10px] text-muted font-medium mt-0.5 uppercase tracking-[0.4px]">Playback Time</div>
              </div>
            </div>

            <div className="linear-panel p-4 flex flex-col items-center text-center gap-1.5 hover:bg-surface-elevated hover:border-hairline-strong transition-colors">
              <Heart className="text-accent shrink-0 w-4 h-4" trigger="parent" />
              <div>
                <div className="text-xl sm:text-2xl font-mono font-semibold text-fg leading-tight">{favoriteVideosCount}</div>
                <div className="text-[10px] text-muted font-medium mt-0.5 uppercase tracking-[0.4px]">Favorites</div>
              </div>
            </div>
          </div>

          {/* Update Details Form */}
          <div className="linear-panel p-6">
            <h3 className="font-semibold text-[16px] text-fg mb-4 select-none">Personal Information</h3>
            <form onSubmit={handleSave} className="flex flex-col gap-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="nickname" className="text-[12px] font-medium text-ink-muted select-none">Nickname</label>
                  <div className="bg-[#070809] light:bg-bg border border-custom-border shadow-[inset_0_1px_2px_rgba(0,0,0,0.45)] px-3.5 h-9 rounded-lg text-fg text-[13px] flex items-center gap-2.5 focus-within:border-hairline-strong focus-within:ring-2 focus-within:ring-accent-focus/35 transition-[border-color,box-shadow] duration-150">
                    <User size={15} className="text-muted shrink-0" trigger="parent" />
                    <input 
                      type="text" 
                      id="nickname"
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      className="w-full bg-transparent border-none outline-none text-fg"
                      required
                    />
                  </div>
                </div>
                
                <div className="flex flex-col gap-1.5 opacity-60">
                  <label htmlFor="email" className="text-[12px] font-medium text-ink-muted select-none">Email Address</label>
                  <div className="bg-[#070809] light:bg-bg border border-custom-border shadow-[inset_0_1px_2px_rgba(0,0,0,0.45)] px-3.5 h-9 rounded-lg text-muted text-[13px] flex items-center gap-2.5 select-none">
                    <Mail size={15} className="shrink-0" trigger="parent" />
                    <input 
                      type="email" 
                      id="email"
                      value={currentUser?.email || ''}
                      className="w-full bg-transparent border-none outline-none text-muted cursor-not-allowed"
                      disabled
                    />
                  </div>
                </div>
              </div>

              {/* Custom Avatar URL Field */}
              <div className="flex flex-col gap-1.5">
                <label htmlFor="avatarUrl" className="text-[12px] font-medium text-ink-muted select-none">Custom Avatar URL (Optional)</label>
                <div className="bg-bg border border-custom-border px-3 py-2 rounded-md text-fg text-[13px] flex items-center gap-2.5 focus-within:border-hairline-strong focus-within:ring-2 focus-within:ring-accent-focus/40 transition-all">
                  <User size={15} className="text-muted shrink-0" trigger="parent" />
                  <input 
                    type="text" 
                    id="avatarUrl"
                    placeholder="https://example.com/your-image.jpg"
                    value={avatar}
                    onChange={(e) => setAvatar(e.target.value)}
                    className="w-full bg-transparent border-none outline-none text-fg placeholder:text-ink-tertiary"
                  />
                </div>
              </div>

              <div className="flex items-center gap-3 mt-1">
                <button 
                  type="submit" 
                  className="linear-btn-primary h-8 flex items-center justify-center gap-1.5 px-4 rounded-full font-medium cursor-pointer text-[12px]"
                >
                  {saveFeedback ? <CircleCheck size={15} trigger="parent" /> : null}
                  <span>{saveFeedback ? 'Saved' : 'Save changes'}</span>
                </button>
                {saveFeedback && (
                  <span className="text-[12px] text-semantic-success font-medium">Successfully saved.</span>
                )}
                {errorFeedback && (
                  <span className="text-[12px] text-rose-400 font-medium">{errorFeedback}</span>
                )}
              </div>
            </form>
          </div>

          {/* Recent Watch Activity Feed */}
          <div className="linear-panel p-6 flex flex-col flex-1">
            <h3 className="font-semibold text-[16px] text-fg mb-4 select-none">Recent Watch Activity</h3>
            {history.length === 0 ? (
              <div className="flex-1 flex flex-col items-center justify-center p-8 border border-dashed border-custom-border rounded-lg text-center gap-2 select-none">
                <p className="text-[13px] text-muted">No recently played videos found.</p>
              </div>
            ) : (
              <div className="flex flex-col gap-2.5">
                {history.slice(0, 3).map(item => {
                  return (
                    <div 
                      key={item.id} 
                      className="bg-bg border border-custom-border p-3 rounded-lg flex items-center gap-3.5 group cursor-pointer hover:bg-surface-elevated hover:border-hairline-strong transition-colors"
                      onClick={() => handlePlayRecentVideo(item.videoId)}
                    >
                      {/* Mini Thumbnail */}
                      <div className="w-20 aspect-video bg-surface-elevated rounded-md overflow-hidden shrink-0 relative select-none">
                        <img 
                          src={item.thumbnail} 
                          alt="" 
                          onError={(e) => {
                            const fallback = 'https://i.ibb.co/wbdZsJ5/x.jpg';
                            if (e.target.src !== fallback) {
                              e.target.src = fallback;
                            }
                          }}
                          className="w-full h-full object-cover" 
                        />
                        <div className="absolute inset-0 bg-black/45 opacity-0 group-hover:opacity-100 transition-opacity duration-150 flex items-center justify-center">
                          <Play size={16} className="text-white" trigger="parent" />
                        </div>
                        <div className="absolute bottom-0 left-0 w-full h-0.5 bg-white/15">
                          <div className="h-full bg-accent" style={{ width: `${item.progress}%` }}></div>
                        </div>
                      </div>

                      {/* Text Details */}
                      <div className="flex-1 min-w-0">
                        <h4 className="font-medium text-[13px] text-fg leading-snug line-clamp-1">
                          {item.title}
                        </h4>
                        <div className="flex items-center gap-2 text-[11px] text-muted mt-1">
                          <span className="font-mono text-accent">{item.progress}% watched</span>
                          <span>•</span>
                          <span>{item.size}</span>
                          <span>•</span>
                          <span>{new Date(item.watchedAt).toLocaleDateString([], { month: 'short', day: 'numeric' })}</span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Preset Avatar Selection Modal */}
      {showAvatarModal && createPortal(
        <div className="fixed inset-0 bg-black/75 z-[9999] flex items-center justify-center p-4" onClick={() => setShowAvatarModal(false)}>
          <m.div
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: DURATION.base, ease: EASE_OUT }}
            className="linear-panel p-6 max-w-sm w-full relative flex flex-col gap-4"
            onClick={(e) => e.stopPropagation()}
          >
            <button 
              type="button"
              onClick={() => setShowAvatarModal(false)} 
              className="absolute top-4 right-4 text-muted hover:text-fg rounded-md p-1 hover:bg-surface-elevated transition-colors cursor-pointer"
              aria-label="Close modal"
            >
              <CircleX size={16} trigger="parent" />
            </button>
            
            <div>
              <h3 className="font-semibold text-[16px] text-fg">Select Profile Avatar</h3>
              <p className="text-[12px] text-muted mt-1">Choose from preset avatars.</p>
            </div>

            <div className="grid grid-cols-3 gap-2.5 my-1">
              {presetAvatars.map(item => {
                const isSelected = avatar === item.url;
                return (
                  <button
                    key={item.name}
                    type="button"
                    onClick={() => {
                      setAvatar(item.url);
                      setShowAvatarModal(false);
                    }}
                    className={`relative aspect-square rounded-lg overflow-hidden border bg-surface-elevated cursor-pointer transition-colors ${isSelected ? 'border-accent ring-2 ring-accent/40' : 'border-custom-border opacity-80 hover:opacity-100'}`}
                    title={item.name}
                  >
                    <img
                      src={item.url}
                      alt={item.name}
                      onError={(e) => handleAvatarError(e, profile.username)}
                      className="w-full h-full object-cover"
                    />
                    {isSelected && (
                      <div className="absolute inset-0 bg-accent/20 flex items-center justify-center">
                        <CircleCheck size={18} className="text-white" trigger="parent" />
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
            
            <button 
              type="button"
              onClick={() => setShowAvatarModal(false)}
              className="linear-btn-secondary w-full h-8 font-medium rounded-full text-[12px] cursor-pointer"
            >
              Cancel
            </button>
          </m.div>
        </div>,
        document.body
      )}
    </div>
  );
}
