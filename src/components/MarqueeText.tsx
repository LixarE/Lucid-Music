import React, { useRef, useEffect, useState, useCallback, useMemo } from 'react';
import { clsx } from 'clsx';
import { decodeHtml } from '@/utils/text';

interface MarqueeTextProps {
  text: string;
  className?: string;
  speed?: number; // pixels per second (default: 28)
  delay?: number; // pause at ends in milliseconds (default: 1800)
}

function getPrefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function MarqueeText({
  text,
  className,
  speed = 28,
  delay = 1800,
}: MarqueeTextProps) {
  const displayText = useMemo(() => decodeHtml(text), [text]);
  const containerRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLSpanElement>(null);

  const [isOverflowing, setIsOverflowing] = useState(false);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(getPrefersReducedMotion);
  const [maskStyle, setMaskStyle] = useState<React.CSSProperties>({});

  // Interaction refs to avoid state re-renders during animation
  const isInteractingRef = useRef(false);
  const didDragRef = useRef(false);
  const startXRef = useRef(0);
  const startScrollLeftRef = useRef(0);
  const resumeTimeoutRef = useRef<number | null>(null);

  // Animation state refs
  const currentScrollRef = useRef(0);
  const directionRef = useRef<'forward' | 'backward'>('forward');
  const pauseUntilRef = useRef<number>(0);
  const animationFrameRef = useRef<number | null>(null);
  const lastTimeRef = useRef<number>(0);

  // Listen to prefers-reduced-motion changes
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }
    const mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    const handleChange = (event: MediaQueryListEvent) => {
      setPrefersReducedMotion(event.matches);
    };
    setPrefersReducedMotion(mediaQuery.matches);
    mediaQuery.addEventListener('change', handleChange);
    return () => {
      mediaQuery.removeEventListener('change', handleChange);
    };
  }, []);

  // Update mask based on current scroll position
  const updateMask = useCallback((scrollLeft: number, maxScroll: number) => {
    if (maxScroll <= 0) {
      setMaskStyle({});
      return;
    }

    const fadeWidth = Math.min(24, Math.max(12, maxScroll / 4));
    const atStart = scrollLeft <= 3;
    const atEnd = scrollLeft >= maxScroll - 3;

    let mask = '';
    if (atStart) {
      mask = `linear-gradient(to right, black 0%, black calc(100% - ${fadeWidth}px), transparent 100%)`;
    } else if (atEnd) {
      mask = `linear-gradient(to right, transparent 0%, black ${fadeWidth}px, black 100%)`;
    } else {
      mask = `linear-gradient(to right, transparent 0%, black ${fadeWidth}px, black calc(100% - ${fadeWidth}px), transparent 100%)`;
    }

    setMaskStyle({
      maskImage: mask,
      WebkitMaskImage: mask,
    });
  }, []);

  // Check overflow and setup measurements
  useEffect(() => {
    const checkOverflow = () => {
      const container = containerRef.current;
      const content = contentRef.current;
      if (!container || !content) return;

      const overflowing = content.scrollWidth > container.clientWidth + 2;
      setIsOverflowing(overflowing);

      if (!overflowing) {
        container.scrollLeft = 0;
        currentScrollRef.current = 0;
        setMaskStyle({});
      } else {
        const maxScroll = content.scrollWidth - container.clientWidth;
        updateMask(container.scrollLeft, maxScroll);
      }
    };

    checkOverflow();

    const container = containerRef.current;
    if (!container) return;

    const resizeObserver = new ResizeObserver(() => {
      checkOverflow();
    });

    resizeObserver.observe(container);
    return () => {
      resizeObserver.disconnect();
    };
  }, [displayText, updateMask]);

  // Main animation loop (skipped when user prefers reduced motion)
  useEffect(() => {
    const container = containerRef.current;
    const content = contentRef.current;

    if (!isOverflowing || prefersReducedMotion) {
      if (animationFrameRef.current) cancelAnimationFrame(animationFrameRef.current);
      if (resumeTimeoutRef.current) clearTimeout(resumeTimeoutRef.current);
      if (container && content && prefersReducedMotion) {
        container.scrollLeft = 0;
        currentScrollRef.current = 0;
        const maxScroll = Math.max(0, content.scrollWidth - container.clientWidth);
        updateMask(0, maxScroll);
      }
      return;
    }

    if (!container || !content) return;

    // Reset to start on text change
    container.scrollLeft = 0;
    currentScrollRef.current = 0;
    directionRef.current = 'forward';
    pauseUntilRef.current = performance.now() + delay;
    lastTimeRef.current = performance.now();

    const animate = (now: number) => {
      const delta = (now - lastTimeRef.current) / 1000;
      lastTimeRef.current = now;

      if (!isInteractingRef.current && container && content) {
        const maxScroll = Math.max(0, content.scrollWidth - container.clientWidth);

        if (maxScroll > 0) {
          if (now >= pauseUntilRef.current) {
            const step = speed * Math.min(delta, 0.1); // cap delta to prevent jumps

            if (directionRef.current === 'forward') {
              currentScrollRef.current += step;
              if (currentScrollRef.current >= maxScroll) {
                currentScrollRef.current = maxScroll;
                directionRef.current = 'backward';
                pauseUntilRef.current = now + delay;
              }
            } else {
              currentScrollRef.current -= step;
              if (currentScrollRef.current <= 0) {
                currentScrollRef.current = 0;
                directionRef.current = 'forward';
                pauseUntilRef.current = now + delay;
              }
            }

            container.scrollLeft = currentScrollRef.current;
            updateMask(container.scrollLeft, maxScroll);
          }
        }
      }

      animationFrameRef.current = requestAnimationFrame(animate);
    };

    animationFrameRef.current = requestAnimationFrame(animate);

    return () => {
      if (animationFrameRef.current) cancelAnimationFrame(animationFrameRef.current);
      if (resumeTimeoutRef.current) clearTimeout(resumeTimeoutRef.current);
    };
  }, [isOverflowing, prefersReducedMotion, displayText, speed, delay, updateMask]);

  // Schedule auto-scroll resume after user stops manual dragging/scrolling
  const scheduleResume = useCallback(() => {
    if (resumeTimeoutRef.current) clearTimeout(resumeTimeoutRef.current);

    resumeTimeoutRef.current = window.setTimeout(() => {
      const container = containerRef.current;
      const content = contentRef.current;
      if (container && content) {
        const maxScroll = Math.max(0, content.scrollWidth - container.clientWidth);
        currentScrollRef.current = container.scrollLeft;

        // Pick direction based on current scroll position
        if (currentScrollRef.current >= maxScroll - 5) {
          directionRef.current = 'backward';
          pauseUntilRef.current = performance.now() + 1000;
        } else if (currentScrollRef.current <= 5) {
          directionRef.current = 'forward';
          pauseUntilRef.current = performance.now() + 1000;
        } else {
          pauseUntilRef.current = performance.now() + 500;
        }
        lastTimeRef.current = performance.now();
      }
      isInteractingRef.current = false;
      didDragRef.current = false;
    }, 2200);
  }, []);

  // Manual Touch handlers
  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (!isOverflowing) return;
    isInteractingRef.current = true;
    didDragRef.current = false;
    startXRef.current = e.touches[0].clientX;
    const container = containerRef.current;
    if (container) startScrollLeftRef.current = container.scrollLeft;
    if (resumeTimeoutRef.current) clearTimeout(resumeTimeoutRef.current);
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (!isOverflowing) return;
    const container = containerRef.current;
    const content = contentRef.current;
    if (!container || !content) return;

    const currentX = e.touches[0].clientX;
    const diff = currentX - startXRef.current;

    if (Math.abs(diff) > 4) {
      didDragRef.current = true;
    }

    container.scrollLeft = startScrollLeftRef.current - diff;
    currentScrollRef.current = container.scrollLeft;
    const maxScroll = Math.max(0, content.scrollWidth - container.clientWidth);
    updateMask(container.scrollLeft, maxScroll);
  };

  const handleTouchEnd = () => {
    if (!isOverflowing) return;
    scheduleResume();
  };

  // Manual Mouse Drag handlers (for Desktop click & drag)
  const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!isOverflowing) return;
    isInteractingRef.current = true;
    didDragRef.current = false;
    startXRef.current = e.clientX;
    const container = containerRef.current;
    if (container) startScrollLeftRef.current = container.scrollLeft;
    if (resumeTimeoutRef.current) clearTimeout(resumeTimeoutRef.current);

    const onMouseMove = (moveEvent: MouseEvent) => {
      const containerEl = containerRef.current;
      const contentEl = contentRef.current;
      if (!containerEl || !contentEl) return;

      const diff = moveEvent.clientX - startXRef.current;
      if (Math.abs(diff) > 4) {
        didDragRef.current = true;
      }

      containerEl.scrollLeft = startScrollLeftRef.current - diff;
      currentScrollRef.current = containerEl.scrollLeft;
      const maxScroll = Math.max(0, contentEl.scrollWidth - containerEl.clientWidth);
      updateMask(containerEl.scrollLeft, maxScroll);
    };

    const onMouseUp = () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      scheduleResume();
    };

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
  };

  // Manual wheel scroll handler (trackpads / horizontal scroll wheels)
  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (!isOverflowing) return;
    const container = containerRef.current;
    const content = contentRef.current;
    if (!container || !content) return;

    const delta = e.deltaX !== 0 ? e.deltaX : e.deltaY;
    container.scrollLeft += delta;
    currentScrollRef.current = container.scrollLeft;
    const maxScroll = Math.max(0, content.scrollWidth - container.clientWidth);
    updateMask(container.scrollLeft, maxScroll);

    isInteractingRef.current = true;
    scheduleResume();
  };

  const handleClick = (e: React.MouseEvent) => {
    // If the user performed a horizontal drag, prevent triggering parent button clicks (like opening full player)
    if (didDragRef.current) {
      e.stopPropagation();
      e.preventDefault();
      didDragRef.current = false;
    }
  };

  return (
    <div
      ref={containerRef}
      style={{
        ...maskStyle,
        scrollbarWidth: 'none',
        msOverflowStyle: 'none',
      }}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      onMouseDown={handleMouseDown}
      onWheel={handleWheel}
      onClickCapture={handleClick}
      className={clsx(
        'w-full overflow-x-auto no-scrollbar whitespace-nowrap select-none touch-pan-x [&::-webkit-scrollbar]:hidden [&::-webkit-scrollbar]:w-0 [&::-webkit-scrollbar]:h-0',
        isOverflowing ? 'cursor-grab active:cursor-grabbing' : 'cursor-inherit'
      )}
    >
      <span
        ref={contentRef}
        className={clsx('inline-block', className)}
      >
        {displayText}
      </span>
    </div>
  );
}
