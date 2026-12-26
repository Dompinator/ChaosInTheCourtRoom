import bundledPictures from 'virtual:pictures-manifest';

export const WALL_PICTURE_SLOTS = 3;

export function getBundledWallPictures(): string[] {
  return Array.isArray(bundledPictures) ? bundledPictures : [];
}

/**
 * Picks up to `count` random pictures from `pool`.
 * Uses distinct pictures when pool has >= count entries; cycles if 1-2 images exist.
 */
export function pickRandomWallPictures(pool: string[], count = WALL_PICTURE_SLOTS): string[] {
  if (!pool || pool.length === 0 || count <= 0) return [];
  const shuffled = [...pool];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  if (shuffled.length >= count) {
    return shuffled.slice(0, count);
  }
  const filled: string[] = [];
  for (let i = 0; i < count; i++) {
    filled.push(shuffled[i % shuffled.length]);
  }
  return filled;
}

/**
 * Resolves a stored picture path (e.g. "pictures/judge_cat.jpg") relative to the page base,
 * so it works identically on localhost Node server and GitHub Pages subpaths.
 */
export function resolveWallPictureUrl(entry: string): string {
  const clean = entry.replace(/^\.?\//, '');
  return `./${clean}`;
}
