import React, { useState, useCallback, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Search, X, Music, Disc, Users, ListMusic, Tv2, Clock } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { searchAll, searchSongs } from '@/api/jiosaavn';
import { searchYouTube } from '@/api/youtube';
import { addToHistory, getSearchHistory, clearHistory } from '@/api/library';
import { SongCard, AlbumCard, ArtistCard, SkeletonCard, PlaylistCard } from '@/components/Cards';
import { usePlayerStore } from '@/store/playerStore';
import { clsx } from 'clsx';
import { useDebounce } from '@/hooks/useDebounce';

const FILTERS = [
  { id: 'all', label: 'All', icon: Search },
  { id: 'songs', label: 'Songs', icon: Music },
  { id: 'albums', label: 'Albums', icon: Disc },
  { id: 'artists', label: 'Artists', icon: Users },
  { id: 'playlists', label: 'Playlists', icon: ListMusic },
  { id: 'youtube', label: 'YouTube', icon: Tv2 },
];

export function SearchPage() {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');
  const playSong = usePlayerStore(s => s.playSong);
  const debouncedQuery = useDebounce(query, 400);
  const inputRef = useRef<HTMLInputElement>(null);

  const { data: results, isLoading } = useQuery({
    queryKey: ['search', debouncedQuery, filter],
    queryFn: async (): Promise<any> => {
      if (!debouncedQuery) return null;
      if (filter === 'youtube') return { youtube: await searchYouTube(debouncedQuery) };
      if (filter === 'songs') return { songs: (await searchSongs(debouncedQuery)).songs };
      return searchAll(debouncedQuery);
    },
    enabled: !!debouncedQuery,
    staleTime: 2 * 60 * 1000,
  });

  const { data: history, refetch: refetchHistory } = useQuery({
    queryKey: ['history'],
    queryFn: getSearchHistory,
    enabled: !debouncedQuery,
  });

  const handleSearch = useCallback(async (q: string) => {
    if (q.trim()) await addToHistory(q.trim());
  }, []);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && query.trim()) handleSearch(query);
  };

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="h-full overflow-y-auto no-scrollbar">
      <div className="p-6 pb-8 max-w-5xl mx-auto">
        {/* Search Bar */}
        <div className="mb-6">
          <h1 className="text-2xl font-display font-bold text-white mb-4">Search</h1>
          <div className="relative">
            <Search size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-white/30" />
            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={e => setQuery(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Songs, artists, albums, YouTube..."
              className="input-glass pl-11 pr-10"
            />
            {query && (
              <button onClick={() => setQuery('')} className="absolute right-3 top-1/2 -translate-y-1/2 btn-icon w-7 h-7 text-white/30">
                <X size={14} />
              </button>
            )}
          </div>
        </div>

        {/* Filter chips */}
        <div className="flex gap-2 flex-wrap mb-6 overflow-x-auto pb-2 no-scrollbar">
          {FILTERS.map(({ id, label, icon: Icon }) => (
            <motion.button
              key={id}
              whileTap={{ scale: 0.95 }}
              onClick={() => setFilter(id)}
              className={clsx(
                'flex items-center gap-1.5 px-4 py-1.5 rounded-full text-sm font-medium transition-all',
                filter === id
                  ? 'bg-brand-500 text-white shadow-glow-sm'
                  : 'glass text-white/50 hover:text-white'
              )}
            >
              <Icon size={14} />
              {label}
            </motion.button>
          ))}
        </div>

        {/* Search History */}
        <AnimatePresence>
          {!debouncedQuery && history && history.length > 0 && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="mb-6">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-sm font-semibold text-white/60 flex items-center gap-2">
                  <Clock size={14} />
                  Recent searches
                </h3>
                <button
                  onClick={() => clearHistory().then(() => refetchHistory())}
                  className="text-xs text-white/30 hover:text-white/60 transition-colors"
                >
                  Clear all
                </button>
              </div>
              <div className="flex flex-wrap gap-2">
                {history.map((q, i) => (
                  <button
                    key={i}
                    onClick={() => setQuery(q)}
                    className="glass text-white/60 text-sm px-3 py-1.5 rounded-full hover:text-white transition-colors"
                  >
                    {q}
                  </button>
                ))}
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Loading */}
        {isLoading && (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
            {Array.from({ length: 8 }).map((_, i) => <SkeletonCard key={i} />)}
          </div>
        )}

        {/* Results */}
        <AnimatePresence>
          {results && !isLoading && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-8">
              {/* Songs */}
              {(filter === 'all' || filter === 'songs') && (results.songs?.length > 0) && (
                <section>
                  <h2 className="section-title">Songs</h2>
                  <div className="space-y-1">
                    {results.songs.map((song: any, idx: number) => (
                      <SongCard key={song.id} song={song} queue={results.songs} index={idx + 1} showIndex compact />
                    ))}
                  </div>
                </section>
              )}

              {/* YouTube */}
              {(filter === 'all' || filter === 'youtube') && results.youtube && (
                <section className="space-y-8">
                  <h2 className="section-title flex items-center gap-2 mb-0 border-b border-white/5 pb-2">
                    <Tv2 size={20} className="text-red-400" />
                    YouTube Results
                  </h2>

                  {/* YouTube Channels */}
                  {results.youtube.channels?.length > 0 && (
                    <div>
                      <h3 className="text-lg font-semibold text-white/80 mb-4">Channels</h3>
                      <div className="flex flex-wrap gap-2">
                        {results.youtube.channels.map((channel: any) => (
                          <ArtistCard key={channel.id} artist={channel} />
                        ))}
                      </div>
                    </div>
                  )}

                  {/* YouTube Playlists */}
                  {results.youtube.playlists?.length > 0 && (
                    <div>
                      <h3 className="text-lg font-semibold text-white/80 mb-4">Playlists</h3>
                      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
                        {results.youtube.playlists.map((playlist: any) => (
                          <PlaylistCard key={playlist.id} playlist={playlist} />
                        ))}
                      </div>
                    </div>
                  )}

                  {/* YouTube Videos */}
                  {results.youtube.videos?.length > 0 && (
                    <div>
                      <h3 className="text-lg font-semibold text-white/80 mb-4">Videos</h3>
                      <div className="space-y-1">
                        {results.youtube.videos.map((video: any, idx: number) => (
                          <SongCard key={video.id} song={video} queue={results.youtube.videos} index={idx + 1} showIndex compact />
                        ))}
                      </div>
                    </div>
                  )}
                </section>
              )}

              {/* Albums */}
              {(filter === 'all' || filter === 'albums') && results.albums?.length > 0 && (
                <section>
                  <h2 className="section-title">Albums</h2>
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
                    {results.albums.map((album: any) => (
                      <AlbumCard key={album.id} album={album} />
                    ))}
                  </div>
                </section>
              )}

              {/* Artists */}
              {(filter === 'all' || filter === 'artists') && results.artists?.length > 0 && (
                <section>
                  <h2 className="section-title">Artists</h2>
                  <div className="flex flex-wrap gap-2">
                    {results.artists.map((artist: any) => (
                      <ArtistCard key={artist.id} artist={artist} />
                    ))}
                  </div>
                </section>
              )}

              {/* Playlists */}
              {(filter === 'all' || filter === 'playlists') && results.playlists?.length > 0 && (
                <section>
                  <h2 className="section-title">Playlists</h2>
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
                    {results.playlists.map((playlist: any) => (
                      <PlaylistCard key={playlist.id} playlist={playlist} />
                    ))}
                  </div>
                </section>
              )}

              {/* Empty */}
              {!results.songs?.length && !results.albums?.length && !results.artists?.length && !results.youtube?.videos?.length && !results.youtube?.channels?.length && !results.youtube?.playlists?.length && (
                <div className="text-center py-16 text-white/30">
                  <Search size={40} className="mx-auto mb-3 opacity-30" />
                  <p>No results for "{debouncedQuery}"</p>
                  <p className="text-sm mt-1">Try searching on YouTube tab</p>
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>

        {/* Empty state */}
        {!debouncedQuery && (!history || history.length === 0) && (
          <div className="text-center py-16 text-white/25">
            <Search size={48} className="mx-auto mb-4 opacity-30" />
            <p className="text-lg font-medium">Search for music</p>
            <p className="text-sm mt-1">Find songs, artists, albums, and YouTube videos</p>
          </div>
        )}
      </div>
    </motion.div>
  );
}
