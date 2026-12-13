import React, { useState, useEffect } from 'react';
import { CircleCheck, RotateCw, Sun, Moon, Monitor } from 'kubai-icons-react/duotone';
import { ChevronDown } from 'kubai-icons-react';
import { ACCENT_COLORS } from '../lib/accentColors';
import ConfirmDialog from './ConfirmDialog';

function LinearSwitch({ checked, onChange, ariaLabel }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      onClick={onChange}
      className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border transition-colors duration-150 ${
        checked
          ? 'bg-accent border-accent'
          : 'bg-surface-3 border-custom-border'
      }`}
    >
      <span
        className={`pointer-events-none block h-3.5 w-3.5 rounded-full bg-white transition-transform duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] ${
          checked ? 'translate-x-[18px]' : 'translate-x-[2px]'
        }`}
      />
    </button>
  );
}

export default function SettingsView({
  settings = { autoplay: true, rememberProgress: true, resolution: 'auto', accentColor: 'indigo', autoFetch: true, themeMode: 'dark', shareToDiscover: false },
  onUpdateSettings,
  onResetData,
  currentUser
}) {
  const [selectedColor, setSelectedColor] = useState(settings.accentColor);
  const [autoplay, setAutoplay] = useState(settings.autoplay);
  const [rememberProgress, setRememberProgress] = useState(settings.rememberProgress);
  const [resolution, setResolution] = useState(settings.resolution);
  const [themeMode, setThemeMode] = useState(settings.themeMode || 'dark');
  const [shareToDiscover, setShareToDiscover] = useState(settings.shareToDiscover === true);

  const [resetFeedback, setResetFeedback] = useState(false);
  const [saveFeedback, setSaveFeedback] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);

  useEffect(() => {
    setSelectedColor(settings.accentColor);
    setAutoplay(settings.autoplay);
    setRememberProgress(settings.rememberProgress);
    setResolution(settings.resolution);
    setThemeMode(settings.themeMode || 'dark');
    setShareToDiscover(settings.shareToDiscover === true);
  }, [settings]);

  const applyColor = (color) => {
    document.documentElement.style.setProperty('--color-accent', color.value);
    document.documentElement.style.setProperty('--color-accent-muted', color.muted);
    document.documentElement.style.setProperty('--accent', color.value);
    document.documentElement.style.setProperty('--accent-muted', color.muted);
    localStorage.setItem('teraplay_accent', JSON.stringify(color));
    setSelectedColor(color.name);
    if (onUpdateSettings) {
      onUpdateSettings({ accentColor: color.name });
    }
  };

  const applyThemeMode = (mode) => {
    setThemeMode(mode);
    if (onUpdateSettings) {
      onUpdateSettings({ themeMode: mode });
    }
  };

  const handleSaveSettings = async (e) => {
    e.preventDefault();
    if (onUpdateSettings) {
      try {
        await onUpdateSettings({
          autoplay,
          rememberProgress,
          resolution,
          themeMode,
          shareToDiscover
        });
        setSaveFeedback(true);
        setTimeout(() => setSaveFeedback(false), 2000);
      } catch (err) {
        console.error('Save settings error:', err);
      }
    }
  };

  const handleConfirmReset = () => {
    setConfirmOpen(false);
    onResetData();
    setResetFeedback(true);
    setTimeout(() => setResetFeedback(false), 2000);
  };

  return (
    <div className="max-w-4xl w-full flex flex-col gap-8 pb-10">
      <header className="border-b border-custom-border pb-5">
        <h1 className="text-2xl sm:text-[26px] font-semibold tracking-[-0.025em] text-fg">Settings</h1>
        <p className="text-muted text-[13px] mt-1">Manage playback behavior, appearance, privacy, and cloud sync.</p>
      </header>

      {/* Cloud Sync */}
      <section className="flex flex-col gap-2.5">
        <h2 className="text-[12px] font-medium text-ink-muted tracking-[0.01em] px-0.5 select-none">Cloud Sync</h2>
        <div className="linear-list divide-y divide-custom-border">
          <div className="px-4 py-3.5 flex items-center justify-between gap-4">
            <div>
              <div className="text-[13px] font-medium text-fg flex items-center gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-semantic-success" />
                <span>Synced with TeraPlay Cloud</span>
              </div>
              <p className="text-[12px] text-muted mt-0.5">
                Signed in as <span className="text-ink-muted font-medium">{currentUser?.email}</span>
              </p>
            </div>
            <span className="px-2 py-0.5 rounded bg-surface-elevated border border-custom-border text-[11px] font-mono text-ink-muted">
              Active
            </span>
          </div>
        </div>
      </section>

      <form onSubmit={handleSaveSettings} className="flex flex-col gap-8">
        {/* Playback */}
        <section className="flex flex-col gap-2.5">
          <h2 className="text-[12px] font-medium text-ink-muted tracking-[0.01em] px-0.5 select-none">Playback</h2>
          <div className="linear-list divide-y divide-custom-border">
            <div className="px-4 py-3.5 flex items-center justify-between gap-4">
              <div>
                <label className="text-[13px] font-medium text-fg block select-none">Auto-play next video</label>
                <span className="text-[12px] text-muted">Automatically start the next item in your queue.</span>
              </div>
              <LinearSwitch
                checked={autoplay}
                onChange={() => setAutoplay(!autoplay)}
                ariaLabel="Toggle auto-play next video"
              />
            </div>

            <div className="px-4 py-3.5 flex items-center justify-between gap-4">
              <div>
                <label className="text-[13px] font-medium text-fg block select-none">Remember watch progress</label>
                <span className="text-[12px] text-muted">Resume playback from where you left off across devices.</span>
              </div>
              <LinearSwitch
                checked={rememberProgress}
                onChange={() => setRememberProgress(!rememberProgress)}
                ariaLabel="Toggle remember watch progress"
              />
            </div>

            <div className="px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <label htmlFor="resolution" className="text-[13px] font-medium text-fg block select-none">Default playback quality</label>
                <span className="text-[12px] text-muted">Initial target resolution when opening a TeraBox stream.</span>
              </div>
              <div className="relative w-full sm:w-44 bg-bg border border-custom-border rounded-md text-[13px] text-fg px-3 py-1.5 flex items-center justify-between focus-within:border-hairline-strong">
                <select
                  id="resolution"
                  value={resolution}
                  onChange={(e) => setResolution(e.target.value)}
                  className="w-full bg-transparent border-none outline-none appearance-none pr-6 cursor-pointer text-fg"
                >
                  <option value="auto" className="bg-surface">Auto Adjust</option>
                  <option value="720p" className="bg-surface">720P HD</option>
                  <option value="480p" className="bg-surface">480P</option>
                  <option value="360p" className="bg-surface">360P Data Saver</option>
                </select>
                <ChevronDown size={13} className="text-muted pointer-events-none shrink-0" trigger="parent" />
              </div>
            </div>
          </div>
        </section>

        {/* Appearance */}
        <section className="flex flex-col gap-2.5">
          <h2 className="text-[12px] font-medium text-ink-muted tracking-[0.01em] px-0.5 select-none">Appearance</h2>
          <div className="linear-list divide-y divide-custom-border">
            <div className="px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <label className="text-[13px] font-medium text-fg block select-none">Accent color</label>
                <span className="text-[12px] text-muted">Highlight color for active indicators, links, and progress bars.</span>
              </div>
              <div className="flex items-center gap-2">
                {ACCENT_COLORS.map((color) => {
                  const isSelected = selectedColor === color.name;
                  return (
                    <button
                      key={color.name}
                      type="button"
                      onClick={() => applyColor(color)}
                      className={`w-5 h-5 rounded-full transition-transform duration-150 cursor-pointer relative ${
                        isSelected ? 'ring-2 ring-fg ring-offset-2 ring-offset-surface scale-105' : 'opacity-80 hover:opacity-100'
                      }`}
                      style={{ backgroundColor: color.hex }}
                      aria-label={`Select ${color.name} theme`}
                      title={color.name}
                    />
                  );
                })}
              </div>
            </div>

            <div className="px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <label className="text-[13px] font-medium text-fg block select-none">Interface theme</label>
                <span className="text-[12px] text-muted">Choose dark, light, or match your system preference.</span>
              </div>
              <div className="inline-flex bg-bg border border-custom-border p-0.5 rounded-md self-start sm:self-auto">
                {[
                  { mode: 'dark', label: 'Dark', icon: Moon },
                  { mode: 'light', label: 'Light', icon: Sun },
                  { mode: 'system', label: 'System', icon: Monitor }
                ].map(({ mode, label, icon: Icon }) => {
                  const isActive = themeMode === mode;
                  return (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => applyThemeMode(mode)}
                      className={`flex items-center gap-1.5 px-2.5 py-1 rounded text-[12px] font-medium transition-colors cursor-pointer ${
                        isActive
                          ? 'bg-surface-elevated text-fg border border-custom-border'
                          : 'text-muted hover:text-fg border border-transparent'
                      }`}
                    >
                      <Icon size={13} className={isActive ? 'text-accent' : ''} />
                      <span>{label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </section>

        {/* Privacy */}
        <section className="flex flex-col gap-2.5">
          <h2 className="text-[12px] font-medium text-ink-muted tracking-[0.01em] px-0.5 select-none">Privacy</h2>
          <div className="linear-list divide-y divide-custom-border">
            <div className="px-4 py-3.5 flex items-center justify-between gap-4">
              <div>
                <label className="text-[13px] font-medium text-fg block select-none">Share imported videos to Discover</label>
                <span className="text-[12px] text-muted">Off by default. When enabled, imported links appear in the public Discover catalog.</span>
              </div>
              <LinearSwitch
                checked={shareToDiscover}
                onChange={() => {
                  const next = !shareToDiscover;
                  setShareToDiscover(next);
                  if (onUpdateSettings) onUpdateSettings({ shareToDiscover: next });
                }}
                ariaLabel="Toggle share videos to Discover"
              />
            </div>
          </div>
        </section>

        {/* Danger Zone */}
        <section className="flex flex-col gap-2.5">
          <h2 className="text-[12px] font-medium text-rose-400/90 tracking-[0.01em] px-0.5 select-none">Danger Zone</h2>
          <div className="linear-list border-rose-500/20 divide-y divide-custom-border">
            <div className="px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-[13px] font-medium text-fg select-none">Reset cloud database</h3>
                <p className="text-[12px] text-muted">Clear all watch progress, liked videos, and imported library items.</p>
              </div>
              <button
                type="button"
                onClick={() => setConfirmOpen(true)}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-rose-500/10 border border-rose-500/25 text-rose-400 hover:bg-rose-500/20 rounded-md text-[12px] font-medium transition-colors cursor-pointer shrink-0 self-start sm:self-auto"
              >
                <RotateCw size={13} trigger="parent" />
                <span>Reset database</span>
              </button>
            </div>
            {resetFeedback && (
              <div className="px-4 py-2.5 text-[12px] text-rose-400 font-medium">
                Cloud database reset completed.
              </div>
            )}
          </div>
        </section>

        {/* Save Bar */}
        <div className="flex items-center gap-3 pt-2 border-t border-custom-border">
          <button
            type="submit"
            className="linear-btn-primary h-8 flex items-center justify-center gap-1.5 px-4 rounded-full font-medium text-[12px] cursor-pointer"
          >
            {saveFeedback && <CircleCheck size={14} trigger="parent" />}
            <span>{saveFeedback ? 'Saved' : 'Save changes'}</span>
          </button>
          {saveFeedback && (
            <span className="text-[12px] text-semantic-success font-medium">Preferences synced to cloud.</span>
          )}
        </div>
      </form>

      <ConfirmDialog
        isOpen={confirmOpen}
        title="Reset Cloud Database"
        message="This will clear all video watch progress, custom links, and active downloads. This cannot be undone."
        confirmLabel="Reset Database"
        danger={true}
        onConfirm={handleConfirmReset}
        onCancel={() => setConfirmOpen(false)}
      />
    </div>
  );
}
