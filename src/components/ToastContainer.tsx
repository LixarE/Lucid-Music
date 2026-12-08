import React from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { CheckCircle2, AlertCircle, Info } from 'lucide-react';
import { clsx } from 'clsx';
import { useToastStore, type ToastVariant } from '@/store/toastStore';

const VARIANT_STYLES: Record<ToastVariant, string> = {
  info: 'bg-surface-200/95 border-white/15 text-white',
  success: 'bg-surface-200/95 border-emerald-400/35 text-emerald-100',
  error: 'bg-surface-200/95 border-red-400/35 text-red-100',
};

function ToastIcon({ variant }: { variant: ToastVariant }) {
  if (variant === 'success') {
    return <CheckCircle2 size={15} className="text-emerald-400 shrink-0" aria-hidden="true" />;
  }
  if (variant === 'error') {
    return <AlertCircle size={15} className="text-red-400 shrink-0" aria-hidden="true" />;
  }
  return <Info size={15} className="text-brand-400 shrink-0" aria-hidden="true" />;
}

export function ToastContainer() {
  const toasts = useToastStore(s => s.toasts);

  return (
    <div
      role="status"
      aria-live="polite"
      aria-atomic="true"
      className="fixed left-1/2 -translate-x-1/2 bottom-[calc(var(--player-height)+var(--nav-height)+env(safe-area-inset-bottom,0px)+0.75rem)] lg:bottom-[calc(var(--player-height)+1rem)] z-[300] pointer-events-none flex flex-col items-center gap-2 px-4 w-full max-w-md"
    >
      <AnimatePresence mode="popLayout">
        {toasts.map(toast => (
          <motion.div
            key={toast.id}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 6 }}
            transition={{ duration: 0.2 }}
            className={clsx(
              'flex items-center gap-2 px-4 py-2 rounded-full border backdrop-blur-md shadow-glass text-xs font-medium',
              VARIANT_STYLES[toast.variant]
            )}
          >
            <ToastIcon variant={toast.variant} />
            <span>{toast.message}</span>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}
