import path from 'node:path';
import fs from 'node:fs';
import dotenv from 'dotenv';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { logger } from 'hono/logger';
import { serve } from '@hono/node-server';
import { authRoutes } from './routes/auth';
import { syncRoutes } from './routes/sync';
import { skinRoutes } from './routes/skin';
import { initDatabase } from './db/database';

// Automatically load .env file if available
const currentDir = import.meta.dirname || process.cwd();
const candidateEnvFiles = [
  path.resolve(process.cwd(), '.env'),
  path.resolve(process.cwd(), 'apps/server/.env'),
  path.resolve(currentDir, '.env'),
  path.resolve(currentDir, '../.env'),
  path.resolve(currentDir, '../../.env')
];
for (const envFile of candidateEnvFiles) {
  if (fs.existsSync(envFile)) {
    try {
      dotenv.config({ path: envFile });
      console.log(`[Blocko Server] Loaded environment variables from ${envFile}`);
      break;
    } catch (e) {
      console.warn(`[Blocko Server] Failed to parse env file ${envFile}:`, e);
    }
  }
}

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
app.route('/api/skins', skinRoutes);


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
