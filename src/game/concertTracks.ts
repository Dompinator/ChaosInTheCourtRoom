export const PROCEDURAL_CONCERT_TRACKS: Array<{ path: string; title: string }> = [
  { path: 'procedural:arena_rock', title: 'Arena Anthems — Live Stadium Rock' },
  { path: 'procedural:neon_synth', title: 'Midnight Neon — Synthwave Drop' },
  { path: 'procedural:festival_drop', title: 'Mainstage Overdrive — Festival Bass' },
  { path: 'procedural:funk_groove', title: 'Judge Funk — Electric Encore' },
];

export function formatSongTitle(songPath: string): string {
  if (songPath.startsWith('procedural:')) {
    return PROCEDURAL_CONCERT_TRACKS.find((t) => t.path === songPath)?.title ?? 'Concert Mix';
  }
  const filePart = songPath.split('/').pop() ?? songPath;
  try {
    return decodeURIComponent(filePart).replace(/\.(mp3|wav|ogg|m4a|aac|flac|webm)$/i, '');
  } catch {
    return filePart.replace(/\.(mp3|wav|ogg|m4a|aac|flac|webm)$/i, '');
  }
}

export function pickRandomSongEntry(
  pool: string[],
  excludePath?: string | null
): { songPath: string; songTitle: string } {
  const available = pool.length > 0 ? pool : PROCEDURAL_CONCERT_TRACKS.map((t) => t.path);
  const filtered =
    available.length > 1 && excludePath ? available.filter((p) => p !== excludePath) : available;
  const chosen = filtered[Math.floor(Math.random() * filtered.length)] ?? available[0];
  return {
    songPath: chosen,
    songTitle: formatSongTitle(chosen),
  };
}

export function resolveSongUrl(entry: string): string {
  const clean = entry.replace(/^\.?\//, '');
  return `./${clean}`;
}
