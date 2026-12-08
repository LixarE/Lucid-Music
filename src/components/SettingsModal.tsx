import React, { useState, useEffect } from 'react';
import { X, User, Settings, Info, LogOut, Sparkles } from 'lucide-react';
import { useSettingsStore } from '@/store/settingsStore';
import { triggerReindex } from '@/api/hybridSearch';
import { auth } from '@/lib/firebase';
import {
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
} from 'firebase/auth';
import type { User as FirebaseUser } from 'firebase/auth';
import clsx from 'clsx';
import { ModalDialog } from './ModalDialog';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function SettingsModal({ isOpen, onClose }: SettingsModalProps) {
  const [activeTab, setActiveTab] = useState<'account' | 'player' | 'about'>('account');
  const [user, setUser] = useState<FirebaseUser | null>(null);

  // Auth state
  const [isLogin, setIsLogin] = useState(true);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const {
    streamingQuality,
    downloadQuality,
    autoplay,
    downloadLocation,
    setStreamingQuality,
    setDownloadQuality,
    setAutoplay,
    setDownloadLocation,
  } = useSettingsStore();

  const [localDownloadLocation, setLocalDownloadLocation] = useState(downloadLocation);
  const [savingLocation, setSavingLocation] = useState(false);
  const [locationError, setLocationError] = useState('');
  const [locationSuccess, setLocationSuccess] = useState('');
  const [reindexing, setReindexing] = useState(false);
  const [reindexMsg, setReindexMsg] = useState('');

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
    });
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    if (activeTab === 'player') {
      setLocalDownloadLocation(downloadLocation);
    }
  }, [activeTab, downloadLocation]);

  const handleSaveLocation = async () => {
    setSavingLocation(true);
    setLocationError('');
    setLocationSuccess('');
    try {
      setDownloadLocation(localDownloadLocation);
      setLocationSuccess('Saved successfully.');
      setTimeout(() => setLocationSuccess(''), 3000);
    } catch {
      setLocationError('Failed to save settings');
    } finally {
      setSavingLocation(false);
    }
  };

  const handleAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');

    try {
      if (isLogin) {
        await signInWithEmailAndPassword(auth, email, password);
      } else {
        await createUserWithEmailAndPassword(auth, email, password);
      }
      setEmail('');
      setPassword('');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = async () => {
    try {
      await signOut(auth);
    } catch (err) {
      console.error('Logout error:', err);
    }
  };

  const tabs = [
    { id: 'account' as const, icon: User, label: 'Account' },
    { id: 'player' as const, icon: Settings, label: 'Player' },
    { id: 'about' as const, icon: Info, label: 'About' },
  ];

  const tabContent = (
    <>
      {activeTab === 'account' && (
        <div className="space-y-6">
          {user ? (
            <div className="space-y-4">
              {/* User Card */}
              <div className="bg-white/5 rounded-2xl p-5 border border-white/10 flex items-center gap-4">
                <div className="w-14 h-14 rounded-full bg-brand-500/20 flex items-center justify-center text-brand-400 text-xl font-bold flex-shrink-0">
                  {user.email?.[0].toUpperCase() || 'U'}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="text-white font-semibold text-base truncate">
                    {user.email?.split('@')[0]}
                  </div>
                  <div className="text-white/55 text-sm truncate">{user.email}</div>
                </div>
              </div>
              {/* Sign out */}
              <button
                type="button"
                onClick={handleLogout}
                className="w-full flex items-center justify-center gap-3 py-4 px-6 rounded-2xl bg-red-500/10 hover:bg-red-500/15 border border-red-500/25 text-red-300 font-semibold text-base active:scale-[0.96] transition-all duration-150 ease-out"
              >
                <LogOut size={20} aria-hidden="true" />
                Sign out
              </button>
            </div>
          ) : (
            <form onSubmit={handleAuth} className="space-y-4">
              <div className="text-center mb-4">
                <h4 className="text-white font-semibold text-lg">
                  {isLogin ? 'Welcome Back' : 'Create Account'}
                </h4>
                <p className="text-white/55 text-sm mt-1">
                  {isLogin ? 'Sign in to sync your library' : 'Sign up to get started'}
                </p>
              </div>

              {error && (
                <div
                  role="alert"
                  className="p-3 rounded-xl bg-red-500/10 border border-red-500/20 text-red-300 text-sm"
                >
                  {error}
                </div>
              )}

              <div>
                <label
                  htmlFor="settings-auth-email"
                  className="block text-xs font-semibold text-white/55 mb-2 uppercase tracking-wider"
                >
                  Email
                </label>
                <input
                  id="settings-auth-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full bg-black/40 border border-white/10 rounded-xl px-4 py-3.5 text-white text-base focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/60 focus:border-brand-500 transition-colors"
                  placeholder="you@example.com"
                  autoComplete="email"
                />
              </div>
              <div>
                <label
                  htmlFor="settings-auth-password"
                  className="block text-xs font-semibold text-white/55 mb-2 uppercase tracking-wider"
                >
                  Password
                </label>
                <input
                  id="settings-auth-password"
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full bg-black/40 border border-white/10 rounded-xl px-4 py-3.5 text-white text-base focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/60 focus:border-brand-500 transition-colors"
                  placeholder="••••••••"
                  autoComplete={isLogin ? 'current-password' : 'new-password'}
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="btn-primary w-full justify-center py-4 text-base font-semibold mt-2"
              >
                {loading ? 'Processing...' : isLogin ? 'Sign in' : 'Sign up'}
              </button>

              <div className="text-center pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setIsLogin(!isLogin);
                    setError('');
                  }}
                  className="text-brand-400 hover:text-brand-300 text-sm py-2 px-4 rounded-lg transition-colors"
                >
                  {isLogin ? "Don't have an account? Sign up" : 'Already have an account? Sign in'}
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {activeTab === 'player' && (
        <div className="space-y-6">
          <div className="bg-white/5 rounded-2xl p-5 border border-white/10 space-y-6">
            {/* Streaming Quality */}
            <div>
              <span className="block text-sm font-semibold text-white mb-3">Streaming Quality</span>
              <div className="grid grid-cols-3 gap-2">
                {(['320kbps', '160kbps', '96kbps'] as const).map(q => (
                  <button
                    key={q}
                    type="button"
                    aria-pressed={streamingQuality === q}
                    onClick={() => setStreamingQuality(q)}
                    className={clsx(
                      'py-3 px-2 rounded-xl text-sm font-semibold whitespace-pre-line leading-tight active:scale-[0.96] transition-all duration-150 ease-out tabular-nums',
                      streamingQuality === q
                        ? 'bg-brand-500 text-white shadow-glow-sm'
                        : 'bg-black/40 text-white/65 hover:text-white hover:bg-black/60'
                    )}
                  >
                    {q.replace('kbps', '\nkbps')}
                  </button>
                ))}
              </div>
            </div>

            {/* Download Quality */}
            <div>
              <span className="block text-sm font-semibold text-white mb-3">Download Quality</span>
              <div className="grid grid-cols-3 gap-2">
                {(['320kbps', '160kbps', '96kbps'] as const).map(q => (
                  <button
                    key={q}
                    type="button"
                    aria-pressed={downloadQuality === q}
                    onClick={() => setDownloadQuality(q)}
                    className={clsx(
                      'py-3 px-2 rounded-xl text-sm font-semibold whitespace-pre-line leading-tight active:scale-[0.96] transition-all duration-150 ease-out tabular-nums',
                      downloadQuality === q
                        ? 'bg-brand-500 text-white shadow-glow-sm'
                        : 'bg-black/40 text-white/65 hover:text-white hover:bg-black/60'
                    )}
                  >
                    {q.replace('kbps', '\nkbps')}
                  </button>
                ))}
              </div>
            </div>

            <div className="h-px bg-white/10" />

            {/* Download Location */}
            <div>
              <label
                htmlFor="settings-download-location"
                className="block text-sm font-semibold text-white mb-2"
              >
                Download Location
              </label>
              <div className="text-white/55 text-xs mb-3">
                Absolute path on your device (e.g. C:\Music)
              </div>
              <div className="flex gap-2">
                <input
                  id="settings-download-location"
                  type="text"
                  value={localDownloadLocation}
                  onChange={(e) => setLocalDownloadLocation(e.target.value)}
                  placeholder="Leave empty for default"
                  className="flex-1 bg-black/40 border border-white/10 rounded-xl px-4 py-2 text-white text-base sm:text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/60 focus:border-brand-500 transition-colors"
                />
                <button
                  type="button"
                  onClick={handleSaveLocation}
                  disabled={savingLocation}
                  className="bg-brand-500 hover:bg-brand-400 text-white px-4 py-2 rounded-xl text-sm font-semibold active:scale-[0.96] transition-all duration-150 ease-out disabled:opacity-50"
                >
                  {savingLocation ? '...' : 'Save'}
                </button>
              </div>
              {locationError && (
                <div role="alert" className="text-red-300 text-xs mt-2">
                  {locationError}
                </div>
              )}
              {locationSuccess && (
                <div role="status" className="text-emerald-300 text-xs mt-2">
                  {locationSuccess}
                </div>
              )}
            </div>

            <div className="h-px bg-white/10" />

            {/* Auto play Toggle */}
            <div className="flex items-center justify-between gap-4">
              <div className="flex-1">
                <div className="text-white font-semibold">Auto play</div>
                <div className="text-white/55 text-sm mt-0.5">
                  Keep playing similar songs when queue ends
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={autoplay}
                aria-label="Auto play"
                onClick={() => setAutoplay(!autoplay)}
                className={clsx(
                  'w-14 h-7 rounded-full transition-colors relative flex-shrink-0',
                  autoplay ? 'bg-brand-500' : 'bg-white/20'
                )}
              >
                <div
                  className={clsx(
                    'w-5 h-5 rounded-full bg-white absolute top-1 transition-all shadow-sm',
                    autoplay ? 'left-8' : 'left-1'
                  )}
                />
              </button>
            </div>

            <div className="h-px bg-white/10" />

            {/* Smart Hybrid Search Indexing */}
            <div className="flex items-center justify-between gap-4">
              <div className="flex-1">
                <div className="text-white font-semibold flex items-center gap-2">
                  <Sparkles size={16} className="text-purple-400" aria-hidden="true" />
                  <span>Hybrid Semantic Search Index</span>
                </div>
                <div className="text-white/55 text-sm mt-0.5">
                  Local 384-d vector embeddings & typo-tolerant index
                </div>
              </div>
              <button
                type="button"
                onClick={async () => {
                  setReindexing(true);
                  try {
                    const res = await triggerReindex();
                    setReindexMsg(`Indexed ${res.indexedCount} tracks!`);
                    setTimeout(() => setReindexMsg(''), 4000);
                  } catch {
                    setReindexMsg('Failed to reindex');
                  } finally {
                    setReindexing(false);
                  }
                }}
                disabled={reindexing}
                className="bg-purple-600/30 hover:bg-purple-600/50 border border-purple-500/40 text-purple-200 px-4 py-2 rounded-xl text-sm font-semibold active:scale-[0.96] transition-all duration-150 ease-out flex items-center gap-1.5 disabled:opacity-50"
              >
                <Sparkles
                  size={14}
                  className={clsx(reindexing && 'animate-spin')}
                  aria-hidden="true"
                />
                {reindexing ? 'Indexing...' : 'Re-index Library'}
              </button>
            </div>
            {reindexMsg && (
              <div role="status" className="text-purple-300 text-xs mt-1">
                {reindexMsg}
              </div>
            )}
          </div>
        </div>
      )}

      {activeTab === 'about' && (
        <div className="flex flex-col items-center justify-center py-8 text-center">
          <div className="w-20 h-20 rounded-3xl bg-gradient-to-br from-brand-400 to-indigo-600 flex items-center justify-center shadow-glow mb-5">
            <div className="text-3xl font-black text-white tracking-tighter">Lu</div>
          </div>
          <h3 className="text-2xl font-bold text-white mb-1">Lucid Music</h3>
          <p className="text-brand-400 font-medium mb-6">Version 1.7.2</p>
          <div className="text-white/55 text-sm max-w-xs space-y-3">
            <p>
              A beautiful, modern, and open-source music streaming application built for educational purposes.
            </p>
            <p>Created by Lixar</p>
          </div>
        </div>
      )}
    </>
  );

  return (
    <ModalDialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title="Settings"
      description="Manage account, playback quality, downloads, and app info"
      variant="responsive-sheet"
      zIndexClassName="z-[150]"
      contentClassName="w-full lg:max-w-2xl bg-surface-50 border-t lg:border border-white/10 rounded-t-3xl lg:rounded-2xl shadow-2xl overflow-hidden flex flex-col mb-[calc(var(--player-height)+var(--nav-height))] lg:mb-0 max-h-[calc(85dvh-var(--player-height)-var(--nav-height))] lg:max-h-[85dvh]"
    >
      {/* Mobile Drag Handle */}
      <div className="flex justify-center pt-3 pb-1 flex-shrink-0 lg:hidden">
        <div className="w-10 h-1 rounded-full bg-white/20" />
      </div>

      {/* Header */}
      <div className="flex items-center justify-between px-5 pb-3 pt-1 lg:p-6 lg:border-b lg:border-white/10 flex-shrink-0">
        <h2 className="text-lg lg:text-xl font-bold text-white">Settings</h2>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close settings"
          className="w-9 h-9 flex items-center justify-center rounded-full bg-white/10 lg:bg-white/5 hover:bg-white/15 text-white/70 hover:text-white active:scale-[0.96] transition-all duration-150 ease-out"
        >
          <X size={18} aria-hidden="true" />
        </button>
      </div>

      {/* Mobile Tab Bar — horizontal pills */}
      <div
        role="tablist"
        aria-label="Settings sections"
        className="flex gap-2 px-5 pb-4 flex-shrink-0 overflow-x-auto no-scrollbar lg:hidden"
      >
        {tabs.map(({ id, icon: Icon, label }) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={activeTab === id}
            onClick={() => setActiveTab(id)}
            className={clsx(
              'flex items-center gap-2 px-4 py-2.5 rounded-full text-sm font-semibold whitespace-nowrap active:scale-[0.96] transition-all duration-150 ease-out flex-shrink-0',
              activeTab === id
                ? 'bg-brand-500 text-white shadow-glow-sm'
                : 'bg-white/10 text-white/70 border border-white/10 hover:text-white'
            )}
          >
            <Icon size={15} aria-hidden="true" />
            {label}
          </button>
        ))}
      </div>

      {/* Desktop split + content */}
      <div className="flex flex-1 min-h-0">
        {/* Desktop Sidebar */}
        <div
          role="tablist"
          aria-label="Settings sections"
          aria-orientation="vertical"
          className="hidden lg:block w-48 bg-black/20 p-4 space-y-2 border-r border-white/10 flex-shrink-0"
        >
          {tabs.map(({ id, icon: Icon, label }) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={activeTab === id}
              onClick={() => setActiveTab(id)}
              className={clsx(
                'w-full flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-medium transition-all',
                activeTab === id
                  ? 'bg-brand-500/20 text-brand-400'
                  : 'text-white/60 hover:bg-white/5 hover:text-white'
              )}
            >
              <Icon size={18} aria-hidden="true" />
              {label}
            </button>
          ))}
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto overscroll-contain px-5 pb-10 lg:p-6 min-h-0 no-scrollbar">
          {tabContent}
        </div>
      </div>
    </ModalDialog>
  );
}
