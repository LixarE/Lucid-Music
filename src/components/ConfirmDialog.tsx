import React from 'react';
import { AlertTriangle, X } from 'lucide-react';
import { ModalDialog } from './ModalDialog';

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
    <ModalDialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!open) onCancel();
      }}
      title={title}
      description={message}
      zIndexClassName="z-[300]"
      contentClassName="w-full max-w-sm bg-[#1a1b2e] border border-white/10 rounded-2xl shadow-2xl overflow-hidden"
    >
      {/* Header */}
      <div className="flex items-start justify-between p-5 pb-3">
        <div className="flex items-center gap-3 min-w-0">
          <div
            className={`w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0 ${
              danger ? 'bg-red-500/15' : 'bg-brand-500/15'
            }`}
          >
            <AlertTriangle
              size={20}
              className={danger ? 'text-red-400' : 'text-brand-400'}
              aria-hidden="true"
            />
          </div>
          <h2 className="text-lg font-bold text-white leading-snug">{title}</h2>
        </div>
        <button
          type="button"
          onClick={onCancel}
          aria-label="Close confirmation dialog"
          className="w-9 h-9 flex items-center justify-center rounded-full bg-white/5 text-white/60 hover:bg-white/10 hover:text-white active:scale-[0.96] transition-all duration-150 ease-out flex-shrink-0"
        >
          <X size={16} aria-hidden="true" />
        </button>
      </div>

      {/* Message */}
      <div className="px-5 pb-5">
        <p className="text-white/70 text-sm leading-relaxed">{message}</p>
      </div>

      {/* Actions */}
      <div className="flex gap-2 px-5 pb-5">
        <button
          type="button"
          onClick={onCancel}
          className="flex-1 py-3 px-4 rounded-xl bg-white/10 border border-white/10 text-white/80 font-semibold text-sm hover:bg-white/15 hover:text-white active:scale-[0.96] transition-all duration-150 ease-out"
        >
          {cancelLabel}
        </button>
        <button
          type="button"
          onClick={onConfirm}
          className={`flex-1 py-3 px-4 rounded-xl font-semibold text-sm active:scale-[0.96] transition-all duration-150 ease-out ${
            danger
              ? 'bg-red-500 hover:bg-red-400 text-white shadow-lg shadow-red-500/20'
              : 'bg-brand-500 hover:bg-brand-400 text-white shadow-lg shadow-brand-500/20'
          }`}
        >
          {confirmLabel}
        </button>
      </div>
    </ModalDialog>
  );
}
