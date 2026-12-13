import React, { useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { Play, CircleAlert, Loader, Eye, EyeOff } from 'kubai-icons-react/duotone';
import { ArrowLeft } from 'kubai-icons-react';

export default function AuthScreen({ onClose, initialIsSignUp = false }) {
  const { login, register } = useAuth();
  const [isSignUp, setIsSignUp] = useState(initialIsSignUp);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [nickname, setNickname] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      if (isSignUp) {
        if (!nickname.trim()) throw new Error('Please enter a nickname');
        if (password.length < 6) throw new Error('Password must be at least 6 characters');
        await register({ email, password, nickname: nickname.trim() });
      } else {
        await login(email, password);
      }
    } catch (err) {
      console.error('Auth error:', err);
      setError(err.message || 'Authentication failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[9999] bg-bg text-fg flex items-center justify-center font-body select-none overflow-y-auto p-4 sm:p-8">
      {onClose && (
        <button
          onClick={onClose}
          className="linear-btn-secondary absolute top-6 left-6 px-3.5 h-8 text-muted hover:text-fg rounded-full text-[12px] font-medium flex items-center gap-1.5 cursor-pointer z-50"
          aria-label="Back to landing page"
        >
          <ArrowLeft size={15} trigger="parent" />
          <span>Back</span>
        </button>
      )}

      <div className="w-full max-w-3xl linear-screenshot-panel overflow-hidden flex flex-col md:flex-row relative z-10 animate-fade-in">
        {/* Left Proof Panel */}
        <div className="hidden md:flex md:w-[44%] bg-surface-elevated border-r border-custom-border p-8 flex-col justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 bg-accent rounded-md grid place-items-center text-white">
              <Play size={13} className="ml-0.5" trigger="parent" />
            </div>
            <span className="text-[14px] font-semibold tracking-tight text-fg">TeraPlay</span>
          </div>

          <div className="space-y-4">
            <h2 className="text-[22px] font-semibold leading-[1.25] tracking-[-0.02em] text-fg">
              Instant HLS playback for your cloud links.
            </h2>
            <p className="text-[13px] text-muted leading-relaxed">
              Pre-warmed adaptive streams, folder browsing, and synced playback progress across all your devices.
            </p>
          </div>

          <div className="pt-4 border-t border-custom-border flex items-center gap-2 text-[11px] font-mono text-muted">
            <span className="w-1.5 h-1.5 rounded-full bg-semantic-success" />
            <span>CLOUD SYNC READY</span>
          </div>
        </div>

        {/* Right Auth Form */}
        <div className="flex-1 flex flex-col justify-center p-6 sm:p-8">
          <div className="mb-6">
            <h1 className="text-[22px] font-semibold text-fg tracking-[-0.02em]">
              {isSignUp ? 'Create your account' : 'Sign in to TeraPlay'}
            </h1>
            <p className="text-muted text-[13px] mt-1">
              {isSignUp
                ? 'Start streaming with free public beta access.'
                : 'Enter your credentials to access your library.'}
            </p>
          </div>

          {error && (
            <div className="mb-4 p-3 bg-rose-500/10 border border-rose-500/25 rounded-md text-rose-400 text-[12px] flex items-start gap-2.5">
              <CircleAlert size={15} className="shrink-0 mt-0.5" trigger="parent" />
              <span className="leading-relaxed">{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="flex flex-col gap-4">
            {isSignUp && (
              <div>
                <label className="text-[12px] font-medium text-ink-muted mb-1.5 block">Nickname</label>
                <input
                  type="text"
                  placeholder="e.g. Shakir"
                  value={nickname}
                  onChange={(e) => setNickname(e.target.value)}
                  className="w-full bg-[#070809] light:bg-bg border border-custom-border shadow-[inset_0_1px_2px_rgba(0,0,0,0.45)] focus:border-hairline-strong focus:ring-2 focus:ring-accent-focus/35 focus:outline-none px-3.5 h-9 rounded-lg text-[13px] text-fg placeholder:text-ink-tertiary transition-[border-color,box-shadow] duration-150"
                  required={isSignUp}
                />
              </div>
            )}

            <div>
              <label className="text-[12px] font-medium text-ink-muted mb-1.5 block">Email</label>
              <input
                type="email"
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full bg-[#070809] light:bg-bg border border-custom-border shadow-[inset_0_1px_2px_rgba(0,0,0,0.45)] focus:border-hairline-strong focus:ring-2 focus:ring-accent-focus/35 focus:outline-none px-3.5 h-9 rounded-lg text-[13px] text-fg placeholder:text-ink-tertiary transition-[border-color,box-shadow] duration-150"
                required
              />
            </div>

            <div>
              <label className="text-[12px] font-medium text-ink-muted mb-1.5 block">
                {isSignUp ? 'Password' : 'Password'}
              </label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  placeholder="••••••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full bg-[#070809] light:bg-bg border border-custom-border shadow-[inset_0_1px_2px_rgba(0,0,0,0.45)] focus:border-hairline-strong focus:ring-2 focus:ring-accent-focus/35 focus:outline-none px-3.5 h-9 pr-10 rounded-lg text-[13px] text-fg placeholder:text-ink-tertiary transition-[border-color,box-shadow] duration-150"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-muted hover:text-fg transition-colors cursor-pointer"
                >
                  {showPassword ? <EyeOff size={15} trigger="parent" /> : <Eye size={15} trigger="parent" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="linear-btn-primary mt-2 w-full h-9 px-4 font-medium rounded-full text-[13px] flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              {loading ? (
                <Loader size={16} className="animate-spin" trigger="parent" />
              ) : (
                <span>{isSignUp ? 'Create account' : 'Sign in'}</span>
              )}
            </button>
          </form>

          <div className="mt-6 pt-5 border-t border-custom-border text-center text-[13px] text-muted">
            {isSignUp ? 'Already have an account?' : "Don't have an account?"}
            <button
              onClick={() => {
                setIsSignUp(!isSignUp);
                setError(null);
              }}
              className="ml-1.5 text-accent font-medium hover:text-accent-hover bg-transparent border-none outline-none cursor-pointer"
            >
              {isSignUp ? 'Sign in' : 'Sign up'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
