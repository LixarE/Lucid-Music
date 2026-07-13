import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, User, Settings, Info, LogOut } from 'lucide-react';
import { useSettingsStore } from '@/store/settingsStore';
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
    streamingQuality, downloadQuality, autoplay,
    setStreamingQuality, setDownloadQuality, setAutoplay
  } = useSettingsStore();

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
    });
    return () => unsubscribe();
  }, []);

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

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="absolute inset-0 bg-black/60 backdrop-blur-sm"
          onClick={onClose}
        />
        
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 20 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 20 }}
          className="relative w-full max-w-2xl bg-surface-50 border border-white/10 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[85vh]"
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
              <button
                onClick={() => setActiveTab('account')}
                className={clsx(
                  'w-full flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-medium transition-all',
                  activeTab === 'account' ? 'bg-brand-500/20 text-brand-400' : 'text-white/60 hover:bg-white/5 hover:text-white'
                )}
              >
                <User size={18} />
                Account
              </button>
              <button
                onClick={() => setActiveTab('player')}
                className={clsx(
                  'w-full flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-medium transition-all',
                  activeTab === 'player' ? 'bg-brand-500/20 text-brand-400' : 'text-white/60 hover:bg-white/5 hover:text-white'
                )}
              >
                <Settings size={18} />
                Player
              </button>
              <button
                onClick={() => setActiveTab('about')}
                className={clsx(
                  'w-full flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-medium transition-all',
                  activeTab === 'about' ? 'bg-brand-500/20 text-brand-400' : 'text-white/60 hover:bg-white/5 hover:text-white'
                )}
              >
                <Info size={18} />
                About
              </button>
            </div>

            {/* Content */}
            <div className="flex-1 p-6 overflow-y-auto">
              {activeTab === 'account' && (
                <div className="space-y-6">
                  <h3 className="text-lg font-semibold text-white mb-4">Account Details</h3>
                  
                  {user ? (
                    <div className="bg-white/5 rounded-xl p-6 border border-white/10 space-y-4">
                      <div className="flex items-center gap-4">
                        <div className="w-16 h-16 rounded-full bg-brand-500/20 flex items-center justify-center text-brand-400 text-2xl font-bold">
                          {user.email?.[0].toUpperCase() || 'U'}
                        </div>
                        <div>
                          <div className="text-white font-medium text-lg">{user.email?.split('@')[0]}</div>
                          <div className="text-white/50 text-sm">{user.email}</div>
                        </div>
                      </div>
                      <button onClick={handleLogout} className="btn-secondary w-full text-red-400 hover:bg-red-400/10 hover:border-red-400/20">
                        <LogOut size={16} className="mr-2" />
                        Log Out
                      </button>
                    </div>
                  ) : (
                    <form onSubmit={handleAuth} className="bg-white/5 rounded-xl p-6 border border-white/10 space-y-4">
                      <div className="text-center mb-6">
                        <h4 className="text-white font-medium text-lg">{isLogin ? 'Welcome Back' : 'Create Account'}</h4>
                        <p className="text-white/40 text-sm">{isLogin ? 'Login to sync your library' : 'Sign up to get started'}</p>
                      </div>
                      
                      {error && (
                        <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/20 text-red-400 text-sm">
                          {error}
                        </div>
                      )}
                      
                      <div className="space-y-4">
                        <div>
                          <label className="block text-xs font-medium text-white/60 mb-1.5 uppercase tracking-wider">Email</label>
                          <input
                            type="email"
                            required
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            className="w-full bg-black/40 border border-white/10 rounded-xl px-4 py-3 text-white focus:outline-none focus:border-brand-500 transition-colors"
                            placeholder="you@example.com"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-white/60 mb-1.5 uppercase tracking-wider">Password</label>
                          <input
                            type="password"
                            required
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            className="w-full bg-black/40 border border-white/10 rounded-xl px-4 py-3 text-white focus:outline-none focus:border-brand-500 transition-colors"
                            placeholder="••••••••"
                          />
                        </div>
                      </div>
                      
                      <button type="submit" disabled={loading} className="btn-primary w-full py-3 mt-2">
                        {loading ? 'Processing...' : (isLogin ? 'Login' : 'Sign Up')}
                      </button>
                      
                      <div className="text-center mt-4">
                        <button
                          type="button"
                          onClick={() => { setIsLogin(!isLogin); setError(''); }}
                          className="text-brand-400 text-sm hover:underline"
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
                  <h3 className="text-lg font-semibold text-white mb-4">Playback Settings</h3>
                  
                  <div className="space-y-6 bg-white/5 rounded-xl p-6 border border-white/10">
                    {/* Streaming Quality */}
                    <div>
                      <label className="block text-sm font-medium text-white mb-2">Streaming Quality</label>
                      <div className="grid grid-cols-3 gap-2">
                        {(['320kbps', '160kbps', '96kbps'] as const).map(q => (
                          <button
                            key={q}
                            onClick={() => setStreamingQuality(q)}
                            className={clsx(
                              'py-2 px-3 rounded-lg text-sm font-medium transition-all',
                              streamingQuality === q ? 'bg-brand-500 text-white' : 'bg-black/40 text-white/60 hover:bg-white/10'
                            )}
                          >
                            {q.replace('kbps', ' kbps')}
                          </button>
                        ))}
                      </div>
                    </div>
                    
                    {/* Download Quality */}
                    <div>
                      <label className="block text-sm font-medium text-white mb-2">Download Quality</label>
                      <div className="grid grid-cols-3 gap-2">
                        {(['320kbps', '160kbps', '96kbps'] as const).map(q => (
                          <button
                            key={q}
                            onClick={() => setDownloadQuality(q)}
                            className={clsx(
                              'py-2 px-3 rounded-lg text-sm font-medium transition-all',
                              downloadQuality === q ? 'bg-brand-500 text-white' : 'bg-black/40 text-white/60 hover:bg-white/10'
                            )}
                          >
                            {q.replace('kbps', ' kbps')}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="h-px bg-white/10" />

                    {/* Toggles */}
                    <div className="flex items-center justify-between">
                      <div>
                        <div className="text-white font-medium">Auto Play</div>
                        <div className="text-white/40 text-sm">Keep playing similar songs when queue ends</div>
                      </div>
                      <button
                        onClick={() => setAutoplay(!autoplay)}
                        className={clsx(
                          'w-12 h-6 rounded-full transition-colors relative',
                          autoplay ? 'bg-brand-500' : 'bg-white/20'
                        )}
                      >
                        <div className={clsx(
                          'w-4 h-4 rounded-full bg-white absolute top-1 transition-all',
                          autoplay ? 'left-7' : 'left-1'
                        )} />
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {activeTab === 'about' && (
                <div className="space-y-6">
                  <div className="flex flex-col items-center justify-center py-10">
                    <div className="w-24 h-24 rounded-3xl bg-gradient-to-br from-brand-400 to-indigo-600 flex items-center justify-center shadow-glow mb-6">
                      <div className="text-4xl font-black text-white tracking-tighter">Lu</div>
                    </div>
                    <h3 className="text-2xl font-bold text-white mb-1">Lucid Music</h3>
                    <p className="text-brand-400 font-medium mb-6">Version 1.5.0</p>
                    
                    <div className="text-center text-white/50 text-sm max-w-sm">
                      <p className="mb-4">
                        A beautiful, modern, and open-source music streaming application built for educational purposes.
                      </p>
                      <p>
                        Powered by JioSaavn & YouTube APIs.<br/>
                        Built with React, Vite & Tailwind CSS.
                      </p>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
