import { useCallback, useRef, useState } from 'react';
import type React from 'react';

export interface UseScrubBarOptions {
  value: number;
  step?: number;
  largeStep?: number;
  disabled?: boolean;
  onChange?: (ratio: number) => void;
  onCommit?: (ratio: number) => void;
}

export interface ScrubBarHandlers {
  onPointerDown: (e: React.PointerEvent<HTMLElement>) => void;
  onPointerMove: (e: React.PointerEvent<HTMLElement>) => void;
  onPointerUp: (e: React.PointerEvent<HTMLElement>) => void;
  onPointerCancel: (e: React.PointerEvent<HTMLElement>) => void;
  onLostPointerCapture: (e: React.PointerEvent<HTMLElement>) => void;
  onKeyDown: (e: React.KeyboardEvent<HTMLElement>) => void;
}

export interface UseScrubBarResult {
  trackRef: React.RefObject<HTMLDivElement | null>;
  isDragging: boolean;
  dragRatio: number;
  ratio: number;
  handlers: ScrubBarHandlers;
}

function clampRatio(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return Math.max(0, Math.min(1, v));
}

export function useScrubBar({
  value,
  step = 0.05,
  largeStep = 0.1,
  disabled = false,
  onChange,
  onCommit,
}: UseScrubBarOptions): UseScrubBarResult {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [dragRatio, setDragRatio] = useState(0);

  const isDraggingRef = useRef(false);
  const dragRatioRef = useRef(0);

  const getRatioFromClientX = useCallback((clientX: number): number | null => {
    const rect = trackRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return null;
    return clampRatio((clientX - rect.left) / rect.width);
  }, []);

  const onPointerDown = useCallback(
    (e: React.PointerEvent<HTMLElement>) => {
      if (disabled) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;

      const nextRatio = getRatioFromClientX(e.clientX);
      if (nextRatio === null) return;

      e.currentTarget.setPointerCapture(e.pointerId);
      isDraggingRef.current = true;
      dragRatioRef.current = nextRatio;
      setIsDragging(true);
      setDragRatio(nextRatio);
      onChange?.(nextRatio);
    },
    [disabled, getRatioFromClientX, onChange]
  );

  const onPointerMove = useCallback(
    (e: React.PointerEvent<HTMLElement>) => {
      if (!isDraggingRef.current || disabled) return;

      const nextRatio = getRatioFromClientX(e.clientX);
      if (nextRatio === null) return;

      dragRatioRef.current = nextRatio;
      setDragRatio(nextRatio);
      onChange?.(nextRatio);
    },
    [disabled, getRatioFromClientX, onChange]
  );

  const onPointerUp = useCallback(
    (e: React.PointerEvent<HTMLElement>) => {
      if (!isDraggingRef.current) return;

      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }

      const finalRatio = getRatioFromClientX(e.clientX) ?? dragRatioRef.current;
      isDraggingRef.current = false;
      dragRatioRef.current = finalRatio;
      setIsDragging(false);
      setDragRatio(finalRatio);

      if (!disabled) {
        onCommit?.(finalRatio);
      }
    },
    [disabled, getRatioFromClientX, onCommit]
  );

  const onPointerCancel = useCallback((e: React.PointerEvent<HTMLElement>) => {
    if (!isDraggingRef.current) return;

    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }

    isDraggingRef.current = false;
    setIsDragging(false);
  }, []);

  const onLostPointerCapture = useCallback(() => {
    if (!isDraggingRef.current) return;
    isDraggingRef.current = false;
    setIsDragging(false);
  }, []);

  const onKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLElement>) => {
      if (disabled) return;

      const current = clampRatio(value);
      let next: number | null = null;

      switch (e.key) {
        case 'ArrowLeft':
        case 'ArrowDown':
          next = clampRatio(current - step);
          break;
        case 'ArrowRight':
        case 'ArrowUp':
          next = clampRatio(current + step);
          break;
        case 'PageDown':
          next = clampRatio(current - largeStep);
          break;
        case 'PageUp':
          next = clampRatio(current + largeStep);
          break;
        case 'Home':
          next = 0;
          break;
        case 'End':
          next = 1;
          break;
        default:
          return;
      }

      e.preventDefault();
      e.stopPropagation();
      onChange?.(next);
      onCommit?.(next);
    },
    [disabled, largeStep, onChange, onCommit, step, value]
  );

  return {
    trackRef,
    isDragging,
    dragRatio,
    ratio: isDragging ? dragRatio : clampRatio(value),
    handlers: {
      onPointerDown,
      onPointerMove,
      onPointerUp,
      onPointerCancel,
      onLostPointerCapture,
      onKeyDown,
    },
  };
}
