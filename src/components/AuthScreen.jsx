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
    <div className="fixed inset-0 z-[9999] flex items-center justify-center font-body select-none overflow-hidden p-4 md:p-8">
      <img
        src="https://i.pinimg.com/1200x/a4/ea/09/a4ea0979c86de029b75aaf4dd5f86e52.jpg"
        alt="Background Cover"
        className="absolute inset-0 w-full h-full object-cover select-none pointer-events-none z-0"
      />
      <div className="absolute inset-0 bg-black/35 z-0" />
      <div className="absolute inset-0 bg-gradient-to-t from-[#0f172a] via-[#0f172a]/40 to-transparent z-0" />

      {onClose && (
        <button
          onClick={onClose}
          className="absolute top-6 left-6 px-4 py-2.5 text-white bg-black/40 hover:bg-black/65 border border-white/10 backdrop-blur-md rounded-xl text-sm font-semibold flex items-center gap-2 transition-all cursor-pointer z-50 shadow-lg"
          aria-label="Back to landing page"
        >
          <ArrowLeft size={16} trigger="parent" />
          <span>Back to Home</span>
        </button>
      )}

      <div className="w-full max-w-4xl bg-surface text-fg border border-custom-border/80 rounded-[28px] shadow-2xl flex flex-col md:flex-row p-3 gap-6 items-stretch min-h-[580px] relative z-10 animate-fade-in">
        <div className="hidden md:block md:w-[45%] relative overflow-hidden rounded-[20px] bg-black">
          <img
            src="https://i.pinimg.com/736x/5f/8c/5c/5f8c5cc6e3cb964acdcd86de442603a7.jpg"
            alt="Welcome Cover"
            className="w-full h-full object-cover select-none pointer-events-none absolute inset-0 opacity-85"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-black/30 z-10" />
          <div className="absolute inset-0 p-8 flex flex-col justify-between z-20 text-white">
            <div className="flex items-center gap-2 bg-white/10 backdrop-blur-md px-3 py-1.5 rounded-full text-xs font-semibold border border-white/10 w-fit">
              <Play size={10} trigger="parent" />
              <span>TeraPlay Vault</span>
            </div>
            <div>
              <h2 className="text-2xl font-bold leading-snug tracking-tight text-white/95">
                Convert your streams into pure enjoyment.
              </h2>
            </div>
          </div>
        </div>

        <div className="flex-1 flex flex-col justify-center p-6 md:p-8">
          <div className="mb-6">
            <div className="w-10 h-10 bg-accent/10 text-accent rounded-full flex items-center justify-center mb-4">
              <Play size={18} className="ml-0.5" trigger="parent" />
            </div>
            <h1 className="text-2xl font-bold text-fg tracking-tight">
              {isSignUp ? 'Get Started' : 'Welcome home'}
            </h1>
            <p className="text-muted text-xs mt-1">
              {isSignUp
                ? "Welcome to TeraPlay — Let's get started"
                : 'Welcome to TeraPlay — Please enter your details'}
            </p>
          </div>

          {error && (
            <div className="mb-4 p-3 bg-rose-500/10 border border-rose-500/20 rounded-xl text-rose-400 text-xs flex items-start gap-2.5">
              <CircleAlert size={15} className="shrink-0 mt-0.5" trigger="parent" />
              <span className="leading-relaxed">{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="flex flex-col gap-4">
            {isSignUp && (
              <div>
                <label className="text-xs font-semibold text-muted mb-1.5 block">Nickname</label>
                <input
                  type="text"
                  placeholder="e.g. Shakir"
                  value={nickname}
                  onChange={(e) => setNickname(e.target.value)}
                  className="w-full bg-bg border border-custom-border/60 focus:border-accent focus:ring-1 focus:ring-accent focus:outline-none px-4 py-2.5 rounded-xl text-sm text-fg placeholder:text-muted-foreground/60 transition-all animate-fade-in"
                  required={isSignUp}
                />
              </div>
            )}

            <div>
              <label className="text-xs font-semibold text-muted mb-1.5 block">Your email</label>
              <input
                type="email"
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full bg-bg border border-custom-border/60 focus:border-accent focus:ring-1 focus:ring-accent focus:outline-none px-4 py-2.5 rounded-xl text-sm text-fg placeholder:text-muted-foreground/60 transition-all"
                required
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-muted mb-1.5 block">
                {isSignUp ? 'Create new password' : 'Password'}
              </label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  placeholder="••••••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full bg-bg border border-custom-border/60 focus:border-accent focus:ring-1 focus:ring-accent focus:outline-none px-4 py-2.5 rounded-xl text-sm text-fg placeholder:text-muted-foreground/60 transition-all"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3.5 top-1/2 -translate-y-1/2 text-muted hover:text-fg transition-colors"
                >
                  {showPassword ? <EyeOff size={16} trigger="parent" /> : <Eye size={16} trigger="parent" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="mt-4 w-full py-2.5 bg-accent text-bg hover:opacity-90 font-semibold rounded-xl text-sm shadow-md transition-all hover:-translate-y-0.5 flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 disabled:transform-none"
            >
              {loading ? (
                <Loader size={16} className="animate-spin" trigger="parent" />
              ) : (
                <span>{isSignUp ? 'Create new account' : 'Login'}</span>
              )}
            </button>
          </form>

          <div className="mt-6 text-center text-xs text-muted">
            {isSignUp ? 'Already have account?' : "Don't have an account?"}
            <button
              onClick={() => {
                setIsSignUp(!isSignUp);
                setError(null);
              }}
              className="ml-1 text-accent font-semibold hover:underline bg-transparent border-none outline-none cursor-pointer"
            >
              {isSignUp ? 'Login' : 'Sign Up'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
