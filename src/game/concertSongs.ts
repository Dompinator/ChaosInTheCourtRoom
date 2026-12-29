import bundledSongs from 'virtual:songs-manifest';
import {
  PROCEDURAL_CONCERT_TRACKS,
  formatSongTitle,
  pickRandomSongEntry,
  resolveSongUrl,
} from './concertTracks';

export { PROCEDURAL_CONCERT_TRACKS, formatSongTitle, pickRandomSongEntry, resolveSongUrl };

export function getBundledSongs(): string[] {
  return Array.isArray(bundledSongs) ? bundledSongs : [];
}
