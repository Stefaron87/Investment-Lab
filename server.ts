import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { handleAssistantAskRequest } from './api/assistant/ask.js';
import { handleCryptoRouter } from './api/crypto.js';
import { handleMacroSyncRequest } from './api/macro/sync.js';
import { handleMarketRouter } from './api/market.js';
import { handleNewsSyncRequest } from './api/news/sync.js';

const PORT = 3000;

async function startServer() {
  const app = express();
  const httpServer = http.createServer(app);
  app.use(express.json({ limit: '256kb' }));

  app.post('/api/assistant/ask', async (req, res) => {
    await handleAssistantAskRequest(req, res);
  });

  app.all('/api/crypto', async (req, res) => {
    await handleCryptoRouter(
      {
        method: req.method,
        url: req.originalUrl || req.url,
        headers: req.headers,
        query: req.query as Record<string, unknown>,
        body: req.body,
      },
      res
    );
  });

  app.all('/api/crypto/:action', async (req, res) => {
    await handleCryptoRouter(
      {
        method: req.method,
        url: req.originalUrl || req.url,
        headers: req.headers,
        query: { ...(req.query as Record<string, unknown>), action: req.params.action },
        body: req.body,
      },
      res
    );
  });

  app.all('/api/market', async (req, res) => {
    await handleMarketRouter(
      {
        method: req.method,
        url: req.originalUrl || req.url,
        headers: req.headers,
        query: req.query as Record<string, unknown>,
        body: req.body,
      },
      res
    );
  });

  app.all('/api/market/:action', async (req, res) => {
    await handleMarketRouter(
      {
        method: req.method,
        url: req.originalUrl || req.url,
        headers: req.headers,
        query: { ...(req.query as Record<string, unknown>), action: req.params.action },
        body: req.body,
      },
      res
    );
  });

  app.post('/api/news/sync', async (req, res) => {
    await handleNewsSyncRequest(req, res);
  });

  app.post('/api/macro/sync', async (req, res) => {
    await handleMacroSyncRequest(req, res);
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: { server: httpServer },
        ws: { server: httpServer },
        allowedHosts: true,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build non trovata.');
      }
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Investment Lab server in ascolto su http://0.0.0.0:${PORT}`);
  });
}

startServer();
