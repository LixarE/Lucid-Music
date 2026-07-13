import React, { useEffect, useMemo, useState } from 'react';
import { useTrackerStore } from '@/store/trackerStore';
import { motion } from 'framer-motion';
import { Activity, Clock, Music, Users, BarChart3, TrendingUp, Video } from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Cell } from 'recharts';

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

    const filtered = events.filter(e => e.timestamp >= cutoff && e.timestamp <= endCutoff);

    let totalSeconds = 0;
    let totalYtSeconds = 0;
    const artistCount: Record<string, number> = {};
    const songCount: Record<string, { title: string, artist: string, duration: number, art?: string }> = {};
    const ytChannelCount: Record<string, number> = {};
    const dailyData: Record<string, number> = {};

    filtered.forEach(e => {
      totalSeconds += e.listenDuration;

      // Check if YouTube
      const isYt = e.source === 'youtube' || (!e.source && e.songId.length === 11);

      if (isYt) {
        totalYtSeconds += e.listenDuration;
        ytChannelCount[e.artist] = (ytChannelCount[e.artist] || 0) + e.listenDuration;
      } else {
        // Split "Artist A, Artist B" into individual artists so each gets separate credit
        const individualArtists = e.artist.split(',').map((a: string) => a.trim()).filter(Boolean);
        for (const artistName of individualArtists) {
          artistCount[artistName] = (artistCount[artistName] || 0) + e.listenDuration;
        }
        const songKey = `${e.title.toLowerCase().trim()}||${e.artist.toLowerCase().trim()}`;
        if (!songCount[songKey]) {
          songCount[songKey] = { title: e.title, artist: e.artist, duration: 0, art: e.albumArt };
        }
        songCount[songKey].duration += e.listenDuration;
      }

      // Daily data (combined)
      const date = new Date(e.timestamp).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
      dailyData[date] = (dailyData[date] || 0) + e.listenDuration;
    });

    const topArtists = Object.entries(artistCount)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([name, dur]) => ({ name, duration: dur }));

    const topSongs = Object.values(songCount)
      .sort((a, b) => b.duration - a.duration)
      .slice(0, 10);

    const topYtChannels = Object.entries(ytChannelCount)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([name, dur]) => ({ name, duration: dur }));

    const chartData = [];
    
    if (timeRange === '7d' || timeRange === '30d') {
      const days = timeRange === '7d' ? 7 : 30;
      for (let i = days - 1; i >= 0; i--) {
        const d = new Date(now - i * 24 * 60 * 60 * 1000);
        const dateStr = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
        chartData.push({
          date: dateStr,
          minutes: Math.round((dailyData[dateStr] || 0) / 60)
        });
      }
    } else if (timeRange === 'custom' && customRange.start && customRange.end) {
      const start = new Date(customRange.start).getTime();
      const end = new Date(customRange.end).getTime();
      const days = Math.min(90, Math.ceil((end - start) / (1000 * 60 * 60 * 24))); // limit to 90 days UI
      for (let i = 0; i <= days; i++) {
        const d = new Date(start + i * 24 * 60 * 60 * 1000);
        if (d.getTime() > now) break;
        const dateStr = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
        chartData.push({
          date: dateStr,
          minutes: Math.round((dailyData[dateStr] || 0) / 60)
        });
      }
    } else {
      // all time or custom without dates
      Object.entries(dailyData).forEach(([date, sec]) => {
        chartData.push({ date, minutes: Math.round(sec / 60) });
      });
    }

    return { totalSeconds, totalYtSeconds, topArtists, topSongs, topYtChannels, chartData, uniqueSongs: new Set(filtered.map(e => e.songId)).size };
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
    <div className="h-full overflow-y-auto pb-32">
      <div className="p-8 max-w-6xl mx-auto space-y-8">
        
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
          <div>
            <h1 className="text-4xl font-bold text-white mb-2 flex items-center gap-3">
              <Activity className="text-brand-400" size={32} />
              Listening Tracker
            </h1>
            <p className="text-white/50">Analytics and insights about your music habits.</p>
          </div>
          
          <div className="flex flex-col items-end gap-3">
            <div className="flex gap-2 bg-white/5 p-1 rounded-lg">
              {(['today', '7d', '30d', 'all', 'custom'] as const).map(tr => (
                <button
                  key={tr}
                  onClick={() => setTimeRange(tr)}
                  className={`px-4 py-1.5 rounded-md text-sm font-medium transition-colors ${
                    timeRange === tr ? 'bg-brand-500 text-white' : 'text-white/50 hover:text-white'
                  }`}
                >
                  {tr === 'today' ? 'Today' : tr === '7d' ? 'Last 7 Days' : tr === '30d' ? 'Last 30 Days' : tr === 'custom' ? 'Custom' : 'All Time'}
                </button>
              ))}
            </div>
            
            {timeRange === 'custom' && (
              <motion.div initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} className="flex gap-3">
                <input 
                  type="date" 
                  value={customRange.start} 
                  onChange={e => setCustomRange(s => ({ ...s, start: e.target.value }))}
                  className="bg-white/5 border border-white/10 rounded-md px-3 py-1.5 text-sm text-white focus:outline-none focus:border-brand-500"
                />
                <span className="text-white/30 self-center">to</span>
                <input 
                  type="date" 
                  value={customRange.end} 
                  onChange={e => setCustomRange(s => ({ ...s, end: e.target.value }))}
                  className="bg-white/5 border border-white/10 rounded-md px-3 py-1.5 text-sm text-white focus:outline-none focus:border-brand-500"
                />
              </motion.div>
            )}
          </div>
        </div>

        {/* Overview Stats */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="glass-card p-6 page-section">
            <div className="flex items-center gap-3 text-white/50 mb-4">
              <Clock size={20} />
              <h3 className="font-medium">Total Listening Time</h3>
            </div>
            <div className="text-4xl font-bold text-white">{formatTime(stats.totalSeconds)}</div>
          </div>
          
          <div className="glass-card p-6 page-section">
            <div className="flex items-center gap-3 text-white/50 mb-4">
              <Music size={20} />
              <h3 className="font-medium">Unique Songs</h3>
            </div>
            <div className="text-4xl font-bold text-white">
              {stats.uniqueSongs}
            </div>
          </div>
          
          <div className="glass-card p-6 page-section">
            <div className="flex items-center gap-3 text-white/50 mb-4">
              <Users size={20} />
              <h3 className="font-medium">Unique Artists</h3>
            </div>
            <div className="text-4xl font-bold text-white">
              {new Set(events.map(e => e.artist)).size}
            </div>
          </div>
        </div>

        {/* Chart */}
        <div className="glass-card p-6 page-section">
          <div className="flex items-center gap-3 text-white mb-6">
            <BarChart3 className="text-brand-400" size={24} />
            <h2 className="text-xl font-bold">Listening History (Minutes)</h2>
          </div>
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={stats.chartData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#ffffff10" vertical={false} />
                <XAxis dataKey="date" stroke="#ffffff50" tick={{ fill: '#ffffff50', fontSize: 12 }} axisLine={false} tickLine={false} />
                <YAxis stroke="#ffffff50" tick={{ fill: '#ffffff50', fontSize: 12 }} axisLine={false} tickLine={false} />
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
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Top Artists */}
          <div className="glass-card p-6 page-section">
            <div className="flex items-center gap-3 text-white mb-6">
              <TrendingUp className="text-brand-400" size={24} />
              <h2 className="text-xl font-bold">Top 10 Artists</h2>
            </div>
            <div className="space-y-4">
              {stats.topArtists.length === 0 ? (
                <div className="text-white/40 text-center py-4">No data yet</div>
              ) : (
                stats.topArtists.map((artist, idx) => (
                  <div key={artist.name} className="flex items-center gap-4 p-3 rounded-lg hover:bg-white/5 transition-colors">
                    <div className="text-2xl font-black text-white/20 w-8 text-center">{idx + 1}</div>
                    <div className="flex-1 truncate">
                      <div className="text-white font-medium truncate">{artist.name}</div>
                      <div className="text-white/40 text-sm">{formatTime(artist.duration)}</div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Top Songs */}
          <div className="glass-card p-6 page-section">
            <div className="flex items-center gap-3 text-white mb-6">
              <Music className="text-brand-400" size={24} />
              <h2 className="text-xl font-bold">Top 10 Songs</h2>
            </div>
            <div className="space-y-4">
              {stats.topSongs.length === 0 ? (
                <div className="text-white/40 text-center py-4">No data yet</div>
              ) : (
                stats.topSongs.map((song, idx) => (
                  <div key={`${song.title}-${song.artist}`} className="flex items-center gap-4 p-3 rounded-lg hover:bg-white/5 transition-colors">
                    <div className="text-2xl font-black text-white/20 w-8 text-center">{idx + 1}</div>
                    <img src={song.art || '/placeholder-art.svg'} alt="" className="w-12 h-12 rounded-md object-cover" />
                    <div className="flex-1 truncate">
                      <div className="text-white font-medium truncate">{song.title}</div>
                      <div className="text-white/40 text-sm truncate">{song.artist} • {formatTime(song.duration)}</div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        {/* YouTube Section */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-4 border-t border-white/5">
          {/* Top YT Channels */}
          <div className="glass-card p-6 page-section">
            <div className="flex items-center gap-3 text-white mb-6">
              <Video className="text-red-500" size={24} />
              <h2 className="text-xl font-bold">Top 5 YT Channels</h2>
            </div>
            <div className="space-y-4">
              {stats.topYtChannels.length === 0 ? (
                <div className="text-white/40 text-center py-4">No data yet</div>
              ) : (
                stats.topYtChannels.map((channel, idx) => (
                  <div key={channel.name} className="flex items-center gap-4 p-3 rounded-lg hover:bg-white/5 transition-colors">
                    <div className="text-2xl font-black text-white/20 w-8 text-center">{idx + 1}</div>
                    <div className="flex-1 truncate">
                      <div className="text-white font-medium truncate">{channel.name}</div>
                      <div className="text-white/40 text-sm">{formatTime(channel.duration)}</div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Total YT Listening */}
          <div className="glass-card p-6 flex flex-col page-section">
            <div className="flex items-center gap-3 text-white mb-6">
              <Clock className="text-red-500" size={24} />
              <h2 className="text-xl font-bold">Total YT Listening</h2>
            </div>
            <div className="flex-1 flex items-center justify-center">
              <div className="text-5xl font-black text-white bg-clip-text text-transparent bg-gradient-to-br from-white to-white/40 drop-shadow-sm">
                {formatTime(stats.totalYtSeconds)}
              </div>
            </div>
          </div>
        </div>
        
      </div>
    </div>
  );
}
