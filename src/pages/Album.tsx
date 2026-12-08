import React from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { getAlbum } from '@/api/jiosaavn';
import { SongCard, SkeletonCard } from '@/components/Cards';
import { FALLBACK_ART } from '@/components/ArtworkImage';
import { ArrowLeft, Play, Clock, Heart, Download, Check } from 'lucide-react';
import { usePlayerStore } from '@/store/playerStore';
import { useLibraryStore } from '@/store/libraryStore';
import { useDownloadStore } from '@/store/downloadStore';
import { motion } from 'framer-motion';
import { decodeHtml } from '@/utils/text';

export function AlbumPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const playSong = usePlayerStore(s => s.playSong);
  const { isAlbumSaved, saveAlbumAction, unsaveAlbumAction } = useLibraryStore();
  const { addToQueue, downloadedIds, currentSong: downloadingSong, queue: downloadQueue, isDownloading } = useDownloadStore();
  const isSaved = id ? isAlbumSaved(id) : false;

  const { data: album, isLoading } = useQuery({
    queryKey: ['album', id],
    queryFn: () => getAlbum(id!),
    enabled: !!id,
  });

  const handlePlayAll = () => {
    if (album?.songs && album.songs.length > 0) {
      playSong(album.songs[0], album.songs);
    }
  };

  if (isLoading) {
    return (
      <div className="p-6">
        <div className="h-48 skeleton rounded-xl mb-6" />
        <div className="space-y-2">
          {Array.from({ length: 5 }).map((_, i) => (
            <SkeletonCard key={i} />
          ))}
        </div>
      </div>
    );
  }

  if (!album) return null;

  const artistName = decodeHtml(album.artist || album.songs?.[0]?.artist || '');
  const songs = album.songs || [];
  const allDownloaded = songs.length > 0 && songs.every(s => downloadedIds.has(s.id));
  const isAlbumDownloading = isDownloading && songs.some(s => downloadingSong?.id === s.id || downloadQueue.some(q => q.id === s.id));

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="h-full overflow-y-auto pb-24 no-scrollbar">
      {/* Header */}
      <div className="relative min-h-[24rem] md:min-h-[20rem] flex flex-col justify-end p-6 bg-gradient-to-t from-surface-0 to-transparent pt-24">
        <div 
          className="absolute inset-0 z-[-1] opacity-20 bg-cover bg-center blur-2xl" 
          style={{ backgroundImage: `url("${album.coverArt || FALLBACK_ART}")` }} 
        />
        
        <button
          type="button"
          aria-label="Go back"
          onClick={() => navigate(-1)} 
          className="absolute top-6 left-6 btn-icon bg-black/20 hover:bg-black/40 text-white w-10 h-10 rounded-full z-10"
        >
          <ArrowLeft size={20} />
        </button>

        <div className="flex flex-col md:flex-row gap-6 items-center md:items-end w-full text-center md:text-left z-10 relative">
          <img 
            src={album.coverArt || FALLBACK_ART} 
            alt={decodeHtml(album.name) || 'Album cover'} 
            className="w-40 h-40 md:w-52 md:h-52 rounded-xl shadow-2xl object-cover" 
          />
          <div className="flex-1">
            <h4 className="text-xs font-bold text-white/70 uppercase tracking-widest mb-2">Album</h4>
            <h1 className="text-3xl md:text-5xl font-display font-bold text-white mb-3 line-clamp-2">
              {decodeHtml(album.name)}
            </h1>
            <div className="flex items-center gap-3 text-white/60 text-sm justify-center md:justify-start">
              {artistName && <span className="text-white font-medium">{artistName}</span>}
              {album.songs && (
                <>
                  {artistName && <span>•</span>}
                  <span className="tabular-nums">{album.songs.length} {album.songs.length === 1 ? 'song' : 'songs'}</span>
                </>
              )}
            </div>
            
            <div className="flex items-center gap-4 mt-6 justify-center md:justify-start">
              <button
                type="button"
                aria-label={`Play ${decodeHtml(album.name) || 'album'}`}
                onClick={handlePlayAll}
                className="btn-primary w-14 h-14 rounded-full flex items-center justify-center pl-1.5 shadow-glow"
              >
                <Play fill="currentColor" size={28} />
              </button>
              
              <div className="flex items-center gap-2 bg-white/5 border border-white/10 rounded-full p-1.5">
                <button
                  type="button"
                  aria-label={isSaved ? 'Remove album from library' : 'Save album to library'}
                  onClick={async () => {
                    if (isSaved) {
                      await unsaveAlbumAction(album.id);
                    } else {
                      await saveAlbumAction({ ...album, artist: artistName });
                    }
                  }}
                  className={`w-10 h-10 flex items-center justify-center rounded-full hover:bg-white/10 transition-colors ${
                    isSaved ? 'text-brand-400' : 'text-white/70 hover:text-white'
                  }`}
                  title={isSaved ? 'Remove from Library' : 'Save to Library'}
                >
                  <Heart size={20} fill={isSaved ? 'currentColor' : 'none'} />
                </button>
                <button
                  type="button"
                  aria-label={allDownloaded ? 'All songs downloaded' : 'Download all songs'}
                  onClick={() => {
                    if (songs.length && !allDownloaded) {
                      addToQueue(songs);
                    }
                  }}
                  disabled={allDownloaded}
                  className={`w-10 h-10 flex items-center justify-center rounded-full hover:bg-white/10 transition-colors ${
                    allDownloaded ? 'text-brand-400 cursor-default' : 'text-white/70 hover:text-brand-400'
                  }`}
                  title={allDownloaded ? 'All Songs Downloaded' : 'Download All Songs'}
                >
                  {isAlbumDownloading ? (
                    <div className="w-4 h-4 border-2 border-brand-400 border-t-transparent rounded-full animate-spin" />
                  ) : allDownloaded ? (
                    <Check size={20} />
                  ) : (
                    <Download size={20} />
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Tracklist */}
      <div className="p-6 max-w-5xl mx-auto">
        <div className="flex items-center gap-4 text-white/40 text-xs font-medium uppercase tracking-wider mb-4 px-4">
          <div className="w-6 text-center">#</div>
          <div className="flex-1">Title</div>
          <div className="w-12 text-center"><Clock size={14} className="mx-auto" /></div>
        </div>
        
        <div className="space-y-1">
          {album.songs?.map((song, idx) => (
            <SongCard 
              key={song.id} 
              song={song} 
              queue={album.songs} 
              index={idx + 1} 
              showIndex 
              compact 
            />
          ))}
        </div>
      </div>
    </motion.div>
  );
}
