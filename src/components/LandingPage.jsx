import React, { useState, useEffect } from 'react';
import { Play, Pause, Database, CircleCheck, Sun, Moon, CloudLightning, Bookmark, Sliders, Volume } from 'kubai-icons-react/duotone';
import { ChevronDown, ArrowRight } from 'kubai-icons-react';
import { useSettings } from '../hooks/useSettings';
import { ACCENT_COLORS } from '../lib/accentColors';
import { SlotText } from 'slot-text/react';
import 'slot-text/style.css';

import { Button } from '@/components/ui/button';
import {
  Accordion,
  AccordionItem,
  AccordionTrigger,
  AccordionContent
} from '@/components/ui/accordion';
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem
} from '@/components/ui/dropdown-menu';

export default function LandingPage({ onNavigateToAuth }) {
  const { settings, handleUpdateSettings } = useSettings(null);

  const words = [
    'without buffering',
    'in high definition',
    'directly from cloud',
    'on any device'
  ];
  const [wordIndex, setWordIndex] = useState(0);

  useEffect(() => {
    const interval = setInterval(() => {
      setWordIndex((prev) => (prev + 1) % words.length);
    }, 3000);
    return () => clearInterval(interval);
  }, []);

  // Interactive Mock Player State
  const [isPlaying, setIsPlaying] = useState(false);
  const [playbackTime, setPlaybackTime] = useState(0);
  const [quality, setQuality] = useState('1080p');
  const [isBuffering, setIsBuffering] = useState(false);
  const [playbackSpeed, setPlaybackSpeed] = useState(1);
  const [toastMessage, setToastMessage] = useState('');

  useEffect(() => {
    let interval;
    if (isPlaying && !isBuffering) {
      interval = setInterval(() => {
        setPlaybackTime((prev) => {
          if (prev >= 1420) {
            setIsPlaying(false);
            return 0;
          }
          return prev + 1;
        });
      }, 1000 / playbackSpeed);
    }
    return () => clearInterval(interval);
  }, [isPlaying, isBuffering, playbackSpeed]);

  const togglePlay = () => {
    if (!isPlaying) {
      setIsPlaying(true);
      setToastMessage('Resolving HLS manifest · Pre-warming segments');
      setIsBuffering(true);
      setTimeout(() => {
        setIsBuffering(false);
        setToastMessage('Stream active · 0.8s latency');
        setTimeout(() => setToastMessage(''), 3000);
      }, 900);
    } else {
      setIsPlaying(false);
    }
  };

  const handleQualityChange = (q) => {
    setQuality(q);
    setIsBuffering(true);
    setToastMessage(`Switching to ${q}...`);
    setTimeout(() => {
      setIsBuffering(false);
      setToastMessage(`Quality updated · ${q} pre-warmed`);
      setTimeout(() => setToastMessage(''), 2500);
    }, 600);
  };

  const handleSpeedChange = (speed) => {
    setPlaybackSpeed(speed);
    setToastMessage(`Playback speed: ${speed}x`);
    setTimeout(() => setToastMessage(''), 2000);
  };

  const formatTime = (secs) => {
    const mins = Math.floor(secs / 60);
    const remainSecs = secs % 60;
    return `${mins.toString().padStart(2, '0')}:${remainSecs.toString().padStart(2, '0')}`;
  };

  const handleSelectAccent = (colorObj) => {
    document.documentElement.style.setProperty('--color-accent', colorObj.value);
    document.documentElement.style.setProperty('--color-accent-muted', colorObj.muted);
    document.documentElement.style.setProperty('--accent', colorObj.value);
    document.documentElement.style.setProperty('--accent-muted', colorObj.muted);
    localStorage.setItem('teraplay_accent', JSON.stringify(colorObj));
    handleUpdateSettings({ accentColor: colorObj.name });
  };

  const handleSelectTheme = (mode) => {
    handleUpdateSettings({ themeMode: mode });
  };

  const openAuth = (mode = 'signin') => {
    if (onNavigateToAuth) {
      onNavigateToAuth(mode === 'signup');
    }
  };

  const faqs = [
    {
      q: 'How does TeraPlay work?',
      a: 'TeraPlay is a cloud media client. When you paste a TeraBox, Terashare, or 1024terabox link, our backend bridge resolves the direct stream URLs, generates an optimized HLS manifest, and caches segments dynamically for instant playback.'
    },
    {
      q: 'What is HLS quality pre-warming?',
      a: 'Traditional cloud streaming stalls while probing available qualities. TeraPlay probes 1080p, 720p, 480p, and 360p streams in parallel and caches them in Redis so playback starts in under a second.'
    },
    {
      q: 'Is TeraPlay free to use?',
      a: 'Yes. During public beta, every registered account gets full access to all video resolutions, parallel pre-warming, and cloud watch-history sync at zero cost.'
    },
    {
      q: 'How is watch history and progress managed?',
      a: 'When signed in, resolved videos, favorites, and exact playback timestamps sync to your account via TeraPlay Cloud so you can resume on any device.'
    },
    {
      q: 'Is my library private?',
      a: 'Yes. Your watch history, imported videos, and settings are private to your account by default. Sharing to the public Discover feed is opt-in under Settings → Privacy.'
    }
  ];

  return (
    <div className="min-h-screen bg-bg text-fg font-body relative overflow-x-hidden select-none">
      {/* Top Navigation (56px Linear spec) */}
      <header className="fixed top-0 left-0 right-0 h-14 bg-glass border-b border-custom-border z-[100]">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-8 h-full flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 bg-accent rounded-md grid place-items-center text-white shrink-0">
              <svg viewBox="0 0 24 24" className="w-3.5 h-3.5 ml-0.5" fill="currentColor" aria-hidden="true">
                <path d="M8 5.14v13.72L19 12 8 5.14z" />
              </svg>
            </div>
            <span className="text-[15px] font-semibold tracking-tight text-fg">TeraPlay</span>
          </div>

          <nav className="hidden md:flex items-center gap-6 text-[13px] text-muted">
            <a href="#features" className="hover:text-fg transition-colors">Features</a>
            <a href="#how-it-works" className="hover:text-fg transition-colors">How it works</a>
            <a href="#pricing" className="hover:text-fg transition-colors">Beta Access</a>
            <a href="#faq" className="hover:text-fg transition-colors">FAQ</a>
          </nav>

          <div className="flex items-center gap-2 sm:gap-3">
            {/* Compact theme & accent switcher */}
            <div className="hidden sm:flex items-center gap-1.5 bg-surface border border-custom-border px-2 py-1 rounded-md">
              <div className="flex gap-1 pr-2 border-r border-custom-border">
                {ACCENT_COLORS.map((color) => (
                  <button
                    key={color.name}
                    type="button"
                    onClick={() => handleSelectAccent(color)}
                    className="w-3.5 h-3.5 rounded-full transition-transform hover:scale-115 cursor-pointer relative"
                    style={{ backgroundColor: color.hex }}
                    title={`Accent: ${color.name}`}
                  >
                    {settings.accentColor === color.name && (
                      <span className="absolute inset-0.5 rounded-full ring-1 ring-white/80" />
                    )}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => handleSelectTheme(settings.themeMode === 'light' ? 'dark' : 'light')}
                className="p-1 text-muted hover:text-fg rounded transition-colors cursor-pointer"
                title="Toggle Theme"
              >
                {settings.themeMode === 'light' ? <Moon size={14} trigger="parent" /> : <Sun size={14} trigger="parent" />}
              </button>
            </div>

            <Button
              variant="ghost"
              onClick={() => openAuth('signin')}
              className="text-[13px] font-medium text-muted hover:text-fg hover:bg-surface px-3 py-1.5 h-auto rounded-md transition-colors cursor-pointer"
            >
              Sign in
            </Button>
            <Button
              onClick={() => openAuth('signup')}
              className="px-3.5 py-1.5 h-auto bg-accent hover:bg-accent-hover text-white font-medium rounded-md text-[13px] transition-colors cursor-pointer"
            >
              Get started
            </Button>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="pt-28 pb-16 sm:pt-36 sm:pb-24">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-8">
          <div className="max-w-3xl">
            <div className="inline-flex items-center gap-2 rounded-full bg-surface-elevated border border-custom-border px-3 py-1 text-[12px] font-medium text-ink-muted mb-6">
              <span className="w-1.5 h-1.5 rounded-full bg-semantic-success" />
              <span>Public Beta · Free Pro Access</span>
            </div>

            <h1 className="text-4xl sm:text-5xl lg:text-[64px] font-semibold tracking-[-0.035em] text-fg leading-[1.06]">
              Stream TeraBox videos{' '}
              <span className="text-accent inline-block min-w-[220px] sm:min-w-[360px]">
                <SlotText
                  text={words[wordIndex]}
                  options={{ duration: 850, stagger: 70 }}
                />
              </span>
            </h1>

            <p className="mt-5 text-[15px] sm:text-[18px] text-muted leading-[1.55] max-w-2xl">
              TeraPlay turns TeraBox share links into instant, adaptive HLS streams with pre-warmed segments, quality controls, and cross-device watch history.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Button
                onClick={() => openAuth('signup')}
                className="px-4 py-2.5 h-auto bg-accent hover:bg-accent-hover text-white font-medium rounded-md text-[14px] transition-colors flex items-center gap-2 cursor-pointer"
              >
                <span>Start streaming</span>
                <ArrowRight size={15} trigger="parent" />
              </Button>
              <a
                href="#how-it-works"
                className="px-4 py-2.5 bg-surface hover:bg-surface-elevated border border-custom-border text-fg font-medium rounded-md text-[14px] transition-colors"
              >
                How it works
              </a>
            </div>
          </div>

          {/* Product UI Showcase Panel (Linear product-screenshot-card spec) */}
          <div className="mt-14 linear-screenshot-panel p-4 sm:p-6">
            <div className="flex items-center justify-between pb-4 mb-4 border-b border-custom-border text-[12px] text-muted">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-hairline-strong" />
                <span className="w-2.5 h-2.5 rounded-full bg-hairline-strong" />
                <span className="w-2.5 h-2.5 rounded-full bg-hairline-strong" />
                <span className="ml-2 font-mono text-[12px] text-ink-muted">teraplay://player/demo-hls</span>
              </div>
              <div className="flex items-center gap-3 font-mono text-[11px]">
                <span className="flex items-center gap-1.5 text-ink-muted">
                  <span className={`w-1.5 h-1.5 rounded-full ${isPlaying ? 'bg-semantic-success' : 'bg-ink-tertiary'}`} />
                  {isPlaying ? 'STREAMING' : 'IDLE'}
                </span>
                <span className="text-muted border-l border-custom-border pl-3">
                  CACHE: {isPlaying ? 'HIT' : 'READY'}
                </span>
              </div>
            </div>

            <div className="relative aspect-[16/9] max-h-[460px] w-full rounded-xl overflow-hidden border border-custom-border bg-bg flex flex-col justify-between p-4 sm:p-6">
              <div
                className="absolute inset-0 z-0 bg-cover bg-center transition-all duration-700"
                style={{
                  backgroundImage: `var(--mock-video-bg-url)`,
                  filter: isPlaying ? 'brightness(0.92)' : 'brightness(0.65)'
                }}
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-black/40 z-0" />

              {toastMessage && (
                <div className="relative z-20 self-start py-1.5 px-3 bg-surface/95 border border-custom-border text-fg rounded-md text-[12px] flex items-center gap-2 font-medium">
                  <CloudLightning size={13} className="text-accent" trigger="parent" />
                  <span>{toastMessage}</span>
                </div>
              )}

              <div className="relative z-10 flex flex-col items-center justify-center my-auto">
                <button
                  type="button"
                  onClick={togglePlay}
                  className="w-14 h-14 rounded-full bg-accent hover:bg-accent-hover text-white flex items-center justify-center transition-colors cursor-pointer"
                  aria-label={isPlaying ? 'Pause Demo' : 'Play Demo'}
                >
                  {isBuffering ? (
                    <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  ) : isPlaying ? (
                    <Pause size={22} trigger="parent" />
                  ) : (
                    <Play size={22} className="ml-0.5" trigger="parent" />
                  )}
                </button>
                {!isPlaying && (
                  <span className="text-[11px] font-medium text-white/85 mt-3 bg-black/60 px-2.5 py-1 rounded-md border border-white/10">
                    Interactive HLS Demo
                  </span>
                )}
              </div>

              {/* Player Controls Bar */}
              <div className="relative z-10 bg-surface/95 border border-custom-border p-3 rounded-lg flex flex-col gap-2">
                <div className="flex items-center justify-between text-[12px]">
                  <span className="text-fg font-medium truncate">Cinematic_Demo_1080p.mp4</span>
                  <span className="font-mono text-[11px] text-muted">{formatTime(playbackTime)} / 23:40</span>
                </div>

                <div className="w-full h-1 bg-surface-3 rounded-full overflow-hidden relative">
                  <div
                    className="h-full bg-accent transition-all duration-300"
                    style={{ width: `${(playbackTime / 1420) * 100}%` }}
                  />
                  <div className="absolute top-0 bottom-0 left-0 bg-white/15" style={{ width: '65%' }} />
                </div>

                <div className="flex items-center justify-between text-[12px] text-muted pt-0.5">
                  <div className="flex items-center gap-3">
                    <button onClick={togglePlay} className="hover:text-fg transition-colors cursor-pointer">
                      {isPlaying ? <Pause size={14} trigger="parent" /> : <Play size={14} trigger="parent" />}
                    </button>
                    <Volume size={14} className="opacity-70" trigger="parent" />
                  </div>

                  <div className="flex items-center gap-2">
                    <DropdownMenu>
                      <DropdownMenuTrigger render={
                        <button className="px-2 py-0.5 bg-surface-elevated hover:bg-surface-3 border border-custom-border rounded text-fg flex items-center gap-1 text-[11px] font-medium cursor-pointer outline-none">
                          <span>{playbackSpeed}x</span>
                          <ChevronDown size={10} trigger="parent" />
                        </button>
                      } />
                      <DropdownMenuContent align="end" side="top" className="w-20 bg-surface border border-custom-border rounded-lg p-1 flex flex-col z-[110]">
                        {[0.5, 1, 1.25, 1.5, 2].map((speed) => (
                          <DropdownMenuItem
                            key={speed}
                            onClick={() => handleSpeedChange(speed)}
                            className={`px-2 py-1 text-left hover:bg-surface-elevated w-full transition-colors flex items-center justify-between text-[11px] cursor-pointer rounded outline-none ${playbackSpeed === speed ? 'text-accent font-semibold' : 'text-fg'}`}
                          >
                            <span>{speed}x</span>
                            {playbackSpeed === speed && <CircleCheck size={10} trigger="parent" />}
                          </DropdownMenuItem>
                        ))}
                      </DropdownMenuContent>
                    </DropdownMenu>

                    <DropdownMenu>
                      <DropdownMenuTrigger render={
                        <button className="px-2 py-0.5 bg-surface-elevated hover:bg-surface-3 border border-custom-border rounded text-fg flex items-center gap-1 text-[11px] font-medium cursor-pointer outline-none">
                          <span>{quality}</span>
                          <ChevronDown size={10} trigger="parent" />
                        </button>
                      } />
                      <DropdownMenuContent align="end" side="top" className="w-24 bg-surface border border-custom-border rounded-lg p-1 flex flex-col z-[110]">
                        {['1080p', '720p', '480p', 'Auto'].map((q) => (
                          <DropdownMenuItem
                            key={q}
                            onClick={() => handleQualityChange(q)}
                            className={`px-2 py-1 text-left hover:bg-surface-elevated w-full transition-colors flex items-center justify-between text-[11px] cursor-pointer rounded outline-none ${quality === q ? 'text-accent font-semibold' : 'text-fg'}`}
                          >
                            <span>{q}</span>
                            {quality === q && <CircleCheck size={10} trigger="parent" />}
                          </DropdownMenuItem>
                        ))}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Metrics Strip */}
      <section className="border-y border-custom-border bg-surface/50 py-10">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-8">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-8">
            <div>
              <div className="text-2xl sm:text-3xl font-semibold tracking-tight text-fg font-mono">0.8s</div>
              <div className="mt-1 text-[13px] text-muted">Average manifest load time</div>
            </div>
            <div>
              <div className="text-2xl sm:text-3xl font-semibold tracking-tight text-fg">Zero-stall</div>
              <div className="mt-1 text-[13px] text-muted">Adaptive HLS quality switching</div>
            </div>
            <div>
              <div className="text-2xl sm:text-3xl font-semibold tracking-tight text-fg font-mono">99.9%</div>
              <div className="mt-1 text-[13px] text-muted">Bridge resolution uptime</div>
            </div>
            <div>
              <div className="text-2xl sm:text-3xl font-semibold tracking-tight text-fg">Private</div>
              <div className="mt-1 text-[13px] text-muted">Opt-in public sharing only</div>
            </div>
          </div>
        </div>
      </section>

      {/* Features Grid */}
      <section id="features" className="py-24">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-8">
          <div className="max-w-2xl mb-12">
            <div className="text-[13px] font-medium tracking-[0.4px] uppercase text-accent mb-3">Architecture</div>
            <h2 className="text-3xl sm:text-[40px] font-semibold tracking-[-0.025em] text-fg leading-[1.15]">
              Built for instant cloud playback
            </h2>
            <p className="mt-3 text-muted text-[15px] sm:text-[16px] leading-relaxed">
              Parallel stream resolution, Redis segment caching, and a focused player interface designed to stay out of the way.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="md:col-span-2 linear-panel p-6 flex flex-col justify-between min-h-[220px] hover:bg-surface-elevated hover:border-hairline-strong transition-colors">
              <div className="w-9 h-9 rounded-md bg-surface-elevated border border-custom-border grid place-items-center text-accent">
                <CloudLightning size={18} trigger="parent" />
              </div>
              <div className="mt-8">
                <h3 className="text-[18px] font-medium tracking-[-0.015em] text-fg mb-1.5">HLS quality pre-warming</h3>
                <p className="text-muted text-[14px] leading-relaxed max-w-xl">
                  Our backend probes 1080p, 720p, 480p, and 360p streams in parallel and caches manifests in Redis so quality switches happen without stalling.
                </p>
              </div>
            </div>

            <div className="linear-panel p-6 flex flex-col justify-between min-h-[220px] hover:bg-surface-elevated hover:border-hairline-strong transition-colors">
              <div className="w-9 h-9 rounded-md bg-surface-elevated border border-custom-border grid place-items-center text-accent">
                <Bookmark size={18} trigger="parent" />
              </div>
              <div className="mt-8">
                <h3 className="text-[18px] font-medium tracking-[-0.015em] text-fg mb-1.5">Synced library</h3>
                <p className="text-muted text-[14px] leading-relaxed">
                  Bookmark resolved videos, organize favorites, and resume playback to the exact second across devices.
                </p>
              </div>
            </div>

            <div className="linear-panel p-6 flex flex-col justify-between min-h-[220px] hover:bg-surface-elevated hover:border-hairline-strong transition-colors">
              <div className="w-9 h-9 rounded-md bg-surface-elevated border border-custom-border grid place-items-center text-accent">
                <Sliders size={18} trigger="parent" />
              </div>
              <div className="mt-8">
                <h3 className="text-[18px] font-medium tracking-[-0.015em] text-fg mb-1.5">Keyboard-first HUD</h3>
                <p className="text-muted text-[14px] leading-relaxed">
                  Control playback, seek, volume, fullscreen, and mute with single-key shortcuts plus theme and accent customization.
                </p>
              </div>
            </div>

            <div className="md:col-span-2 linear-panel p-6 flex flex-col justify-between min-h-[220px] hover:bg-surface-elevated hover:border-hairline-strong transition-colors">
              <div className="flex items-start justify-between gap-4">
                <div className="w-9 h-9 rounded-md bg-surface-elevated border border-custom-border grid place-items-center text-accent">
                  <Database size={18} trigger="parent" />
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {['terabox', 'terashare', '1024terabox'].map((domain) => (
                    <span
                      key={domain}
                      className="px-2 py-0.5 rounded-full bg-surface-elevated border border-custom-border text-[11px] font-mono text-ink-muted"
                    >
                      {domain}
                    </span>
                  ))}
                </div>
              </div>
              <div className="mt-8">
                <h3 className="text-[18px] font-medium tracking-[-0.015em] text-fg mb-1.5">Universal link compatibility</h3>
                <p className="text-muted text-[14px] leading-relaxed max-w-xl">
                  Paste any supported share URL to extract metadata, thumbnails, multi-file folder trees, and automatic stale-URL re-resolution.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* How It Works */}
      <section id="how-it-works" className="py-24 border-y border-custom-border bg-surface/30">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-8">
          <div className="max-w-xl mb-12">
            <div className="text-[13px] font-medium tracking-[0.4px] uppercase text-accent mb-3">Workflow</div>
            <h2 className="text-3xl sm:text-[40px] font-semibold tracking-[-0.025em] text-fg leading-[1.15]">
              Three steps to playback
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {[
              { step: '01', title: 'Copy share URL', desc: 'Grab any video or folder link from TeraBox, Terashare, or 1024terabox.' },
              { step: '02', title: 'Paste & resolve', desc: 'TeraPlay resolves signed stream URLs and pre-warms HLS segments in Redis.' },
              { step: '03', title: 'Stream in HD', desc: 'Play immediately with adaptive quality, speed controls, and cloud progress sync.' }
            ].map((item) => (
              <div key={item.step} className="linear-panel p-6">
                <div className="font-mono text-[12px] text-accent mb-4">{item.step}</div>
                <h3 className="text-[17px] font-medium text-fg mb-2">{item.title}</h3>
                <p className="text-[14px] text-muted leading-relaxed">{item.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Pricing / Public Beta Access */}
      <section id="pricing" className="py-24">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-8">
          <div className="text-center max-w-xl mx-auto mb-12">
            <div className="text-[13px] font-medium tracking-[0.4px] uppercase text-accent mb-3">Access</div>
            <h2 className="text-3xl sm:text-[40px] font-semibold tracking-[-0.025em] text-fg leading-[1.15]">
              Free during public beta
            </h2>
            <p className="mt-3 text-muted text-[15px]">
              Every account includes full HD streaming, folder browsing, and cloud sync.
            </p>
          </div>

          <div className="max-w-md mx-auto">
            <div className="bg-surface-elevated border border-hairline-strong rounded-xl p-6">
              <div className="flex items-center justify-between">
                <h3 className="text-[20px] font-semibold tracking-[-0.02em] text-fg">Premium Pro</h3>
                <span className="px-2.5 py-0.5 rounded-full bg-accent-muted text-accent text-[11px] font-medium">
                  Public Beta
                </span>
              </div>
              <p className="text-muted text-[13px] mt-1">Full access to HLS streaming and cloud sync.</p>

              <div className="mt-6 flex items-baseline gap-1.5">
                <span className="text-4xl font-semibold tracking-tight text-fg">$0</span>
                <span className="text-muted text-[13px]">/ month</span>
              </div>

              <ul className="mt-6 space-y-3 border-t border-custom-border pt-6 text-[13px]">
                {[
                  'Unlimited TeraBox link resolutions',
                  'Adaptive quality switcher (1080p / 720p / 480p / 360p)',
                  'Parallel stream probing & Redis pre-warming',
                  'Synced watch history, favorites & share links',
                  'Custom themes, accents & keyboard shortcuts'
                ].map((feature, idx) => (
                  <li key={idx} className="flex items-center gap-2.5 text-ink-muted">
                    <CircleCheck size={15} className="text-semantic-success shrink-0" trigger="parent" />
                    <span>{feature}</span>
                  </li>
                ))}
              </ul>

              <button
                onClick={() => openAuth('signup')}
                className="mt-6 w-full py-2.5 px-4 bg-accent hover:bg-accent-hover text-white font-medium rounded-md text-[14px] transition-colors cursor-pointer"
              >
                Create free account
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* FAQs Section */}
      <section id="faq" className="py-24 border-t border-custom-border">
        <div className="max-w-3xl mx-auto px-4 sm:px-8">
          <div className="mb-10">
            <div className="text-[13px] font-medium tracking-[0.4px] uppercase text-accent mb-3">FAQ</div>
            <h2 className="text-3xl font-semibold tracking-[-0.02em] text-fg">
              Frequently asked questions
            </h2>
          </div>

          <Accordion type="single" collapsible className="space-y-2.5">
            {faqs.map((faq, idx) => (
              <AccordionItem
                key={idx}
                value={`faq-${idx}`}
                className="linear-panel px-5 py-0.5"
              >
                <AccordionTrigger className="w-full py-4 flex items-center justify-between text-left font-medium text-[15px] text-fg hover:no-underline cursor-pointer">
                  {faq.q}
                </AccordionTrigger>
                <AccordionContent className="text-[14px] text-muted leading-relaxed border-t border-custom-border pt-3 pb-4">
                  {faq.a}
                </AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        </div>
      </section>

      {/* Final CTA Banner */}
      <section className="py-24">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-8">
          <div className="linear-panel p-8 sm:p-12 flex flex-col md:flex-row md:items-center md:justify-between gap-6">
            <div className="max-w-xl">
              <h2 className="text-2xl sm:text-[28px] font-semibold tracking-[-0.02em] text-fg">
                Ready to stream without stalling?
              </h2>
              <p className="mt-2 text-muted text-[14px] sm:text-[15px]">
                Sign up in seconds and start playing TeraBox links directly in your browser.
              </p>
            </div>
            <div className="flex items-center gap-3 shrink-0">
              <button
                onClick={() => openAuth('signup')}
                className="px-4 py-2.5 bg-accent hover:bg-accent-hover text-white font-medium rounded-md text-[14px] transition-colors flex items-center gap-2 cursor-pointer"
              >
                <span>Get started</span>
                <ArrowRight size={15} trigger="parent" />
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-custom-border py-14 text-[12px] text-muted">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <div className="w-6 h-6 bg-surface-elevated border border-custom-border rounded grid place-items-center text-accent">
              <svg viewBox="0 0 24 24" className="w-3 h-3 ml-0.5" fill="currentColor" aria-hidden="true">
                <path d="M8 5.14v13.72L19 12 8 5.14z" />
              </svg>
            </div>
            <span className="font-medium text-fg">TeraPlay</span>
          </div>

          <div className="flex flex-col gap-1 sm:text-right max-w-xl">
            <p className="text-muted">© {new Date().getFullYear()} TeraPlay. All rights reserved.</p>
            <p className="text-ink-tertiary leading-normal">
              Disclaimer: TeraPlay is an independent client utilizing public streaming endpoints and is not affiliated with TeraBox.
            </p>
          </div>
        </div>
      </footer>
    </div>
  );
}
