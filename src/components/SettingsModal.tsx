import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, User, Settings, Info, LogOut, ChevronDown, Sparkles } from 'lucide-react';
import { useSettingsStore } from '@/store/settingsStore';
import { triggerReindex } from '@/api/hybridSearch';
import { auth } from '@/lib/firebase';
import { 
  signInWithEmailAndPassword, 
  createUserWithEmailAndPassword, 
  signOut,
  onAuthStateChanged
} from 'firebase/auth';
import type { User as FirebaseUser } from 'firebase/auth';
import clsx from 'clsx';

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
    streamingQuality, downloadQuality, autoplay, downloadLocation,
    setStreamingQuality, setDownloadQuality, setAutoplay, setDownloadLocation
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
      setLocationSuccess('Saved successfully!');
      setTimeout(() => setLocationSuccess(''), 3000);
    } catch (err: any) {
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
    } catch (err: any) {
      setError(err.message || 'Authentication failed');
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

  if (!isOpen) return null;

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
                  <div className="text-white font-semibold text-base truncate">{user.email?.split('@')[0]}</div>
                  <div className="text-white/40 text-sm truncate">{user.email}</div>
                </div>
              </div>
              {/* Logout */}
              <button
                onClick={handleLogout}
                className="w-full flex items-center justify-center gap-3 py-4 px-6 rounded-2xl bg-red-500/10 border border-red-500/20 text-red-400 font-semibold text-base active:scale-95 transition-transform"
              >
                <LogOut size={20} />
                Log Out
              </button>
            </div>
          ) : (
            <form onSubmit={handleAuth} className="space-y-4">
              <div className="text-center mb-4">
                <h4 className="text-white font-semibold text-lg">{isLogin ? 'Welcome Back' : 'Create Account'}</h4>
                <p className="text-white/40 text-sm mt-1">{isLogin ? 'Login to sync your library' : 'Sign up to get started'}</p>
              </div>
              
              {error && (
                <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/20 text-red-400 text-sm">
                  {error}
                </div>
              )}
              
              <div>
                <label className="block text-xs font-semibold text-white/50 mb-2 uppercase tracking-wider">Email</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full bg-black/40 border border-white/10 rounded-xl px-4 py-4 text-white text-base focus:outline-none focus:border-brand-500 transition-colors"
                  placeholder="you@example.com"
                  autoComplete="email"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-white/50 mb-2 uppercase tracking-wider">Password</label>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full bg-black/40 border border-white/10 rounded-xl px-4 py-4 text-white text-base focus:outline-none focus:border-brand-500 transition-colors"
                  placeholder="••••••••"
                  autoComplete="current-password"
                />
              </div>
              
              <button
                type="submit"
                disabled={loading}
                className="btn-primary w-full py-4 text-base font-semibold mt-2 active:scale-95 transition-transform"
              >
                {loading ? 'Processing...' : (isLogin ? 'Login' : 'Sign Up')}
              </button>
              
              <div className="text-center pt-2">
                <button
                  type="button"
                  onClick={() => { setIsLogin(!isLogin); setError(''); }}
                  className="text-brand-400 text-sm py-2 px-4"
                >
                  {isLogin ? "Don't have an account? Sign up" : 'Already have an account? Login'}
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
              <label className="block text-sm font-semibold text-white mb-3">Streaming Quality</label>
              <div className="grid grid-cols-3 gap-2">
                {(['320kbps', '160kbps', '96kbps'] as const).map(q => (
                  <button
                    key={q}
                    onClick={() => setStreamingQuality(q)}
                    className={clsx(
                      'py-3 px-2 rounded-xl text-sm font-semibold transition-all active:scale-95',
                      streamingQuality === q
                        ? 'bg-brand-500 text-white shadow-glow-sm'
                        : 'bg-black/40 text-white/60'
                    )}
                  >
                    {q.replace('kbps', '\nkbps')}
                  </button>
                ))}
              </div>
            </div>
            
            {/* Download Quality */}
            <div>
              <label className="block text-sm font-semibold text-white mb-3">Download Quality</label>
              <div className="grid grid-cols-3 gap-2">
                {(['320kbps', '160kbps', '96kbps'] as const).map(q => (
                  <button
                    key={q}
                    onClick={() => setDownloadQuality(q)}
                    className={clsx(
                      'py-3 px-2 rounded-xl text-sm font-semibold transition-all active:scale-95',
                      downloadQuality === q
                        ? 'bg-brand-500 text-white shadow-glow-sm'
                        : 'bg-black/40 text-white/60'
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
              <label className="block text-sm font-semibold text-white mb-2">Download Location</label>
              <div className="text-white/40 text-xs mb-3">Absolute path on your device (e.g. C:\Music)</div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={localDownloadLocation}
                  onChange={(e) => setLocalDownloadLocation(e.target.value)}
                  placeholder="Leave empty for default"
                  className="flex-1 bg-black/40 border border-white/10 rounded-xl px-4 py-2 text-white text-sm focus:outline-none focus:border-brand-500 transition-colors"
                />
                <button
                  onClick={handleSaveLocation}
                  disabled={savingLocation}
                  className="bg-brand-500 hover:bg-brand-400 text-white px-4 py-2 rounded-xl text-sm font-semibold transition-colors disabled:opacity-50"
                >
                  {savingLocation ? '...' : 'Save'}
                </button>
              </div>
              {locationError && <div className="text-red-400 text-xs mt-2">{locationError}</div>}
              {locationSuccess && <div className="text-green-400 text-xs mt-2">{locationSuccess}</div>}
            </div>

            <div className="h-px bg-white/10" />

            {/* Auto Play Toggle */}
            <div className="flex items-center justify-between gap-4">
              <div className="flex-1">
                <div className="text-white font-semibold">Auto Play</div>
                <div className="text-white/40 text-sm mt-0.5">Keep playing similar songs when queue ends</div>
              </div>
              <button
                onClick={() => setAutoplay(!autoplay)}
                className={clsx(
                  'w-14 h-7 rounded-full transition-colors relative flex-shrink-0',
                  autoplay ? 'bg-brand-500' : 'bg-white/20'
                )}
                aria-label={`Auto play: ${autoplay ? 'on' : 'off'}`}
              >
                <div className={clsx(
                  'w-5 h-5 rounded-full bg-white absolute top-1 transition-all shadow-sm',
                  autoplay ? 'left-8' : 'left-1'
                )} />
              </button>
            </div>

            <div className="h-px bg-white/10" />

            {/* Smart Hybrid Search Indexing */}
            <div className="flex items-center justify-between gap-4">
              <div className="flex-1">
                <div className="text-white font-semibold flex items-center gap-2">
                  <Sparkles size={16} className="text-purple-400" />
                  Hybrid Semantic Search Index
                </div>
                <div className="text-white/40 text-sm mt-0.5">
                  Local 384-d vector embeddings & typo-tolerant index
                </div>
              </div>
              <button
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
                className="bg-purple-600/30 hover:bg-purple-600/50 border border-purple-500/40 text-purple-200 px-4 py-2 rounded-xl text-sm font-semibold transition-all flex items-center gap-1.5 disabled:opacity-50"
              >
                <Sparkles size={14} className={clsx(reindexing && 'animate-spin')} />
                {reindexing ? 'Indexing...' : 'Re-index Library'}
              </button>
            </div>
            {reindexMsg && <div className="text-purple-300 text-xs mt-1">{reindexMsg}</div>}
          </div>
        </div>
      )}

      {activeTab === 'about' && (
        <div className="flex flex-col items-center justify-center py-8 text-center">
          <div className="w-20 h-20 rounded-3xl bg-gradient-to-br from-brand-400 to-indigo-600 flex items-center justify-center shadow-glow mb-5">
            <div className="text-3xl font-black text-white tracking-tighter">Lu</div>
          </div>
          <h3 className="text-2xl font-bold text-white mb-1">Lucid Music</h3>
          <p className="text-brand-400 font-medium mb-6">Version 1.7.1</p>
          <div className="text-white/40 text-sm max-w-xs space-y-3">
            <p>A beautiful, modern, and open-source music streaming application built for educational purposes.</p>
            <p>Created by Lixar</p>
          </div>
        </div>
      )}
    </>
  );

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-[150] flex items-end lg:items-center justify-center">
        {/* Backdrop */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="absolute inset-0 bg-black/60 backdrop-blur-sm"
          onClick={onClose}
        />

        {/* ── Desktop Modal (centered) ── */}
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 20 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 20 }}
          className="relative w-full max-w-2xl bg-surface-50 border border-white/10 rounded-2xl shadow-2xl overflow-hidden hidden lg:flex flex-col max-h-[85vh]"
        >
          {/* Header */}
          <div className="flex items-center justify-between p-6 border-b border-white/5">
            <h2 className="text-xl font-bold text-white">Settings</h2>
            <button onClick={onClose} className="btn-icon text-white/50 hover:text-white">
              <X size={20} />
            </button>
          </div>

          <div className="flex flex-1 min-h-0">
            {/* Sidebar */}
            <div className="w-48 bg-black/20 p-4 space-y-2 border-r border-white/5 flex-shrink-0">
              {tabs.map(({ id, icon: Icon, label }) => (
                <button
                  key={id}
                  onClick={() => setActiveTab(id)}
                  className={clsx(
                    'w-full flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-medium transition-all',
                    activeTab === id ? 'bg-brand-500/20 text-brand-400' : 'text-white/60 hover:bg-white/5 hover:text-white'
                  )}
                >
                  <Icon size={18} />
                  {label}
                </button>
              ))}
            </div>

            {/* Content */}
            <div className="flex-1 p-6 overflow-y-auto no-scrollbar">
              {tabContent}
            </div>
          </div>
        </motion.div>

        {/* ── Mobile Bottom Sheet ── */}
        <motion.div
          initial={{ y: '100%' }}
          animate={{ y: 0 }}
          exit={{ y: '100%' }}
          transition={{ type: 'spring', damping: 30, stiffness: 300 }}
          className="relative w-full bg-surface-50 border-t border-white/10 rounded-t-3xl shadow-2xl lg:hidden flex flex-col"
          style={{
            marginBottom: 'calc(var(--player-height) + var(--nav-height))',
            maxHeight: 'calc(85vh - var(--player-height) - var(--nav-height))',
          }}
        >
          {/* Drag Handle */}
          <div className="flex justify-center pt-3 pb-1 flex-shrink-0">
            <div className="w-10 h-1 rounded-full bg-white/20" />
          </div>

          {/* Mobile Header */}
          <div className="flex items-center justify-between px-5 pb-3 pt-1 flex-shrink-0">
            <h2 className="text-lg font-bold text-white">Settings</h2>
            <button
              onClick={onClose}
              className="w-9 h-9 flex items-center justify-center rounded-full bg-white/10 text-white/70 active:bg-white/20 transition-colors"
            >
              <X size={18} />
            </button>
          </div>

          {/* Mobile Tab Bar — horizontal pills */}
          <div className="flex gap-2 px-5 pb-4 flex-shrink-0 overflow-x-auto no-scrollbar">
            {tabs.map(({ id, icon: Icon, label }) => (
              <button
                key={id}
                onClick={() => setActiveTab(id)}
                className={clsx(
                  'flex items-center gap-2 px-4 py-2.5 rounded-full text-sm font-semibold whitespace-nowrap transition-all flex-shrink-0 active:scale-95',
                  activeTab === id
                    ? 'bg-brand-500 text-white shadow-glow-sm'
                    : 'bg-white/8 text-white/60 border border-white/10'
                )}
              >
                <Icon size={15} />
                {label}
              </button>
            ))}
          </div>

          {/* Mobile Content */}
          <div className="flex-1 overflow-y-auto px-5 pb-10 min-h-0 no-scrollbar">
            {tabContent}
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
