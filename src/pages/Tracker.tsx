import React, { useEffect, useMemo, useState } from 'react';
import { useTrackerStore } from '@/store/trackerStore';
import { motion } from 'framer-motion';
import { Activity, Clock, Music, Users, BarChart3, TrendingUp, Video } from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Cell } from 'recharts';
import { useQuery } from '@tanstack/react-query';
import { searchArtists } from '@/api/jiosaavn';
import { searchYouTube } from '@/api/youtube';
import { searchYTMusic } from '@/api/ytmusic';
import { ArtworkImage, FALLBACK_ART } from '@/components/ArtworkImage';
import { getImageProxyUrl } from '@/lib/apiConfig';
import { decodeHtml } from '@/utils/text';

const ArtistLogo = ({ name, fallbackArt }: { name: string, fallbackArt?: string }) => {
  const [errorCount, setErrorCount] = useState(0);
  const { data } = useQuery({
    queryKey: ['artist-ytmusic-logo', name],
    queryFn: async () => {
      try {
        // 1. Fetch artist DP from YouTube Music first
        const ytmRes = await searchYTMusic(name, 'artists');
        const ytmImg = ytmRes.artists?.[0]?.image;
        if (ytmImg && !ytmImg.includes('default') && !ytmImg.includes('placeholder')) {
          return ytmImg;
        }

        // 2. Fallback to JioSaavn if YT Music has no match
        const saavnRes = await searchArtists(name);
        const saavnImg = saavnRes.artists?.[0]?.image;
        if (saavnImg && !saavnImg.includes('default') && !saavnImg.includes('placeholder')) {
          return saavnImg;
        }

        return null;
      } catch {
        return null;
      }
    },
    staleTime: Infinity,
  });

  const sources = [
    data,
    data && !data.includes('image-proxy') ? getImageProxyUrl(data) : null,
    fallbackArt,
    FALLBACK_ART
  ].filter(Boolean) as string[];
  const src = sources[Math.min(errorCount, sources.length - 1)];

  return (
    <img 
      src={src} 
      alt={name} 
      referrerPolicy="no-referrer"
      className="w-10 h-10 rounded-full object-cover flex-shrink-0 bg-white/5" 
      loading="lazy"
      onError={() => setErrorCount(c => c + 1)}
    />
  );
};

const ChannelLogo = ({ name, fallbackArt }: { name: string, fallbackArt?: string }) => {
  const [errorCount, setErrorCount] = useState(0);
  const { data } = useQuery({
    queryKey: ['yt-channel-search-logo', name],
    queryFn: async () => {
      try {
        const res = await searchYouTube(name);
        return res.channels?.[0]?.thumbnail || null;
      } catch {
        return null;
      }
    },
    staleTime: Infinity,
  });

  const sources = [data, fallbackArt, FALLBACK_ART].filter(Boolean) as string[];
  const src = sources[Math.min(errorCount, sources.length - 1)];

  return (
    <img 
      src={src} 
      alt={name} 
      referrerPolicy="no-referrer"
      className="w-12 h-12 rounded-full object-cover flex-shrink-0 bg-white/5" 
      loading="lazy"
      onError={() => setErrorCount(c => c + 1)}
    />
  );
};

export function Tracker() {
  const { events, isLoading, loadEvents, syncFromFirebase } = useTrackerStore();
  const [timeRange, setTimeRange] = useState<'today' | '7d' | '30d' | 'all' | 'custom'>('7d');
  const [customRange, setCustomRange] = useState<{ start: string, end: string }>({ start: '', end: '' });

  useEffect(() => {
    loadEvents();
    syncFromFirebase();
  }, [loadEvents, syncFromFirebase]);

  const stats = useMemo(() => {
    const now = Date.now();
    let cutoff = 0;
    let endCutoff = now;

    if (timeRange === 'today') {
      const startOfDay = new Date();
      startOfDay.setHours(0, 0, 0, 0);
      cutoff = startOfDay.getTime();
    }
    else if (timeRange === '7d') cutoff = now - 7 * 24 * 60 * 60 * 1000;
    else if (timeRange === '30d') cutoff = now - 30 * 24 * 60 * 60 * 1000;
    else if (timeRange === 'custom') {
      cutoff = customRange.start ? new Date(customRange.start).getTime() : 0;
      endCutoff = customRange.end ? new Date(customRange.end).getTime() + (24 * 60 * 60 * 1000) - 1 : now;
    }

    const filtered = (timeRange === 'all')
      ? events
      : events.filter(e => {
          const ts = typeof e.timestamp === 'number' ? e.timestamp : Number(e.timestamp);
          return !isNaN(ts) && ts >= cutoff && ts <= endCutoff;
        });

    let totalSeconds = 0;
    let totalYtSeconds = 0;
    const artistData: Record<string, { duration: number, art?: string }> = {};
    const songCount: Record<string, { title: string, artist: string, duration: number, plays: number, art?: string }> = {};
    const ytChannelData: Record<string, { duration: number, art?: string }> = {};
    const dailyData: Record<string, number> = {};
    const lastPlayInfo: Record<string, { timestamp: number, duration: number }> = {};
    const seenSessionIds: Record<string, Set<string>> = {};

    // Sort chronologically for accurate session-based play count
    const chronological = [...filtered].sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0));

    chronological.forEach(e => {
      totalSeconds += e.listenDuration;

      // YouTube Music ('ytmusic') and JioSaavn ('jiosaavn') are music tracks:
      // Both are added together into the main tracker (Total Listening Time, History Chart, Top Artists, Top Songs).
      // Only standalone YouTube channel videos go to the separate YT Channel section.
      const isYt = e.source === 'youtube';

      if (isYt) {
        totalYtSeconds += e.listenDuration;
        if (!ytChannelData[e.artist]) ytChannelData[e.artist] = { duration: 0, art: e.albumArt };
        else if (!ytChannelData[e.artist].art && e.albumArt) ytChannelData[e.artist].art = e.albumArt;
        ytChannelData[e.artist].duration += e.listenDuration;
      } else {
        // Split "Artist A, Artist B" into individual artists so each gets separate credit
        const individualArtists = e.artist.split(',').map((a: string) => a.trim()).filter(Boolean);
        for (const artistName of individualArtists) {
          if (!artistData[artistName]) artistData[artistName] = { duration: 0, art: e.albumArt };
          else if (!artistData[artistName].art && e.albumArt) artistData[artistName].art = e.albumArt;
          artistData[artistName].duration += e.listenDuration;
        }
        const songKey = `${e.title.toLowerCase().trim()}||${e.artist.toLowerCase().trim()}`;
        if (!songCount[songKey]) {
          songCount[songKey] = { title: e.title, artist: e.artist, duration: 0, plays: 0, art: e.albumArt };
        }
        songCount[songKey].duration += e.listenDuration;

        // Deduplicate play count by playback sessionId when available;
        // for legacy events without sessionId, avoid double-counting mid-song visibility flushes.
        if (e.sessionId) {
          if (!seenSessionIds[songKey]) seenSessionIds[songKey] = new Set();
          if (!seenSessionIds[songKey].has(e.sessionId)) {
            songCount[songKey].plays += 1;
            seenSessionIds[songKey].add(e.sessionId);
          }
        } else {
          const prev = lastPlayInfo[songKey];
          const isMidSongSplit = prev !== undefined
            && prev.duration < 60
            && Math.abs((e.timestamp - e.listenDuration * 1000) - prev.timestamp) <= 15000;
          if (prev === undefined || (Math.abs(e.timestamp - prev.timestamp) >= 90000 && !isMidSongSplit)) {
            songCount[songKey].plays += 1;
          }
        }
        lastPlayInfo[songKey] = { timestamp: e.timestamp, duration: e.listenDuration };

        if (!songCount[songKey].art && e.albumArt) songCount[songKey].art = e.albumArt;
      }

      // Daily data (combined) - using YYYY-MM-DD for stable, sortable keys
      const dateObj = new Date(e.timestamp);
      const isoDate = `${dateObj.getFullYear()}-${String(dateObj.getMonth() + 1).padStart(2, '0')}-${String(dateObj.getDate()).padStart(2, '0')}`;
      dailyData[isoDate] = (dailyData[isoDate] || 0) + e.listenDuration;
    });

    const topArtists = Object.entries(artistData)
      .sort((a, b) => b[1].duration - a[1].duration)
      .slice(0, 10)
      .map(([name, data]) => ({ name, duration: data.duration, art: data.art }));

    const topSongs = Object.values(songCount)
      .sort((a, b) => (b.plays !== a.plays ? b.plays - a.plays : b.duration - a.duration))
      .slice(0, 10);

    const topYtChannels = Object.entries(ytChannelData)
      .sort((a, b) => b[1].duration - a[1].duration)
      .slice(0, 5)
      .map(([name, data]) => ({ name, duration: data.duration, art: data.art }));

    const chartData = [];
    
    if (timeRange === '7d' || timeRange === '30d') {
      const days = timeRange === '7d' ? 7 : 30;
      for (let i = days - 1; i >= 0; i--) {
        const d = new Date(now - i * 24 * 60 * 60 * 1000);
        const isoDate = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        const dateStr = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
        chartData.push({
          date: dateStr,
          minutes: Math.round((dailyData[isoDate] || 0) / 60)
        });
      }
    } else if (timeRange === 'today') {
      const d = new Date();
      const isoDate = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      const dateStr = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
      chartData.push({
        date: dateStr,
        minutes: Math.round((dailyData[isoDate] || 0) / 60)
      });
    } else if (timeRange === 'custom' && customRange.start && customRange.end) {
      const start = new Date(customRange.start).getTime();
      const end = new Date(customRange.end).getTime();
      const days = Math.min(90, Math.ceil((end - start) / (1000 * 60 * 60 * 24))); // limit to 90 days UI
      for (let i = 0; i <= days; i++) {
        const d = new Date(start + i * 24 * 60 * 60 * 1000);
        if (d.getTime() > now) break;
        const isoDate = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        const dateStr = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
        chartData.push({
          date: dateStr,
          minutes: Math.round((dailyData[isoDate] || 0) / 60)
        });
      }
    } else {
      // all time: sort chronologically
      const sortedKeys = Object.keys(dailyData).sort();
      if (sortedKeys.length > 30) {
        // Group by month YYYY-MM if there are many days
        const monthlyData: Record<string, number> = {};
        sortedKeys.forEach(isoDate => {
          const monthKey = isoDate.slice(0, 7); // "YYYY-MM"
          monthlyData[monthKey] = (monthlyData[monthKey] || 0) + dailyData[isoDate];
        });
        Object.entries(monthlyData).forEach(([monthKey, sec]) => {
          const [year, month] = monthKey.split('-');
          const d = new Date(Number(year), Number(month) - 1, 1);
          const dateStr = d.toLocaleDateString('en-US', { month: 'short', year: '2-digit' });
          chartData.push({ date: dateStr, minutes: Math.round(sec / 60) });
        });
      } else {
        sortedKeys.forEach(isoDate => {
          const [year, month, day] = isoDate.split('-');
          const d = new Date(Number(year), Number(month) - 1, Number(day));
          const dateStr = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
          chartData.push({ date: dateStr, minutes: Math.round(dailyData[isoDate] / 60) });
        });
      }
    }

    return {
      totalSeconds,
      totalYtSeconds,
      topArtists,
      topSongs,
      topYtChannels,
      chartData,
      uniqueSongs: new Set(filtered.map(e => e.songId)).size,
      uniqueArtists: new Set(filtered.map(e => e.artist)).size
    };
  }, [events, timeRange, customRange]);

  const formatTime = (sec: number) => {
    if (sec < 60) return `${sec}s`;
    const mins = Math.floor(sec / 60);
    const hrs = Math.floor(mins / 60);
    if (hrs > 0) return `${hrs}h ${mins % 60}m`;
    return `${mins}m`;
  };

  if (isLoading) {
    return (
      <div className="flex-1 flex items-center justify-center">
        <div className="w-8 h-8 border-2 border-brand-500 border-t-transparent rounded-full animate-spin"></div>
      </div>
    );
  }

  return (
    <div className="h-full overflow-y-auto pb-32 no-scrollbar">
      <div className="p-4 md:p-8 max-w-6xl mx-auto space-y-5 md:space-y-8">
        
        {/* Header */}
        <div className="flex flex-col gap-4">
          <div>
            <h1 className="text-2xl md:text-4xl font-bold text-white flex items-center gap-2 md:gap-3">
              <Activity className="text-brand-400" size={24} />
              Listening Tracker
            </h1>
            <p className="text-white/50 text-sm mt-1">Analytics and insights about your music habits.</p>
          </div>
          
          {/* Time range filter — horizontal scroll on mobile */}
          <div className="overflow-x-auto no-scrollbar -mx-4 px-4 md:mx-0 md:px-0">
            <div className="flex gap-2 bg-white/5 p-1 rounded-xl w-max md:w-auto">
              {(['today', '7d', '30d', 'all', 'custom'] as const).map(tr => (
                <button
                  key={tr}
                  onClick={() => setTimeRange(tr)}
                  className={`px-3 md:px-4 py-2 rounded-lg text-sm font-semibold whitespace-nowrap transition-colors ${
                    timeRange === tr ? 'bg-brand-500 text-white' : 'text-white/50'
                  }`}
                >
                  {tr === 'today' ? 'Today' : tr === '7d' ? 'Last 7 Days' : tr === '30d' ? 'Last 30 Days' : tr === 'custom' ? 'Custom' : 'All Time'}
                </button>
              ))}
            </div>
          </div>
          
          {timeRange === 'custom' && (
            <motion.div initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} className="flex gap-3 flex-wrap">
              <input
                type="date"
                aria-label="Start date"
                value={customRange.start}
                onChange={e => setCustomRange(s => ({ ...s, start: e.target.value }))}
                className="flex-1 min-w-0 bg-white/5 border border-white/10 rounded-xl px-3 py-3 text-base sm:text-sm text-white focus:outline-none focus:border-brand-500 focus-visible:ring-2 focus-visible:ring-brand-500/60"
              />
              <span className="text-white/60 self-center">to</span>
              <input
                type="date"
                aria-label="End date"
                value={customRange.end}
                onChange={e => setCustomRange(s => ({ ...s, end: e.target.value }))}
                className="flex-1 min-w-0 bg-white/5 border border-white/10 rounded-xl px-3 py-3 text-base sm:text-sm text-white focus:outline-none focus:border-brand-500 focus-visible:ring-2 focus-visible:ring-brand-500/60"
              />
            </motion.div>
          )}
        </div>

        {/* Overview Stats — horizontal scroll on mobile */}
        <div className="overflow-x-auto no-scrollbar -mx-4 px-4 md:mx-0 md:px-0">
          <div className="flex gap-3 md:grid md:grid-cols-3 md:gap-6 w-max md:w-auto">
            <div className="glass-card p-4 md:p-6 page-section w-40 md:w-auto flex-shrink-0">
              <div className="flex items-center gap-2 text-white/60 mb-2 md:mb-4">
                <Clock size={16} />
                <h3 className="font-medium text-xs md:text-sm">Listening Time</h3>
              </div>
              <div className="text-2xl md:text-4xl font-bold text-white tabular-nums">{formatTime(stats.totalSeconds)}</div>
            </div>
            
            <div className="glass-card p-4 md:p-6 page-section w-40 md:w-auto flex-shrink-0">
              <div className="flex items-center gap-2 text-white/60 mb-2 md:mb-4">
                <Music size={16} />
                <h3 className="font-medium text-xs md:text-sm">Unique Songs</h3>
              </div>
              <div className="text-2xl md:text-4xl font-bold text-white tabular-nums">{stats.uniqueSongs}</div>
            </div>
            
            <div className="glass-card p-4 md:p-6 page-section w-40 md:w-auto flex-shrink-0">
              <div className="flex items-center gap-2 text-white/60 mb-2 md:mb-4">
                <Users size={16} />
                <h3 className="font-medium text-xs md:text-sm">Unique Artists</h3>
              </div>
              <div className="text-2xl md:text-4xl font-bold text-white tabular-nums">
                {stats.uniqueArtists}
              </div>
            </div>
          </div>
        </div>

        {/* Chart */}
        <div className="glass-card p-4 md:p-6 page-section">
          <div className="flex items-center gap-3 text-white mb-4 md:mb-6">
            <BarChart3 className="text-brand-400" size={20} />
            <h2 className="text-base md:text-xl font-bold">Listening History (Minutes)</h2>
          </div>
          <div className="h-44 md:h-72 w-full outline-none focus:outline-none select-none [&_*]:outline-none [&_*]:focus:outline-none">
            <ResponsiveContainer width="100%" height="100%" className="outline-none focus:outline-none">
              <BarChart data={stats.chartData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }} style={{ outline: 'none' }} tabIndex={-1}>
                <CartesianGrid strokeDasharray="3 3" stroke="#ffffff10" vertical={false} />
                <XAxis dataKey="date" stroke="#ffffff50" tick={{ fill: '#ffffff50', fontSize: 10 }} axisLine={false} tickLine={false} />
                <YAxis stroke="#ffffff50" tick={{ fill: '#ffffff50', fontSize: 10 }} axisLine={false} tickLine={false} />
                <Tooltip
                  cursor={{ fill: '#ffffff10' }}
                  contentStyle={{ backgroundColor: '#111128', border: '1px solid #ffffff20', borderRadius: '8px', color: '#fff' }}
                  itemStyle={{ color: '#fff' }}
                />
                <Bar dataKey="minutes" radius={[4, 4, 0, 0]}>
                  {stats.chartData.map((_, index) => (
                    <Cell key={`cell-${index}`} fill="url(#colorGradient)" />
                  ))}
                </Bar>
                <defs>
                  <linearGradient id="colorGradient" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#3d5eff" stopOpacity={1} />
                    <stop offset="100%" stopColor="#7c3aed" stopOpacity={0.8} />
                  </linearGradient>
                </defs>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Top 10 Lists */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5 md:gap-6">
          {/* Top Artists */}
          <div className="glass-card p-4 md:p-6 page-section">
            <div className="flex items-center gap-3 text-white mb-4 md:mb-6">
              <TrendingUp className="text-brand-400" size={20} />
              <h2 className="text-base md:text-xl font-bold">Top 10 Artists</h2>
            </div>
            <div className="space-y-2 md:space-y-4">
              {stats.topArtists.length === 0 ? (
                <div className="text-white/60 text-center py-4">No data yet</div>
              ) : (
                stats.topArtists.map((artist, idx) => (
                  <div key={artist.name} className="flex items-center gap-3 p-2.5 rounded-xl active:bg-white/5 transition-colors">
                    <div className="text-lg font-black text-white/55 w-7 text-center flex-shrink-0 tabular-nums">{idx + 1}</div>
                    <ArtistLogo name={artist.name} fallbackArt={artist.art} />
                    <div className="flex-1 truncate">
                      <div className="text-white font-medium text-sm truncate">{artist.name}</div>
                      <div className="text-white/60 text-xs tabular-nums">{formatTime(artist.duration)}</div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Top Songs */}
          <div className="glass-card p-4 md:p-6 page-section">
            <div className="flex items-center gap-3 text-white mb-4 md:mb-6">
              <Music className="text-brand-400" size={20} />
              <h2 className="text-base md:text-xl font-bold">Top 10 Songs</h2>
            </div>
            <div className="space-y-2 md:space-y-4">
              {stats.topSongs.length === 0 ? (
                <div className="text-white/60 text-center py-4">No data yet</div>
              ) : (
                stats.topSongs.map((song, idx) => (
                  <div key={`${song.title}-${song.artist}`} className="flex items-center gap-3 p-2.5 rounded-xl active:bg-white/5 transition-colors">
                    <div className="text-lg font-black text-white/55 w-7 text-center flex-shrink-0 tabular-nums">{idx + 1}</div>
                    <ArtworkImage src={song.art} alt="" className="w-10 h-10 rounded-lg object-cover flex-shrink-0" />
                    <div className="flex-1 min-w-0">
                      <div className="text-white font-medium text-sm truncate">{decodeHtml(song.title)}</div>
                      <div className="flex items-center text-white/60 text-xs min-w-0">
                        <span className="truncate">{decodeHtml(song.artist)}</span>
                        <span className="shrink-0 whitespace-nowrap ml-1 tabular-nums">
                          · {song.plays} {song.plays === 1 ? 'play' : 'plays'} · {formatTime(song.duration)}
                        </span>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        {/* YouTube Section */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-4 border-t border-white/5">
          {/* Total YT Listening */}
          <div className="glass-card p-6 flex flex-col page-section">
            <div className="flex items-center gap-3 text-white mb-6">
              <Clock className="text-red-500" size={24} />
              <h2 className="text-xl font-bold">Total YT Listening</h2>
            </div>
            <div className="flex-1 flex items-center justify-center">
              <div className="text-5xl font-black text-white bg-clip-text text-transparent bg-gradient-to-br from-white to-white/40 drop-shadow-sm tabular-nums">
                {formatTime(stats.totalYtSeconds)}
              </div>
            </div>
          </div>

          {/* Top YT Channels */}
          <div className="glass-card p-6 page-section">
            <div className="flex items-center gap-3 text-white mb-6">
              <Video className="text-red-500" size={24} />
              <h2 className="text-xl font-bold">Top 5 YT Channels</h2>
            </div>
            <div className="space-y-4">
              {stats.topYtChannels.length === 0 ? (
                <div className="text-white/60 text-center py-4">No data yet</div>
              ) : (
                stats.topYtChannels.map((channel, idx) => (
                  <div key={channel.name} className="flex items-center gap-4 p-3 rounded-lg hover:bg-white/5 transition-colors">
                    <div className="text-2xl font-black text-white/55 w-8 text-center tabular-nums">{idx + 1}</div>
                    <ChannelLogo name={channel.name} fallbackArt={channel.art} />
                    <div className="flex-1 truncate">
                      <div className="text-white font-medium truncate">{channel.name}</div>
                      <div className="text-white/60 text-sm tabular-nums">{formatTime(channel.duration)}</div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
        
      </div>
    </div>
  );
}
