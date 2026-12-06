import React from 'react';
import { NavLink } from 'react-router-dom';
import { Home, Search, Library, Download, Activity, Music2 } from 'lucide-react';
import { motion } from 'framer-motion';
import { clsx } from 'clsx';
import { useDownloadStore } from '@/store/downloadStore';

const navItems = [
  { to: '/', icon: Home, label: 'Home' },
  { to: '/search', icon: Search, label: 'Search' },
  { to: '/library', icon: Library, label: 'Library' },
  { to: '/downloads', icon: Download, label: 'Downloads' },
  { to: '/tracker', icon: Activity, label: 'Tracker' },
];

export function Sidebar() {
  const isDownloading = useDownloadStore(s => s.isDownloading);
  const queueLength = useDownloadStore(s => s.queue.length);
  const totalDownloads = (isDownloading ? 1 : 0) + queueLength;

  return (
    <aside className="glass-sidebar hidden lg:flex flex-col h-full">
      {/* Logo */}
      <div className="p-6 pb-4">
        <div className="flex items-center gap-3">
          <img src="./icon.png" alt="Lucid Logo" className="w-9 h-9 object-contain drop-shadow-[0_0_8px_rgba(61,94,255,0.4)]" />
          <div>
            <span className="font-display font-bold text-xl text-white">Lucid</span>
            <div className="text-white/30 text-xs">Music Streaming</div>
          </div>
        </div>
      </div>

      {/* Nav */}
      <nav className="flex-1 px-3 py-2 space-y-1">
        {navItems.map(({ to, icon: Icon, label }) => (
          <NavLink key={to} to={to} end={to === '/'}>
            {({ isActive }) => (
              <motion.div
                whileHover={{ x: 2 }}
                className={clsx(
                  'flex items-center gap-4 px-4 py-3 rounded-xl transition-all duration-200 cursor-pointer relative',
                  isActive
                    ? 'bg-brand-500/15 text-brand-300 border border-brand-500/20'
                    : 'text-white/50 hover:text-white hover:bg-white/5'
                )}
              >
                <div className="relative">
                  <Icon size={20} strokeWidth={isActive ? 2.5 : 2} />
                  {to === '/downloads' && totalDownloads > 0 && (
                    <span className="absolute -top-1 -right-1 w-2 h-2 rounded-full bg-brand-400 animate-ping" />
                  )}
                </div>
                <span className={clsx('font-medium text-sm', isActive ? 'font-semibold' : '')}>{label}</span>
                {to === '/downloads' && totalDownloads > 0 ? (
                  <span className="ml-auto text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-brand-500 text-black leading-none animate-pulse">
                    {totalDownloads}
                  </span>
                ) : isActive ? (
                  <motion.div
                    layoutId="nav-indicator"
                    className="ml-auto w-1.5 h-1.5 rounded-full bg-brand-400"
                  />
                ) : null}
              </motion.div>
            )}
          </NavLink>
        ))}
      </nav>

      {/* Bottom branding */}
      <div className="p-5 border-t border-white/5">
        <div className="text-white/20 text-xs text-center">
          <Music2 size={12} className="inline mr-1" />
          Lucid v4 · Educational Use
        </div>
      </div>
    </aside>
  );
}

// Mobile bottom nav
export function BottomNav() {
  const isDownloading = useDownloadStore(s => s.isDownloading);
  const queueLength = useDownloadStore(s => s.queue.length);
  const totalDownloads = (isDownloading ? 1 : 0) + queueLength;

  return (
    <nav className="glass-nav lg:hidden fixed bottom-0 left-0 right-0 flex items-center justify-around px-2 z-30"
         style={{ height: 'var(--nav-height)', paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}>
      {navItems.map(({ to, icon: Icon, label }) => (
        <NavLink key={to} to={to} end={to === '/'} className="flex-1">
          {({ isActive }) => (
            <div className={clsx(
              'flex flex-col items-center justify-center gap-1 py-2 mx-1 rounded-2xl transition-colors',
              isActive ? 'text-brand-400' : 'text-white/40'
            )}>
              <div className={clsx(
                'flex items-center justify-center w-10 h-8 rounded-xl transition-all relative',
                isActive ? 'bg-brand-500/15' : ''
              )}>
                <Icon size={21} strokeWidth={isActive ? 2.5 : 2} />
                {to === '/downloads' && totalDownloads > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 min-w-[15px] h-[15px] px-1 rounded-full bg-brand-500 text-black text-[9px] font-extrabold flex items-center justify-center leading-none shadow">
                    {totalDownloads}
                  </span>
                )}
              </div>
              <span className={clsx('text-[10px] font-semibold', isActive ? 'text-brand-400' : 'text-white/40')}>{label}</span>
            </div>
          )}
        </NavLink>
      ))}
    </nav>
  );
}
