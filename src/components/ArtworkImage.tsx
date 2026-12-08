import React, { useMemo, useState } from 'react';
import { getImageProxyUrl } from '@/lib/apiConfig';
import { FALLBACK_ART } from '@/lib/imageUtils';

export { FALLBACK_ART };

const YOUTUBE_VIDEO_ID_RE = /^[a-zA-Z0-9_-]{11}$/;

export interface ArtworkImageProps {
  src?: string | null;
  fallbackId?: string;
  fallbackSrc?: string;
  alt: string;
  className?: string;
  referrerPolicy?: React.HTMLAttributeReferrerPolicy;
  loading?: 'eager' | 'lazy';
}

export function ArtworkImage({
  src,
  fallbackId,
  fallbackSrc,
  alt,
  className,
  referrerPolicy = 'no-referrer',
  loading = 'lazy',
}: ArtworkImageProps) {
  const cleanSrc = typeof src === 'string' ? src.trim() : '';
  const cleanFallbackSrc = typeof fallbackSrc === 'string' ? fallbackSrc.trim() : '';
  const sourceKey = `${cleanSrc}|${fallbackId ?? ''}|${cleanFallbackSrc}`;

  const [prevKey, setPrevKey] = useState(sourceKey);
  const [step, setStep] = useState(0);

  if (prevKey !== sourceKey) {
    setPrevKey(sourceKey);
    setStep(0);
  }

  const candidates = useMemo(() => {
    const list: string[] = [];
    const pushUnique = (url: string) => {
      if (url && !list.includes(url)) {
        list.push(url);
      }
    };

    if (cleanSrc) {
      pushUnique(cleanSrc);
    }

    if (fallbackId && YOUTUBE_VIDEO_ID_RE.test(fallbackId)) {
      pushUnique(`https://i.ytimg.com/vi/${fallbackId}/hqdefault.jpg`);
    }

    if (
      cleanSrc &&
      !cleanSrc.startsWith('data:') &&
      !cleanSrc.startsWith('blob:') &&
      !cleanSrc.includes('image-proxy')
    ) {
      pushUnique(getImageProxyUrl(cleanSrc, fallbackId));
    }

    if (cleanFallbackSrc) {
      pushUnique(cleanFallbackSrc);
    }

    pushUnique(FALLBACK_ART);
    return list;
  }, [cleanSrc, fallbackId, cleanFallbackSrc]);

  const currentSrc = candidates[Math.min(step, candidates.length - 1)] || FALLBACK_ART;

  const handleError = () => {
    setStep(prev => (prev < candidates.length - 1 ? prev + 1 : prev));
  };

  return (
    <img
      src={currentSrc}
      alt={alt}
      loading={loading}
      referrerPolicy={referrerPolicy}
      onError={handleError}
      className={className}
    />
  );
}
