import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Timer, Clock, Music2, X, Plus, Minus, Check } from 'lucide-react';
import { useTimerStore, formatTimerDisplay } from '@/store/timerStore';
import { clsx } from 'clsx';

const PRESETS = [5, 10, 15, 30, 45, 60];

export function SleepTimerModal() {
  const {
    isActive,
    remainingSeconds,
    durationMinutes,
    stopAtEndOfTrack,
    showTimerModal,
    setShowTimerModal,
    setTimer,
    setEndOfTrackTimer,
    addMinutes,
    clearTimer,
  } = useTimerStore();

  const [customMinutes, setCustomMinutes] = useState(20);

  if (!showTimerModal) return null;

  return (
    <AnimatePresence>
      <div
        className="fixed inset-0 z-[300] flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-in fade-in duration-200"
        onClick={() => setShowTimerModal(false)}
      >
        <motion.div
          initial={{ scale: 0.92, opacity: 0, y: 10 }}
          animate={{ scale: 1, opacity: 1, y: 0 }}
          exit={{ scale: 0.92, opacity: 0, y: 10 }}
          transition={{ duration: 0.2, ease: 'easeOut' }}
          className="relative w-full max-w-sm bg-surface-1/95 border border-white/10 rounded-3xl p-5 sm:p-6 shadow-2xl flex flex-col max-h-[82dvh] overflow-y-auto no-scrollbar mb-10 sm:mb-0"
          style={{
            paddingBottom: 'max(1.5rem, calc(env(safe-area-inset-bottom, 0px) + 1.25rem))',
          }}
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div className="flex items-center justify-between pb-4 border-b border-white/8">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-brand-500/15 border border-brand-500/20 text-brand-400 flex items-center justify-center">
                <Timer size={20} />
              </div>
              <div>
                <h3 className="text-white font-bold text-lg leading-tight">Sleep Timer</h3>
                <p className="text-white/40 text-xs mt-0.5">Stops playback automatically</p>
              </div>
            </div>
            <button
              onClick={() => setShowTimerModal(false)}
              className="w-8 h-8 rounded-full bg-white/5 hover:bg-white/10 active:bg-white/20 text-white/50 hover:text-white flex items-center justify-center transition-colors"
              aria-label="Close"
            >
              <X size={18} />
            </button>
          </div>

          {/* Active Timer Card */}
          {isActive && (
            <div className="mt-4 p-4 rounded-2xl bg-brand-500/10 border border-brand-500/30 text-center">
              <div className="flex items-center justify-center gap-2 text-brand-400 text-xs font-semibold uppercase tracking-wider mb-1">
                <Clock size={14} className="animate-pulse" />
                <span>Timer Active</span>
              </div>
              <div className="text-4xl font-black text-white font-mono tracking-tight my-1">
                {formatTimerDisplay(remainingSeconds, stopAtEndOfTrack)}
              </div>
              <p className="text-white/50 text-xs">
                {stopAtEndOfTrack ? 'Will stop when this track ends' : 'Playback will pause when time runs out'}
              </p>

              <div className="flex items-center justify-center gap-2 mt-4 pt-3 border-t border-brand-500/20">
                {!stopAtEndOfTrack && (
                  <>
                    <button
                      onClick={() => addMinutes(5)}
                      className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 text-white text-xs font-semibold active:scale-95 transition-all"
                    >
                      +5m
                    </button>
                    <button
                      onClick={() => addMinutes(15)}
                      className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 text-white text-xs font-semibold active:scale-95 transition-all"
                    >
                      +15m
                    </button>
                  </>
                )}
                <button
                  onClick={() => clearTimer()}
                  className="px-3 py-1.5 rounded-xl bg-red-500/20 hover:bg-red-500/30 text-red-300 text-xs font-semibold active:scale-95 transition-all"
                >
                  Turn Off
                </button>
              </div>
            </div>
          )}

          {/* Presets Grid */}
          <div className="mt-5">
            <span className="text-white/40 text-xs font-semibold uppercase tracking-wider block mb-2.5">
              Select Duration
            </span>
            <div className="grid grid-cols-3 gap-2">
              {PRESETS.map((mins) => {
                const isCurrent = isActive && !stopAtEndOfTrack && durationMinutes === mins;
                return (
                  <button
                    key={mins}
                    onClick={() => setTimer(mins)}
                    className={clsx(
                      'py-3 px-2 rounded-2xl border text-sm font-bold flex flex-col items-center justify-center gap-0.5 active:scale-95 transition-all',
                      isCurrent
                        ? 'bg-brand-500 text-black border-brand-400 shadow-glow-sm'
                        : 'bg-white/5 hover:bg-white/10 border-white/8 text-white'
                    )}
                  >
                    <span>{mins}</span>
                    <span className={clsx('text-[10px]', isCurrent ? 'text-black/70 font-semibold' : 'text-white/40')}>
                      minutes
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* End of Track Option */}
          <div className="mt-3">
            <button
              onClick={() => setEndOfTrackTimer()}
              className={clsx(
                'w-full p-3.5 rounded-2xl border flex items-center justify-between active:scale-95 transition-all',
                isActive && stopAtEndOfTrack
                  ? 'bg-brand-500 text-black border-brand-400 shadow-glow-sm'
                  : 'bg-white/5 hover:bg-white/10 border-white/8 text-white'
              )}
            >
              <div className="flex items-center gap-3">
                <Music2 size={18} className={isActive && stopAtEndOfTrack ? 'text-black' : 'text-brand-400'} />
                <div className="text-left">
                  <div className="text-sm font-bold">End of current track</div>
                  <div className={clsx('text-xs', isActive && stopAtEndOfTrack ? 'text-black/70' : 'text-white/40')}>
                    Pauses when song finishes
                  </div>
                </div>
              </div>
              {isActive && stopAtEndOfTrack && <Check size={18} className="text-black font-bold" />}
            </button>
          </div>

          {/* Custom Time Stepper */}
          <div className="mt-4 pt-4 border-t border-white/8">
            <span className="text-white/40 text-xs font-semibold uppercase tracking-wider block mb-2.5">
              Custom Duration
            </span>
            <div className="flex items-center gap-2">
              <div className="flex items-center bg-white/5 border border-white/10 rounded-2xl p-1 flex-1 justify-between">
                <button
                  onClick={() => setCustomMinutes(Math.max(1, customMinutes - 5))}
                  className="w-10 h-10 rounded-xl bg-white/5 hover:bg-white/10 active:bg-white/20 text-white flex items-center justify-center transition-colors"
                  aria-label="Decrease minutes"
                >
                  <Minus size={16} />
                </button>
                <div className="flex items-baseline gap-1 font-mono">
                  <span className="text-xl font-black text-white">{customMinutes}</span>
                  <span className="text-xs text-white/50">min</span>
                </div>
                <button
                  onClick={() => setCustomMinutes(Math.min(180, customMinutes + 5))}
                  className="w-10 h-10 rounded-xl bg-white/5 hover:bg-white/10 active:bg-white/20 text-white flex items-center justify-center transition-colors"
                  aria-label="Increase minutes"
                >
                  <Plus size={16} />
                </button>
              </div>
              <button
                onClick={() => setTimer(customMinutes)}
                className="px-5 py-3 rounded-2xl bg-brand-500 hover:bg-brand-400 active:scale-95 text-black font-bold text-sm shadow-glow-sm transition-all flex items-center justify-center"
              >
                Set
              </button>
            </div>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
