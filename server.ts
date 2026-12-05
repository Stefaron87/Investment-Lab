import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { handleAssistantAskRequest } from './api/assistant/ask.js';
import { handleCryptoHistoryRequest } from './api/crypto/history.js';
import { handleCryptoNewsRequest } from './api/crypto/news.js';
import { handleCryptoQuotesRequest } from './api/crypto/quotes.js';
import { handleCryptoSearchRequest } from './api/crypto/search.js';
import { handleMacroSyncRequest } from './api/macro/sync.js';
import { handleFundamentalsRequest } from './api/market/fundamentals.js';
import { handleHistoryRequest } from './api/market/history.js';
import { handleOperatorsRequest } from './api/market/operators.js';
import { handleQuotesRequest } from './api/market/quotes.js';
import { handleSearchRequest } from './api/market/search.js';
import { handleStatusRequest } from './api/market/status.js';
import { handleNewsSyncRequest } from './api/news/sync.js';

const PORT = 3000;

async function startServer() {
  const app = express();
  const httpServer = http.createServer(app);
  app.use(express.json({ limit: '256kb' }));

  app.post('/api/assistant/ask', async (req, res) => {
    await handleAssistantAskRequest(req, res);
  });

  app.post('/api/crypto/quotes', async (req, res) => {
    await handleCryptoQuotesRequest(req, res);
  });

  app.post('/api/crypto/history', async (req, res) => {
    await handleCryptoHistoryRequest(req, res);
  });

  app.post('/api/crypto/news', async (req, res) => {
    await handleCryptoNewsRequest(req, res);
  });

  app.get('/api/crypto/search', async (req, res) => {
    await handleCryptoSearchRequest(req, res);
  });

  app.post('/api/market/quotes', async (req, res) => {
    await handleQuotesRequest(req, res);
  });

  app.post('/api/market/history', async (req, res) => {
    await handleHistoryRequest(req, res);
  });

  app.post('/api/market/fundamentals', async (req, res) => {
    await handleFundamentalsRequest(req, res);
  });

  app.post('/api/market/operators', async (req, res) => {
    await handleOperatorsRequest(req, res);
  });

  app.post('/api/news/sync', async (req, res) => {
    await handleNewsSyncRequest(req, res);
  });

  app.post('/api/macro/sync', async (req, res) => {
    await handleMacroSyncRequest(req, res);
  });

  app.get('/api/market/search', async (req, res) => {
    await handleSearchRequest(req, res);
  });

  app.get('/api/market/status', async (req, res) => {
    await handleStatusRequest(req, res);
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
