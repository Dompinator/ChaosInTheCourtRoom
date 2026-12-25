import 'dotenv/config';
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
