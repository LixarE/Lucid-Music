import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';

const scrollCache = new Map<string, number>();

export function useScrollRestoration(customKey?: string) {
  const location = useLocation();
  const key = customKey || location.pathname;
  const elementRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = elementRef.current;
    if (!el) return;

    // Restore scroll position after mount and brief render frame
    const saved = scrollCache.get(key);
    if (saved !== undefined && saved > 0) {
      // Try immediate and next animation frame for dynamic content
      el.scrollTop = saved;
      const raf = requestAnimationFrame(() => {
        if (el) el.scrollTop = saved;
      });
      return () => cancelAnimationFrame(raf);
    }
  }, [key]);

  useEffect(() => {
    const el = elementRef.current;
    if (!el) return;

    const handleScroll = () => {
      if (el) {
        scrollCache.set(key, el.scrollTop);
      }
    };

    el.addEventListener('scroll', handleScroll, { passive: true });
    return () => {
      if (el) {
        scrollCache.set(key, el.scrollTop);
        el.removeEventListener('scroll', handleScroll);
      }
    };
  }, [key]);

  return elementRef;
}
