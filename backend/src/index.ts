import 'dotenv/config';
import { env } from './lib/env';
import express, { Request, Response, NextFunction } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { authMiddleware } from './lib/auth';
import { authRouter } from './routes/auth';
import { uploadRouter } from './routes/upload';
import { campaignRouter } from './routes/campaigns';
import { senderRouter } from './routes/senders';
import { webhookRouter } from './routes/webhooks';
import { prisma } from './lib/prisma';
import { emailQueue } from './lib/queue';

const app = express();

app.use(helmet());
app.use(cors({ origin: env.CORS_ORIGIN, credentials: true }));

// Rate limiting (in-memory, per IP)
const rateMap = new Map<string, { count: number; reset: number }>();
app.use((req: Request, res: Response, next: NextFunction) => {
  const ip = req.ip || 'unknown';
  const now = Date.now();
  const entry = rateMap.get(ip);
  if (!entry || now > entry.reset) {
    rateMap.set(ip, { count: 1, reset: now + 900000 });
    return next();
  }
  if (entry.count >= 100) return res.status(429).json({ error: 'Too many requests' });
  entry.count++;
  next();
});

// Request logging
app.use((req: Request, res: Response, next: NextFunction) => {
  const start = Date.now();
  res.on('finish', () => {
    console.log(`${req.method} ${req.url} ${res.statusCode} ${Date.now() - start}ms`);
  });
  next();
});

app.use(express.json({ limit: '1mb' }));

// Health check
app.get('/health', (_req, res) => res.json({ status: 'ok', uptime: process.uptime() }));

// Routes
app.use('/api/auth', authRouter);
app.use('/api/webhooks', webhookRouter);
app.use('/api/upload', authMiddleware, uploadRouter);
app.use('/api/campaigns', authMiddleware, campaignRouter);
app.use('/api/senders', authMiddleware, senderRouter);

// Global error handler
app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
  console.error('Unhandled error:', err.message);
  res.status(500).json({ error: env.NODE_ENV === 'production' ? 'Internal server error' : err.message });
});

const server = app.listen(env.PORT, () => console.log(`Backend running on :${env.PORT}`));

// Graceful shutdown
const shutdown = async () => {
  console.log('Shutting down...');
  server.close();
  await emailQueue.close();
  await prisma.$disconnect();
  process.exit(0);
};
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
