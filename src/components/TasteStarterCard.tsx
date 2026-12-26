import React, { useMemo, useState } from 'react';
import { Sparkles, Check, Search, X } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { clsx } from 'clsx';
import { searchArtists } from '@/api/jiosaavn';
import { searchYTMusic } from '@/api/ytmusic';
import { useDebounce } from '@/hooks/useDebounce';
import {
  STARTER_ARTIST_SUGGESTIONS,
  clearStarterArtists,
  saveStarterArtists,
} from '@/lib/tasteProfile';
import type { TasteArtistSeed } from '@/types/media';

interface TasteStarterCardProps {
  initialSelected: TasteArtistSeed[];
  onSaved: () => void;
  onDismiss?: () => void;
}

const TARGET_PICKS = 3;

export function TasteStarterCard({ initialSelected, onSaved, onDismiss }: TasteStarterCardProps) {
  const [selected, setSelected] = useState<TasteArtistSeed[]>(initialSelected);
  const [query, setQuery] = useState('');
  const debouncedQuery = useDebounce(query.trim(), 250);

  const { data: searchResults, isFetching } = useQuery({
    queryKey: ['taste-starter-artist-search', debouncedQuery],
    queryFn: async (): Promise<TasteArtistSeed[]> => {
      const [saavnRes, ytmRes] = await Promise.all([
        searchArtists(debouncedQuery).catch(() => ({ artists: [] })),
        searchYTMusic(debouncedQuery, 'artists').catch(() => ({ songs: [], albums: [], artists: [], playlists: [] })),
      ]);

      const merged: TasteArtistSeed[] = [];
      const seen = new Set<string>();
      for (const a of [...(ytmRes.artists || []), ...(saavnRes.artists || [])]) {
        const name = (a.name || '').trim();
        const key = name.toLowerCase();
        if (!name || seen.has(key)) continue;
        seen.add(key);
        merged.push({
          id: a.id,
          name,
          source: a.source || (a.id?.startsWith('UC') ? 'ytmusic' : 'jiosaavn'),
        });
        if (merged.length >= 12) break;
      }
      return merged;
    },
    enabled: debouncedQuery.length >= 2,
    staleTime: 5 * 60 * 1000,
  });

  const displayOptions = useMemo(() => {
    const base = debouncedQuery.length >= 2 ? searchResults || [] : STARTER_ARTIST_SUGGESTIONS;
    const seen = new Set<string>();
    const combined: TasteArtistSeed[] = [];

    for (const item of [...selected, ...base]) {
      const key = item.name.trim().toLowerCase();
      if (!key || seen.has(key)) continue;
      seen.add(key);
      combined.push(item);
    }
    return combined;
  }, [debouncedQuery, searchResults, selected]);

  const selectedKeys = useMemo(
    () => new Set(selected.map(a => a.name.trim().toLowerCase())),
    [selected]
  );

  const toggleArtist = (artist: TasteArtistSeed) => {
    const key = artist.name.trim().toLowerCase();
    setSelected(prev => {
      if (prev.some(item => item.name.trim().toLowerCase() === key)) {
        return prev.filter(item => item.name.trim().toLowerCase() !== key);
      }
      if (prev.length >= 6) {
        return [...prev.slice(1), artist];
      }
      return [...prev, artist];
    });
  };

  const handleSave = () => {
    if (selected.length === 0) return;
    saveStarterArtists(selected);
    onSaved();
  };

  const handleClear = () => {
    setSelected([]);
    clearStarterArtists();
    onSaved();
  };

  return (
    <section
      aria-label="Personalize your taste"
      className="mb-10 rounded-2xl border border-brand-500/25 bg-gradient-to-br from-brand-500/15 via-surface-100/90 to-purple-500/10 p-5 sm:p-6 shadow-glass"
    >
      <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-xl bg-brand-500/25 flex items-center justify-center flex-shrink-0 mt-0.5">
            <Sparkles size={18} className="text-brand-300" />
          </div>
          <div>
            <h2 className="font-display font-bold text-lg text-white">
              Pick {TARGET_PICKS} artists you like
            </h2>
            <p className="text-xs text-white/65 mt-0.5">
              Personalize your Daily Mix and language charts immediately — no waiting for listen history.
            </p>
          </div>
        </div>
        {onDismiss && (
          <button
            type="button"
            aria-label="Close taste picker"
            onClick={onDismiss}
            className="btn-icon w-8 h-8 text-white/60 hover:text-white"
          >
            <X size={16} />
          </button>
        )}
      </div>

      {/* Quick search input */}
      <div className="relative mb-4 max-w-md">
        <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-white/50 pointer-events-none" />
        <input
          type="text"
          aria-label="Search artists to add"
          value={query}
          onChange={e => setQuery(e.target.value)}
          placeholder="Search any artist (or tap picks below)..."
          className="input-glass py-2 pl-9 pr-9 text-base sm:text-sm"
        />
        {query && (
          <button
            type="button"
            aria-label="Clear artist search"
            onClick={() => setQuery('')}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-white/55 hover:text-white p-1"
          >
            <X size={14} />
          </button>
        )}
      </div>

      {/* Artist chips */}
      <div className="flex flex-wrap gap-2 mb-5">
        {displayOptions.map(artist => {
          const isChosen = selectedKeys.has(artist.name.trim().toLowerCase());
          return (
            <button
              key={artist.id || artist.name}
              type="button"
              aria-pressed={isChosen}
              onClick={() => toggleArtist(artist)}
              className={clsx(
                'inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-medium transition-all active:scale-[0.96] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400',
                isChosen
                  ? 'bg-brand-500 text-white shadow-glow-sm'
                  : 'bg-white/5 border border-white/10 text-white/75 hover:text-white hover:bg-white/10'
              )}
            >
              {isChosen && <Check size={13} aria-hidden="true" />}
              <span>{artist.name}</span>
            </button>
          );
        })}
        {isFetching && (
          <span className="text-xs text-white/55 self-center px-2">Searching artists...</span>
        )}
      </div>

      {/* Footer actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="text-xs text-white/60 tabular-nums">
          {selected.length} / {TARGET_PICKS}+ selected
        </span>
        <div className="flex items-center gap-2">
          {(selected.length > 0 || initialSelected.length > 0) && (
            <button
              type="button"
              onClick={handleClear}
              className="btn-ghost text-xs px-3 py-1.5 text-white/65 hover:text-white"
            >
              Clear picks
            </button>
          )}
          <button
            type="button"
            onClick={handleSave}
            disabled={selected.length === 0}
            className="btn-primary text-xs px-4 py-2 disabled:opacity-45"
          >
            <Sparkles size={14} aria-hidden="true" />
            <span>Personalize Charts</span>
          </button>
        </div>
      </div>
    </section>
  );
}
