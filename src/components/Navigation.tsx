import React from 'react';
import { NavLink } from 'react-router-dom';
import { Home, Search, Library, Download, Activity, Music2, Disc3 } from 'lucide-react';
import { motion } from 'framer-motion';
import { clsx } from 'clsx';

const navItems = [
  { to: '/', icon: Home, label: 'Home' },
  { to: '/search', icon: Search, label: 'Search' },
  { to: '/library', icon: Library, label: 'Library' },
  { to: '/downloads', icon: Download, label: 'Downloads' },
  { to: '/tracker', icon: Activity, label: 'Tracker' },
];

export function Sidebar() {
  return (
    <aside className="glass-sidebar hidden lg:flex flex-col h-full">
      {/* Logo */}
      <div className="p-6 pb-4">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-gradient-brand flex items-center justify-center shadow-glow-sm">
            <Disc3 size={20} className="text-white" />
          </div>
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
                  'flex items-center gap-4 px-4 py-3 rounded-xl transition-all duration-200 cursor-pointer',
                  isActive
                    ? 'bg-brand-500/15 text-brand-300 border border-brand-500/20'
                    : 'text-white/50 hover:text-white hover:bg-white/5'
                )}
              >
                <Icon size={20} strokeWidth={isActive ? 2.5 : 2} />
                <span className={clsx('font-medium text-sm', isActive ? 'font-semibold' : '')}>{label}</span>
                {isActive && (
                  <motion.div
                    layoutId="nav-indicator"
                    className="ml-auto w-1.5 h-1.5 rounded-full bg-brand-400"
                  />
                )}
              </motion.div>
            )}
          </NavLink>
        ))}
      </nav>

      {/* Bottom branding */}
      <div className="p-5 border-t border-white/5">
        <div className="text-white/20 text-xs text-center">
          <Music2 size={12} className="inline mr-1" />
          Lucid v1.5.0 · Educational Use
        </div>
      </div>
    </aside>
  );
}

// Mobile bottom nav
export function BottomNav() {
  return (
    <nav className="glass-nav lg:hidden fixed bottom-[var(--player-height)] left-0 right-0 flex items-center justify-around px-4 py-2 z-30">
      {navItems.map(({ to, icon: Icon, label }) => (
        <NavLink key={to} to={to} end={to === '/'}>
          {({ isActive }) => (
            <div className={clsx('nav-item', isActive ? 'active' : '')}>
              <Icon size={22} strokeWidth={isActive ? 2.5 : 2} />
              <span className="text-[10px] font-medium">{label}</span>
            </div>
          )}
        </NavLink>
      ))}
    </nav>
  );
}
