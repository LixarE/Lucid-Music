import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { AlertTriangle, X } from 'lucide-react';

interface ConfirmDialogProps {
  isOpen: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  isOpen,
  title,
  message,
  confirmLabel = 'Delete',
  cancelLabel = 'Cancel',
  danger = true,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-[300] p-4"
          onClick={onCancel}
        >
          <motion.div
            initial={{ scale: 0.85, opacity: 0, y: 20 }}
            animate={{ scale: 1, opacity: 1, y: 0 }}
            exit={{ scale: 0.85, opacity: 0, y: 20 }}
            transition={{ type: 'spring', damping: 25, stiffness: 350 }}
            className="w-full max-w-sm bg-[#1a1b2e] border border-white/10 rounded-2xl shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="flex items-start justify-between p-5 pb-3">
              <div className="flex items-center gap-3">
                <div className={`w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0 ${danger ? 'bg-red-500/15' : 'bg-brand-500/15'}`}>
                  <AlertTriangle size={20} className={danger ? 'text-red-400' : 'text-brand-400'} />
                </div>
                <h2 className="text-lg font-bold text-white">{title}</h2>
              </div>
              <button
                onClick={onCancel}
                className="w-8 h-8 flex items-center justify-center rounded-full bg-white/5 text-white/50 hover:bg-white/10 hover:text-white transition-colors flex-shrink-0"
              >
                <X size={16} />
              </button>
            </div>

            {/* Message */}
            <div className="px-5 pb-5">
              <p className="text-white/60 text-sm leading-relaxed">{message}</p>
            </div>

            {/* Actions */}
            <div className="flex gap-2 px-5 pb-5">
              <button
                onClick={onCancel}
                className="flex-1 py-3 px-4 rounded-xl bg-white/8 border border-white/10 text-white/70 font-semibold text-sm hover:bg-white/12 hover:text-white active:scale-95 transition-all"
              >
                {cancelLabel}
              </button>
              <button
                onClick={() => { onConfirm(); }}
                className={`flex-1 py-3 px-4 rounded-xl font-semibold text-sm active:scale-95 transition-all ${
                  danger
                    ? 'bg-red-500 hover:bg-red-400 text-white shadow-lg shadow-red-500/20'
                    : 'bg-brand-500 hover:bg-brand-400 text-white shadow-lg shadow-brand-500/20'
                }`}
              >
                {confirmLabel}
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
