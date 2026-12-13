import React, { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { m } from 'motion/react';
import { SPRING_LAYOUT } from '../lib/motion';
import { Home, Layers, Heart, History, User, Settings, LogOut, Compass, Search } from 'kubai-icons-react/duotone';
import { ChevronLeft, ChevronRight } from 'kubai-icons-react';
import ConfirmDialog from './ConfirmDialog';
import { useAuth } from '../contexts/AuthContext';

function Tooltip({ label, children, show }) {
  if (!show) return children;
  return (
    <div className="relative group/tip">
      {children}
      <span className="absolute left-full top-1/2 -translate-y-1/2 ml-2.5 px-2 py-1 rounded-md text-[12px] font-medium whitespace-nowrap pointer-events-none opacity-0 scale-95 group-hover/tip:opacity-100 group-hover/tip:scale-100 transition-all duration-150 z-[200] bg-surface-elevated text-fg border border-custom-border">
        {label}
      </span>
    </div>
  );
}

export default function Sidebar({ isCollapsed = false, onToggleCollapse, onOpenCommandPalette }) {
  const location = useLocation();
  const { logout } = useAuth();
  const [signOutConfirm, setSignOutConfirm] = useState(false);
  const isMac = typeof navigator !== 'undefined' && /Mac|iPod|iPhone|iPad/i.test(navigator.platform || navigator.userAgent || '');

  const isLibraryActive = (tab = 'all') => {
    if (location.pathname !== '/library') return false;
    const searchParams = new URLSearchParams(location.search);
    const currentTab = searchParams.get('tab') || 'all';
    return currentTab === tab;
  };

  const isHomeActive = () => {
    return location.pathname === '/' || location.pathname.startsWith('/player');
  };

  const navItemClass = (active) =>
    `relative w-full flex items-center ${isCollapsed ? 'justify-center px-0' : 'gap-2.5 px-2.5'} py-2 rounded-md text-[13px] font-medium transition-colors mb-0.5 ${
      active ? 'text-fg' : 'text-muted hover:bg-surface hover:text-fg'
    }`;

  const ActiveNavBg = ({ active }) =>
    active ? (
      <m.span
        layoutId="sidebar-active-pill"
        transition={SPRING_LAYOUT}
        className="absolute inset-0 rounded-md bg-surface-elevated border border-custom-border"
      />
    ) : null;

  return (
    <>
      <aside className={`fixed left-0 top-0 ${isCollapsed ? 'w-16 px-2.5 py-4' : 'w-60 px-3 py-4'} h-screen flex flex-col border-r border-custom-border bg-[#08090b] light:bg-surface z-[100] hidden md:flex transition-[width,padding] duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] select-none`}>
        <div className={`flex items-center ${isCollapsed ? 'justify-center mb-6' : 'justify-between px-2 mb-6'}`}>
          <Link
            to="/"
            data-kubai-trigger
            className="flex items-center gap-2.5 font-semibold text-[14px] tracking-tight text-fg cursor-pointer min-w-0"
          >
            <div className="w-6 h-6 bg-accent rounded-md grid place-items-center text-white shrink-0">
              <svg viewBox="0 0 24 24" className="w-3 h-3 ml-0.5" fill="currentColor" aria-hidden="true">
                <path d="M8 5.14v13.72L19 12 8 5.14z" />
              </svg>
            </div>
            {!isCollapsed && <span className="truncate">TeraPlay</span>}
          </Link>

          {!isCollapsed && (
            <button
              type="button"
              onClick={onToggleCollapse}
              className="w-8 h-8 rounded-md text-muted hover:text-fg hover:bg-surface-elevated flex items-center justify-center transition-colors cursor-pointer shrink-0"
              title="Collapse Sidebar"
            >
              <ChevronLeft size={22} trigger="parent" />
            </button>
          )}
        </div>

        {isCollapsed && (
          <button
            type="button"
            onClick={onToggleCollapse}
            className="mx-auto mb-4 w-9 h-9 rounded-md text-muted hover:text-fg hover:bg-surface-elevated flex items-center justify-center transition-colors cursor-pointer"
            title="Expand Sidebar"
          >
            <ChevronRight size={22} trigger="parent" />
          </button>
        )}

        <Tooltip label={isMac ? 'Search (⌘K)' : 'Search (Ctrl K)'} show={isCollapsed}>
          <button
            type="button"
            onClick={onOpenCommandPalette}
            className={`w-full flex items-center ${
              isCollapsed ? 'justify-center px-0 py-2' : 'justify-between px-2.5 py-1.5'
            } rounded-md text-[12px] text-muted hover:text-fg bg-[#070809] light:bg-bg border border-custom-border hover:border-hairline-strong transition-colors mb-5 cursor-pointer`}
            aria-label="Open Command Palette"
          >
            <span className="flex items-center gap-2 min-w-0">
              <Search size={14} className="shrink-0 text-ink-tertiary" trigger="parent" />
              {!isCollapsed && <span className="truncate">Search...</span>}
            </span>
            {!isCollapsed && (
              <kbd className="font-mono text-[10px] text-ink-tertiary bg-surface-elevated border border-custom-border rounded px-1.5 py-0.5 shrink-0">
                {isMac ? '⌘K' : 'Ctrl K'}
              </kbd>
            )}
          </button>
        </Tooltip>

        <nav className="mb-6">
          {!isCollapsed && (
            <div className="text-[11px] uppercase tracking-[0.4px] font-medium text-ink-tertiary mb-2 px-2.5">
              Explore
            </div>
          )}
          <Tooltip label="Home" show={isCollapsed}>
            <Link to="/" className={navItemClass(location.pathname === '/')}>
              <ActiveNavBg active={location.pathname === '/'} />
              <Home size={16} className={`relative z-10 shrink-0 ${location.pathname === '/' ? 'text-accent' : ''}`} trigger="parent" />
              {!isCollapsed && <span className="relative z-10 truncate">Home</span>}
            </Link>
          </Tooltip>
          <Tooltip label="Discover" show={isCollapsed}>
            <Link to="/discover" className={navItemClass(location.pathname === '/discover')}>
              <ActiveNavBg active={location.pathname === '/discover'} />
              <Compass size={16} className={`relative z-10 shrink-0 ${location.pathname === '/discover' ? 'text-accent' : ''}`} trigger="parent" />
              {!isCollapsed && <span className="relative z-10 truncate">Discover</span>}
            </Link>
          </Tooltip>
          <Tooltip label="My Library" show={isCollapsed}>
            <Link to="/library" className={navItemClass(isLibraryActive('all'))}>
              <ActiveNavBg active={isLibraryActive('all')} />
              <Layers size={16} className={`relative z-10 shrink-0 ${isLibraryActive('all') ? 'text-accent' : ''}`} trigger="parent" />
              {!isCollapsed && <span className="relative z-10 truncate">My Library</span>}
            </Link>
          </Tooltip>
        </nav>

        <nav className="mb-6">
          {!isCollapsed && (
            <div className="text-[11px] uppercase tracking-[0.4px] font-medium text-ink-tertiary mb-2 px-2.5">
              Library
            </div>
          )}
          <Tooltip label="Favorites" show={isCollapsed}>
            <Link to="/library?tab=favorites" className={navItemClass(isLibraryActive('favorites'))}>
              <ActiveNavBg active={isLibraryActive('favorites')} />
              <Heart size={16} className={`relative z-10 shrink-0 ${isLibraryActive('favorites') ? 'text-accent' : ''}`} trigger="parent" />
              {!isCollapsed && <span className="relative z-10 truncate">Favorites</span>}
            </Link>
          </Tooltip>
          <Tooltip label="History" show={isCollapsed}>
            <Link to="/history" className={navItemClass(location.pathname === '/history')}>
              <ActiveNavBg active={location.pathname === '/history'} />
              <History size={16} className={`relative z-10 shrink-0 ${location.pathname === '/history' ? 'text-accent' : ''}`} trigger="parent" />
              {!isCollapsed && <span className="relative z-10 truncate">History</span>}
            </Link>
          </Tooltip>
        </nav>

        <div className="mt-auto pt-4 border-t border-custom-border flex flex-col gap-0.5">
          <Tooltip label="Profile" show={isCollapsed}>
            <Link to="/profile" className={navItemClass(location.pathname === '/profile')}>
              <ActiveNavBg active={location.pathname === '/profile'} />
              <User size={16} className={`relative z-10 shrink-0 ${location.pathname === '/profile' ? 'text-accent' : ''}`} trigger="parent" />
              {!isCollapsed && <span className="relative z-10 truncate">Profile</span>}
            </Link>
          </Tooltip>
          <Tooltip label="Settings" show={isCollapsed}>
            <Link to="/settings" className={navItemClass(location.pathname === '/settings')}>
              <ActiveNavBg active={location.pathname === '/settings'} />
              <Settings size={16} className={`relative z-10 shrink-0 ${location.pathname === '/settings' ? 'text-accent' : ''}`} trigger="parent" />
              {!isCollapsed && <span className="relative z-10 truncate">Settings</span>}
            </Link>
          </Tooltip>
          <Tooltip label="Sign Out" show={isCollapsed}>
            <button
              type="button"
              onClick={() => setSignOutConfirm(true)}
              className={`w-full flex items-center ${isCollapsed ? 'justify-center px-0' : 'gap-2.5 px-2.5'} py-2 rounded-md text-[13px] font-medium text-muted hover:bg-rose-500/10 hover:text-rose-400 transition-colors text-left cursor-pointer mt-0.5`}
            >
              <LogOut size={16} className="shrink-0" trigger="parent" />
              {!isCollapsed && <span className="truncate">Sign out</span>}
            </button>
          </Tooltip>
        </div>
      </aside>

      {/* Mobile Bottom Navigation */}
      <div className="fixed bottom-0 left-0 right-0 h-16 z-[99] flex justify-around items-center px-2 border-t border-custom-border bg-glass md:hidden">
        <Link
          to="/"
          className={`flex flex-col items-center justify-center gap-1 px-3 py-1.5 rounded-md transition-colors ${isHomeActive() ? 'text-fg bg-surface-elevated' : 'text-muted hover:text-fg'}`}
        >
          <Home size={18} className={isHomeActive() ? 'text-accent' : ''} trigger="parent" />
          <span className="text-[10px] font-medium">Home</span>
        </Link>
        <Link
          to="/discover"
          className={`flex flex-col items-center justify-center gap-1 px-3 py-1.5 rounded-md transition-colors ${location.pathname === '/discover' ? 'text-fg bg-surface-elevated' : 'text-muted hover:text-fg'}`}
        >
          <Compass size={18} className={location.pathname === '/discover' ? 'text-accent' : ''} trigger="parent" />
          <span className="text-[10px] font-medium">Discover</span>
        </Link>
        <Link
          to="/library"
          className={`flex flex-col items-center justify-center gap-1 px-3 py-1.5 rounded-md transition-colors ${location.pathname === '/library' && !isLibraryActive('favorites') ? 'text-fg bg-surface-elevated' : 'text-muted hover:text-fg'}`}
        >
          <Layers size={18} className={location.pathname === '/library' && !isLibraryActive('favorites') ? 'text-accent' : ''} trigger="parent" />
          <span className="text-[10px] font-medium">Library</span>
        </Link>
        <Link
          to="/library?tab=favorites"
          className={`flex flex-col items-center justify-center gap-1 px-3 py-1.5 rounded-md transition-colors ${isLibraryActive('favorites') ? 'text-fg bg-surface-elevated' : 'text-muted hover:text-fg'}`}
        >
          <Heart size={18} className={isLibraryActive('favorites') ? 'text-accent' : ''} trigger="parent" />
          <span className="text-[10px] font-medium">Favorites</span>
        </Link>
      </div>

      <ConfirmDialog
        isOpen={signOutConfirm}
        title="Sign Out"
        message="Are you sure you want to sign out of TeraPlay?"
        confirmLabel="Sign Out"
        danger={true}
        onConfirm={() => {
          setSignOutConfirm(false);
          logout();
        }}
        onCancel={() => setSignOutConfirm(false)}
      />
    </>
  );
}
