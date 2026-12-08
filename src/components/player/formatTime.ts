export function formatTime(s: number): string {
  if (!Number.isFinite(s) || Number.isNaN(s) || s < 0) return '0:00';
  const totalSeconds = Math.floor(s);
  const m = Math.floor(totalSeconds / 60);
  const sec = totalSeconds % 60;
  return `${m}:${sec.toString().padStart(2, '0')}`;
}
