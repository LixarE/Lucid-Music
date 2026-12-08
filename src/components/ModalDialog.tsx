import React from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { AnimatePresence, motion } from 'framer-motion';
import { clsx } from 'clsx';

export interface ModalDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  children: React.ReactNode;
  contentClassName?: string;
  contentStyle?: React.CSSProperties;
  overlayClassName?: string;
  containerClassName?: string;
  zIndexClassName?: string;
  variant?: 'center' | 'responsive-sheet';
  disableOutsideClose?: boolean;
}

const EASE_OUT_EXPO = [0.22, 1, 0.36, 1] as const;

export function ModalDialog({
  open,
  onOpenChange,
  title,
  description,
  children,
  contentClassName,
  contentStyle,
  overlayClassName,
  containerClassName,
  zIndexClassName = 'z-[200]',
  variant = 'center',
  disableOutsideClose = false,
}: ModalDialogProps) {
  const isSheet = variant === 'responsive-sheet';

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen && disableOutsideClose) return;
        onOpenChange(nextOpen);
      }}
    >
      <AnimatePresence>
        {open && (
          <Dialog.Portal forceMount>
            <Dialog.Overlay asChild forceMount>
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.18, ease: 'easeOut' }}
                className={clsx(
                  'fixed inset-0 bg-black/75 backdrop-blur-md',
                  zIndexClassName,
                  overlayClassName
                )}
              />
            </Dialog.Overlay>

            <div
              className={clsx(
                'fixed inset-0 flex justify-center pointer-events-none',
                isSheet ? 'items-end lg:items-center p-0 lg:p-4' : 'items-center p-4',
                zIndexClassName,
                containerClassName
              )}
            >
              <Dialog.Content
                asChild
                forceMount
                onPointerDownOutside={(e) => {
                  if (disableOutsideClose) e.preventDefault();
                }}
                onInteractOutside={(e) => {
                  if (disableOutsideClose) e.preventDefault();
                }}
                onEscapeKeyDown={(e) => {
                  if (disableOutsideClose) e.preventDefault();
                }}
              >
                <motion.div
                  initial={
                    isSheet
                      ? { opacity: 0, y: 24, scale: 0.98 }
                      : { opacity: 0, scale: 0.98, y: 8 }
                  }
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={
                    isSheet
                      ? { opacity: 0, y: 20, scale: 0.98 }
                      : { opacity: 0, scale: 0.98, y: 6 }
                  }
                  transition={{
                    duration: 0.2,
                    ease: EASE_OUT_EXPO,
                  }}
                  style={contentStyle}
                  className={clsx(
                    'pointer-events-auto relative outline-none overscroll-contain',
                    contentClassName
                  )}
                >
                  <Dialog.Title className="sr-only">{title}</Dialog.Title>
                  <Dialog.Description className="sr-only">
                    {description || title}
                  </Dialog.Description>
                  {children}
                </motion.div>
              </Dialog.Content>
            </div>
          </Dialog.Portal>
        )}
      </AnimatePresence>
    </Dialog.Root>
  );
}
