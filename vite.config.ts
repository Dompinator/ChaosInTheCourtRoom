import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(() => {
  return {
    base: './',
    plugins: [
      react(),
      tailwindcss(),
      // Scans root "pictures/" folder for .png/.jpg images, exposes virtual:pictures-manifest,
      // and copies them into dist/pictures/ for GitHub Pages static builds.
      {
        name: 'pictures-manifest-plugin',
        resolveId(id: string) {
          if (id === 'virtual:pictures-manifest') return '\0virtual:pictures-manifest';
          return null;
        },
        load(id: string) {
          if (id !== '\0virtual:pictures-manifest') return null;
          const picsDir = path.resolve(__dirname, 'pictures');
          let files: string[] = [];
          if (fs.existsSync(picsDir)) {
            files = fs
              .readdirSync(picsDir)
              .filter((f) => /\.(png|jpe?g)$/i.test(f) && !f.startsWith('.'))
              .sort()
              .map((f) => `pictures/${encodeURIComponent(f)}`);
          }
          return `export default ${JSON.stringify(files)};`;
        },
        closeBundle(error?: Error): void {
          if (error) return;
          const picsDir = path.resolve(__dirname, 'pictures');
          const distPics = path.resolve(__dirname, 'dist/pictures');
          if (!fs.existsSync(picsDir) || !fs.existsSync(path.resolve(__dirname, 'dist'))) {
            return;
          }
          fs.mkdirSync(distPics, {recursive: true});
          const files = fs
            .readdirSync(picsDir)
            .filter((f) => /\.(png|jpe?g)$/i.test(f) && !f.startsWith('.'))
            .sort();
          for (const f of files) {
            fs.copyFileSync(path.join(picsDir, f), path.join(distPics, f));
          }
          fs.writeFileSync(
            path.join(distPics, 'manifest.json'),
            JSON.stringify({pictures: files.map((f) => `pictures/${encodeURIComponent(f)}`)}, null, 2)
          );
        },
      },
      // Scans root "songs/" folder for audio tracks, exposes virtual:songs-manifest,
      // and copies them into dist/songs/ for static builds.
      {
        name: 'songs-manifest-plugin',
        resolveId(id: string) {
          if (id === 'virtual:songs-manifest') return '\0virtual:songs-manifest';
          return null;
        },
        load(id: string) {
          if (id !== '\0virtual:songs-manifest') return null;
          const songsDir = path.resolve(__dirname, 'songs');
          let files: string[] = [];
          if (fs.existsSync(songsDir)) {
            files = fs
              .readdirSync(songsDir)
              .filter((f) => /\.(mp3|wav|ogg|m4a|aac|flac|webm)$/i.test(f) && !f.startsWith('.'))
              .sort()
              .map((f) => `songs/${encodeURIComponent(f)}`);
          }
          return `export default ${JSON.stringify(files)};`;
        },
        closeBundle(error?: Error): void {
          if (error) return;
          const songsDir = path.resolve(__dirname, 'songs');
          const distSongs = path.resolve(__dirname, 'dist/songs');
          if (!fs.existsSync(songsDir) || !fs.existsSync(path.resolve(__dirname, 'dist'))) {
            return;
          }
          fs.mkdirSync(distSongs, {recursive: true});
          const files = fs
            .readdirSync(songsDir)
            .filter((f) => /\.(mp3|wav|ogg|m4a|aac|flac|webm)$/i.test(f) && !f.startsWith('.'))
            .sort();
          for (const f of files) {
            fs.copyFileSync(path.join(songsDir, f), path.join(distSongs, f));
          }
          fs.writeFileSync(
            path.join(distSongs, 'manifest.json'),
            JSON.stringify({songs: files.map((f) => `songs/${encodeURIComponent(f)}`)}, null, 2)
          );
        },
      },
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
          // Also copy root boomboxsong.mp3 (case-insensitive) into dist/boomboxsong.mp3 for GitHub Pages
          if (fs.existsSync(distDir)) {
            const rootEntries = fs.readdirSync(__dirname);
            const match = rootEntries.find((f) => f.toLowerCase() === 'boomboxsong.mp3');
            if (match) {
              fs.copyFileSync(path.join(__dirname, match), path.join(distDir, 'boomboxsong.mp3'));
            }
          }
        },
      },
    ],
    // Pre-bundle pre-installed React hook libraries at boot so lazy discovery
    // with HMR disabled cannot split React across mismatched .vite/deps hashes.
    optimizeDeps: {
      include: ['react', 'react-dom', 'react-dom/client', 'lucide-react'],
    },
    resolve: {
      dedupe: ['react', 'react-dom'],
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
