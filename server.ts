import 'dotenv/config';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import express from 'express';
import { WebSocketServer } from 'ws';
import { CourtroomServer } from './server/courtroomServer.ts';

const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';

async function start() {
  const app = express();
  app.use(express.json());

  const server = http.createServer(app);
  const courtroomServer = new CourtroomServer();
  const picturesDir = path.resolve(process.cwd(), 'pictures');
  const songsDir = path.resolve(process.cwd(), 'songs');

  // Serve root boomboxsong.mp3 directly from project root (or public/) so GitHub mp3 drops work immediately
  app.get('/boomboxsong.mp3', (_req, res) => {
    try {
      const rootEntries = fs.readdirSync(process.cwd());
      const rootMatch = rootEntries.find((f) => f.toLowerCase() === 'boomboxsong.mp3');
      if (rootMatch) {
        res.sendFile(path.resolve(process.cwd(), rootMatch));
        return;
      }
      const publicPath = path.resolve(process.cwd(), 'public', 'boomboxsong.mp3');
      if (fs.existsSync(publicPath)) {
        res.sendFile(publicPath);
        return;
      }
    } catch {
      // fall through to 404
    }
    res.status(404).end();
  });

  // Serve root pictures/ and songs/ folders directly so adding/removing assets takes effect immediately
  app.use('/pictures', express.static(picturesDir));
  app.use('/songs', express.static(songsDir));

  app.get('/api/pictures', (_req, res) => {
    try {
      const files = fs.existsSync(picturesDir)
        ? fs
            .readdirSync(picturesDir)
            .filter((f) => /\.(png|jpe?g)$/i.test(f) && !f.startsWith('.'))
            .sort()
            .map((f) => `pictures/${encodeURIComponent(f)}`)
        : [];
      res.json({ pictures: files });
    } catch {
      res.json({ pictures: [] });
    }
  });

  app.get('/api/songs', (_req, res) => {
    try {
      const files = fs.existsSync(songsDir)
        ? fs
            .readdirSync(songsDir)
            .filter((f) => /\.(mp3|wav|ogg|m4a|aac|flac|webm)$/i.test(f) && !f.startsWith('.'))
            .sort()
            .map((f) => `songs/${encodeURIComponent(f)}`)
        : [];
      res.json({ songs: files });
    } catch {
      res.json({ songs: [] });
    }
  });

  // REST API for public active lobby list
  app.get('/api/lobbies', (_req, res) => {
    res.json({ lobbies: courtroomServer.getPublicLobbies() });
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  // WebSocket server mounted on the same port 3000
  const wss = new WebSocketServer({ server, path: '/ws' });
  wss.on('connection', (ws) => {
    courtroomServer.handleConnection(ws);
  });

  if (isProd) {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Chaotic Courtroom server listening on http://localhost:${PORT}`);
  });

  const shutdown = () => {
    courtroomServer.dispose();
    wss.close();
    server.close(() => process.exit(0));
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

start().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
