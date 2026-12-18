import React, { useState, useCallback, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Search, X, Music, Disc, Users, ListMusic, Tv2, Clock, Music2 } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { searchAll, searchSongs, searchAlbums, searchArtists } from '@/api/jiosaavn';
import { searchYouTube, searchYouTubeMusic, type YouTubeChannelSummary, type YouTubePlaylistSummary } from '@/api/youtube';
import { searchYTMusic, type YTMusicSearchResult } from '@/api/ytmusic';
import { addToHistory, getSearchHistory, clearHistory } from '@/api/library';
import { SongCard, AlbumCard, ArtistCard, SkeletonCard, PlaylistCard } from '@/components/Cards';
import { clsx } from 'clsx';
import { useDebounce } from '@/hooks/useDebounce';
import { useScrollRestoration } from '@/hooks/useScrollRestoration';
import type { Album, Artist, Playlist, Song } from '@/types/media';

interface CombinedSearchResults {
  songs?: Song[];
  ytmusicSongs?: Song[];
  albums?: Album[];
  artists?: Artist[];
  playlists?: Playlist[];
  youtube?: {
    videos: Song[];
    channels: YouTubeChannelSummary[];
    playlists: YouTubePlaylistSummary[];
    musicSongs: Song[];
  };
  ytmusic?: YTMusicSearchResult;
}

const FILTERS = [
  { id: 'all', label: 'All', icon: Search },
  { id: 'songs', label: 'Songs', icon: Music },
  { id: 'albums', label: 'Albums', icon: Disc },
  { id: 'artists', label: 'Artists', icon: Users },
  { id: 'playlists', label: 'Playlists', icon: ListMusic },
  { id: 'youtube', label: 'YouTube', icon: Tv2 },
  { id: 'ytmusic', label: 'YT Music', icon: Music2 },
];

let globalSavedQuery = '';
let globalSavedFilter = 'all';

export function SearchPage() {
  const [query, setQuery] = useState(globalSavedQuery);
  const [filter, setFilter] = useState(globalSavedFilter);
  const scrollRef = useScrollRestoration('/search');

  const updateQuery = (q: string) => {
    globalSavedQuery = q;
    setQuery(q);
  };

  const updateFilter = (f: string) => {
    globalSavedFilter = f;
    setFilter(f);
  };

  const debouncedQuery = useDebounce(query, 280);
  const inputRef = useRef<HTMLInputElement>(null);

  const { data: results, isLoading } = useQuery({
    queryKey: ['search', debouncedQuery, filter],
    queryFn: async (): Promise<CombinedSearchResults | null> => {
      if (!debouncedQuery) return null;
      if (filter === 'all') {
        const [allRes, yt, ytMusic, ytmusicRes] = await Promise.all([
          searchAll(debouncedQuery).catch(() => ({ songs: [], albums: [], artists: [], playlists: [] })),
          searchYouTube(debouncedQuery).catch(() => ({ videos: [], channels: [], playlists: [] })),
          searchYouTubeMusic(debouncedQuery).catch(() => ({ songs: [] })),
          searchYTMusic(debouncedQuery, 'all').catch(() => ({ songs: [], albums: [], artists: [], playlists: [] })),
        ]);
        return {
          ...allRes,
          songs: allRes.songs || [],
          ytmusicSongs: ytmusicRes.songs || [],
          albums: [...(allRes.albums || []), ...(ytmusicRes.albums || [])],
          artists: [...(allRes.artists || []), ...(ytmusicRes.artists || [])],
          playlists: [...(allRes.playlists || []), ...(ytmusicRes.playlists || [])],
          youtube: { ...yt, musicSongs: ytMusic.songs },
          ytmusic: ytmusicRes,
        };
      }
      if (filter === 'ytmusic') {
        const data = await searchYTMusic(debouncedQuery, 'all');
        return {
          ytmusic: data,
          ytmusicSongs: data.songs || [],
        };
      }
      if (filter === 'youtube') {
        const [yt, ytMusic] = await Promise.all([
          searchYouTube(debouncedQuery).catch(() => ({ videos: [], channels: [], playlists: [] })),
          searchYouTubeMusic(debouncedQuery).catch(() => ({ songs: [] })),
        ]);
        return { youtube: { ...yt, musicSongs: ytMusic.songs } };
      }
      if (filter === 'songs') {
        const [saavn, ytm] = await Promise.all([
          searchSongs(debouncedQuery).catch(() => ({ songs: [] })),
          searchYTMusic(debouncedQuery, 'songs').catch(() => ({ songs: [], albums: [], artists: [], playlists: [] })),
        ]);
        return {
          songs: saavn.songs || [],
          ytmusicSongs: ytm.songs || [],
          ytmusic: ytm,
        };
      }
      if (filter === 'albums') {
        const [saavn, ytm] = await Promise.all([
          searchAlbums(debouncedQuery).catch(() => ({ albums: [] })),
          searchYTMusic(debouncedQuery, 'albums').catch(() => ({ songs: [], albums: [], artists: [], playlists: [] })),
        ]);
        return { albums: [...(saavn.albums || []), ...(ytm.albums || [])] };
      }
      if (filter === 'artists') {
        const [saavn, ytm] = await Promise.all([
          searchArtists(debouncedQuery).catch(() => ({ artists: [] })),
          searchYTMusic(debouncedQuery, 'artists').catch(() => ({ songs: [], albums: [], artists: [], playlists: [] })),
        ]);
        return { artists: [...(saavn.artists || []), ...(ytm.artists || [])] };
      }
      if (filter === 'playlists') {
        const [allRes, ytm] = await Promise.all([
          searchAll(debouncedQuery).catch(() => ({ playlists: [] })),
          searchYTMusic(debouncedQuery, 'playlists').catch(() => ({ songs: [], albums: [], artists: [], playlists: [] })),
        ]);
        return { playlists: [...(allRes.playlists || []), ...(ytm.playlists || [])] };
      }
      return searchAll(debouncedQuery);
    },
    enabled: !!debouncedQuery,
    staleTime: 5 * 60 * 1000,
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
    <motion.div ref={scrollRef} initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="h-full overflow-y-auto no-scrollbar">
      <div className="p-6 pb-8 max-w-5xl mx-auto">
        {/* Search Bar */}
        <div className="mb-6">
          <h1 className="text-2xl font-display font-bold text-white mb-4">Search</h1>
          <div className="relative">
            <Search size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-white/50" />
            <input
              ref={inputRef}
              type="text"
              aria-label="Search music"
              value={query}
              onChange={e => updateQuery(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Songs, artists, albums, YouTube..."
              className="input-glass pl-11 pr-10 text-base sm:text-sm"
            />
            {query && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => updateQuery('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 btn-icon w-7 h-7 text-white/60 hover:text-white"
              >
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
              onClick={() => updateFilter(id)}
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
                  type="button"
                  onClick={() => clearHistory().then(() => refetchHistory())}
                  className="text-xs text-white/60 hover:text-white transition-colors"
                >
                  Clear all
                </button>
              </div>
              <div className="flex flex-wrap gap-2">
                {history.map((q, i) => (
                  <button
                    key={i}
                    onClick={() => updateQuery(q)}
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
              {/* YT Music Results (when filter === 'ytmusic') */}
              {filter === 'ytmusic' && results.ytmusic && (results.ytmusic.songs?.length > 0 || results.ytmusic.albums?.length > 0 || results.ytmusic.artists?.length > 0 || results.ytmusic.playlists?.length > 0) && (
                <section className="space-y-6">
                  <h2 className="section-title flex items-center gap-2 mb-0 border-b border-white/5 pb-2">
                    <Music2 size={20} className="text-red-400" />
                    YouTube Music Results
                  </h2>

                  {results.ytmusic.songs?.length > 0 && (
                    <div>
                      <h3 className="text-base font-semibold text-white/80 mb-3 flex items-center gap-1.5">
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-red-500/15 text-red-400 text-xs font-bold tracking-wide">♪ YTM</span>
                        Songs
                      </h3>
                      <div className="space-y-1">
                        {results.ytmusic.songs.map((song: Song, idx: number) => (
                          <SongCard key={`ytm-s-${song.id}-${idx}`} song={song} queue={results.ytmusic?.songs} index={idx + 1} showIndex compact />
                        ))}
                      </div>
                    </div>
                  )}

                  {results.ytmusic.albums?.length > 0 && (
                    <div>
                      <h3 className="text-base font-semibold text-white/80 mb-3">Albums</h3>
                      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
                        {results.ytmusic.albums.map((album: Album) => (
                          <AlbumCard key={`ytm-a-${album.id}`} album={{ ...album, _route: `/ytmusic/album/${album.id}` }} />
                        ))}
                      </div>
                    </div>
                  )}

                  {results.ytmusic.artists?.length > 0 && (
                    <div>
                      <h3 className="text-base font-semibold text-white/80 mb-3">Artists</h3>
                      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3">
                        {results.ytmusic.artists.map((artist: Artist) => (
                          <ArtistCard key={`ytm-ar-${artist.id}`} artist={{ ...artist, _route: `/ytmusic/artist/${artist.id}` }} />
                        ))}
                      </div>
                    </div>
                  )}

                  {results.ytmusic.playlists?.length > 0 && (
                    <div>
                      <h3 className="text-base font-semibold text-white/80 mb-3">Playlists</h3>
                      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
                        {results.ytmusic.playlists.map((playlist: Playlist) => (
                          <PlaylistCard key={`ytm-p-${playlist.id}`} playlist={{ ...playlist, _route: `/ytmusic/playlist/${playlist.id}` }} />
                        ))}
                      </div>
                    </div>
                  )}
                </section>
              )}

              {/* Songs */}
              {(filter === 'all' || filter === 'songs') && ((results.songs?.length ?? 0) > 0 || (results.ytmusicSongs?.length ?? 0) > 0 || (results.ytmusic?.songs?.length ?? 0) > 0) && (() => {
                const jioSongs = results.songs || [];
                const ytSongs = (results.ytmusicSongs?.length ?? 0) > 0 ? (results.ytmusicSongs || []) : (results.ytmusic?.songs || []);
                return (
                  <section className="space-y-6">
                    <h2 className="section-title flex items-center gap-2 mb-0">
                      <Music size={20} className="text-brand-400" />
                      Songs
                    </h2>

                    {/* YouTube Music Section */}
                    {ytSongs.length > 0 && (
                      <div>
                        {jioSongs.length > 0 && (
                          <h3 className="text-base font-semibold text-white/90 mb-3 flex items-center gap-2">
                            <Music2 size={18} className="text-red-400" />
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-red-500/15 text-red-400 text-xs font-bold tracking-wide">
                              ♪ YTM
                            </span>
                            <span>YouTube Music</span>
                          </h3>
                        )}
                        <div className="space-y-1">
                          {ytSongs.map((song: Song, idx: number) => (
                            <SongCard
                              key={`ytm-song-${song.id}-${idx}`}
                              song={song}
                              queue={ytSongs}
                              index={idx + 1}
                              showIndex
                              compact
                            />
                          ))}
                        </div>
                      </div>
                    )}

                    {/* JioSaavn Songs */}
                    {jioSongs.length > 0 && (
                      <div className={ytSongs.length > 0 ? "pt-5 border-t border-white/5" : ""}>
                        {ytSongs.length > 0 && (
                          <h3 className="text-sm font-semibold text-white/70 mb-2.5 flex items-center gap-1.5">
                            <span className="inline-flex items-center px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-400 text-xs font-bold tracking-wide">
                              JioSaavn
                            </span>
                            Songs
                          </h3>
                        )}
                        <div className="space-y-1">
                          {jioSongs.map((song: Song, idx: number) => (
                            <SongCard key={`saavn-${song.id}-${idx}`} song={song} queue={jioSongs} index={idx + 1} showIndex compact />
                          ))}
                        </div>
                      </div>
                    )}
                  </section>
                );
              })()}

              {/* YouTube */}
              {(filter === 'all' || filter === 'youtube') && results.youtube && (
                <section className="space-y-8">
                  <h2 className="section-title flex items-center gap-2 mb-0 border-b border-white/5 pb-2">
                    <Tv2 size={20} className="text-red-400" />
                    YouTube Results
                  </h2>

                  {/* YouTube Music Songs */}
                  {results.youtube.musicSongs?.length > 0 && (
                    <div>
                      <h3 className="text-base font-semibold text-white/80 mb-3 flex items-center gap-1.5">
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-red-500/15 text-red-400 text-xs font-bold tracking-wide">▶ Music</span>
                        Songs
                      </h3>
                      <div className="space-y-1">
                        {results.youtube.musicSongs.map((song: Song, idx: number) => (
                          <SongCard key={`ytm-${song.id}-${idx}`} song={song} queue={results.youtube?.musicSongs} index={idx + 1} showIndex compact />
                        ))}
                      </div>
                    </div>
                  )}

                  {/* YouTube Channels */}
                  {results.youtube.channels?.length > 0 && (
                    <div>
                      <h3 className="text-base font-semibold text-white/80 mb-3">Channels</h3>
                      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3">
                        {results.youtube.channels.map((channel: YouTubeChannelSummary) => (
                          <ArtistCard key={channel.id} artist={channel} />
                        ))}
                      </div>
                    </div>
                  )}

                  {/* YouTube Playlists */}
                  {results.youtube.playlists?.length > 0 && (
                    <div>
                      <h3 className="text-base font-semibold text-white/80 mb-3">Playlists</h3>
                      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
                        {results.youtube.playlists.map((playlist: YouTubePlaylistSummary) => (
                          <PlaylistCard key={playlist.id} playlist={playlist} />
                        ))}
                      </div>
                    </div>
                  )}

                  {/* YouTube Videos */}
                  {results.youtube.videos?.length > 0 && (
                    <div>
                      <h3 className="text-base font-semibold text-white/80 mb-3">Videos</h3>
                      <div className="space-y-1">
                        {results.youtube.videos.map((video: Song, idx: number) => (
                          <SongCard key={video.id} song={video} queue={results.youtube?.videos} index={idx + 1} showIndex compact />
                        ))}
                      </div>
                    </div>
                  )}
                </section>
              )}

              {/* Albums */}
              {(filter === 'all' || filter === 'albums') && (results.albums?.length ?? 0) > 0 && (
                <section>
                  <h2 className="section-title">Albums</h2>
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
                    {results.albums?.map((album: Album) => (
                      <AlbumCard key={album.id} album={album} />
                    ))}
                  </div>
                </section>
              )}

              {/* Artists */}
              {(filter === 'all' || filter === 'artists') && (results.artists?.length ?? 0) > 0 && (
                <section>
                  <h2 className="section-title">Artists</h2>
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3">
                    {results.artists?.map((artist: Artist) => (
                      <ArtistCard key={artist.id} artist={artist} />
                    ))}
                  </div>
                </section>
              )}

              {/* Playlists */}
              {(filter === 'all' || filter === 'playlists') && (results.playlists?.length ?? 0) > 0 && (
                <section>
                  <h2 className="section-title">Playlists</h2>
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
                    {results.playlists?.map((playlist: Playlist) => (
                      <PlaylistCard key={playlist.id} playlist={playlist} />
                    ))}
                  </div>
                </section>
              )}

              {/* Empty */}
              {!results.songs?.length &&
                !results.ytmusicSongs?.length &&
                !results.albums?.length &&
                !results.artists?.length &&
                !results.playlists?.length &&
                !results.youtube?.videos?.length &&
                !results.youtube?.channels?.length &&
                !results.youtube?.playlists?.length &&
                !results.ytmusic?.songs?.length &&
                !results.ytmusic?.albums?.length &&
                !results.ytmusic?.artists?.length &&
                !results.ytmusic?.playlists?.length && (
                  <div className="text-center py-16 text-white/60">
                    <Search size={40} className="mx-auto mb-3 opacity-40" />
                    <p>No results for "{debouncedQuery}"</p>
                    <p className="text-sm mt-1">Try searching on YouTube or YT Music tab</p>
                  </div>
                )}
            </motion.div>
          )}
        </AnimatePresence>

        {/* Empty state */}
        {!debouncedQuery && (!history || history.length === 0) && (
          <div className="text-center py-16 text-white/60">
            <Search size={48} className="mx-auto mb-4 opacity-40" />
            <p className="text-lg font-medium">Search for music</p>
            <p className="text-sm mt-1">Find songs, artists, albums, and YouTube videos</p>
          </div>
        )}
      </div>
    </motion.div>
  );
}
