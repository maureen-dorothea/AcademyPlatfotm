import fs from 'fs';
import path from 'path';
import express, { type Express, type Request, type Response, type NextFunction } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import type { DbAdapter } from './db/adapter';
import { createAuthRouter } from './routes/auth';
import { createEmployeesRouter } from './routes/employees';
import { createEventsRouter } from './routes/events';
import { createAttendanceRouter } from './routes/attendance';
import { createEvaluationsRouter } from './routes/evaluations';
import { createApprovalsRouter } from './routes/approvals';
import { createAtcRouter } from './routes/atc';
import { createComplianceRouter } from './routes/compliance';
import { createWebhooksRouter } from './routes/webhooks';

export interface CreateAppOptions {
  clientDistDir?: string;
}

export function createApp(db: DbAdapter, options?: CreateAppOptions): Express {
  const app = express();

  app.use(
    helmet({
      contentSecurityPolicy: false,
      frameguard: false,
      crossOriginResourcePolicy: false,
      crossOriginOpenerPolicy: false,
    })
  );
  app.use(cors());
  app.use(express.json({ limit: '5mb' }));
  app.use(express.urlencoded({ extended: true }));

  // 1. Health endpoint
  app.get('/api/health', (_req, res) => {
    res.status(200).json({
      status: 'ok',
      db: db.client,
      timestamp: new Date().toISOString(),
    });
  });

  // 2–8. API Routes
  app.use('/api/auth', createAuthRouter(db));
  app.use('/api/employees', createEmployeesRouter(db));
  app.use('/api/events', createEventsRouter(db));
  app.use('/api', createAttendanceRouter(db));
  app.use('/api/evaluations', createEvaluationsRouter(db));
  app.use('/api/approvals', createApprovalsRouter(db));
  app.use('/api/atc', createAtcRouter(db));
  app.use('/api/compliance', createComplianceRouter(db));
  app.use('/api/webhooks', createWebhooksRouter(db));

  // Unknown API routes return clean 404 JSON
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API_ROUTE_NOT_FOUND' });
  });

  // Serve built client/dist SPA if present
  const clientDistDir =
    options?.clientDistDir ||
    process.env.CLIENT_DIST_DIR ||
    path.resolve(__dirname, '../../client/dist');

  if (fs.existsSync(clientDistDir) && fs.existsSync(path.join(clientDistDir, 'index.html'))) {
    app.use(express.static(clientDistDir));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api')) {
        next();
        return;
      }
      res.sendFile(path.join(clientDistDir, 'index.html'));
    });
  }

  // Global error handler
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const status =
      typeof err === 'object' && err !== null && 'status' in err && typeof (err as { status: unknown }).status === 'number'
        ? (err as { status: number }).status
        : 500;
    const message = err instanceof Error ? err.message : 'Internal server error';
    if (status >= 500 && process.env.NODE_ENV !== 'test') {
      console.error('[API Error]', err);
    }
    res.status(status).json({ error: status >= 500 ? 'INTERNAL_SERVER_ERROR' : 'REQUEST_ERROR', message });
  });

  return app;
}
