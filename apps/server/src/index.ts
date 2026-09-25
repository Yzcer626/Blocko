import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { logger } from 'hono/logger';
import { serve } from '@hono/node-server';
import { authRoutes } from './routes/auth';
import { syncRoutes } from './routes/sync';
import { initDatabase } from './db/database';

export const app = new Hono();

// Global Middlewares
app.use('*', logger());
app.use(
  '*',
  cors({
    origin: '*',
    allowMethods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    allowHeaders: ['Content-Type', 'Authorization'],
    exposeHeaders: ['Content-Length'],
    maxAge: 600
  })
);

// Mount API routes
app.route('/api/auth', authRoutes);
app.route('/api/sync', syncRoutes);

// Health check endpoint
app.get('/api/health', (c) => {
  return c.json({
    status: 'ok',
    version: '0.1.0',
    service: 'blocko-server',
    time: Date.now()
  });
});

// Auto initialize SQLite DB
initDatabase();

// Start Node server if executed directly
const PORT = Number(process.env.PORT) || 3000;
if (process.env.NODE_ENV !== 'test') {
  serve({ fetch: app.fetch, port: PORT }, (info) => {
    console.log(`[Blocko Server] Started at http://localhost:${info.port}`);
  });
}

export default app;
