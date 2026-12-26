import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import {
  handleContactEnquirySubmission,
  isEmailRelayConfigured,
  isServerSupabaseConfigured,
  SlidingWindowRateLimiter,
} from './server/contactApi.ts';

const PORT = Number(process.env.PORT ?? 3000);
const IS_PRODUCTION = process.env.NODE_ENV === 'production';

// Content-Security-Policy for the production bundle.
// - Scripts: same-origin only (Vite emits external module scripts, no inline code).
// - Styles: 'unsafe-inline' is required because motion/React set inline style attributes.
// - Supabase: REST/Auth/Storage over https and Realtime over wss.
// - Fonts: Google Fonts CSS + font files (self-host them to tighten this further).
const PRODUCTION_CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' data: https://fonts.gstatic.com",
  "img-src 'self' data: blob: https://*.supabase.co",
  "media-src 'self' blob: https://*.supabase.co",
  "connect-src 'self' https://*.supabase.co wss://*.supabase.co",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  'upgrade-insecure-requests',
].join('; ');

/**
 * The public origin of this site (https://yourdomain.com), used in link-preview tags.
 * Prefers an explicit APP_URL; otherwise derives it from the request, accepting only a sane Host.
 */
function siteOriginFor(req: express.Request): string {
  const configured = (process.env.APP_URL ?? '').trim().replace(/\/+$/, '');
  if (/^https?:\/\/[a-z0-9.-]+(:\d{1,5})?$/i.test(configured)) return configured;
  const host = req.get('host') ?? '';
  return /^[a-z0-9.-]+(:\d{1,5})?$/i.test(host) ? `${req.protocol}://${host}` : '';
}

const contactRateLimiter = new SlidingWindowRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxRequests: 5,
});

function structuredServerLog(level: 'info' | 'warn' | 'error', event: string, meta?: Record<string, unknown>) {
  const payload = {
    ts: new Date().toISOString(),
    level,
    scope: 'server',
    event,
    ...(meta ? { meta } : {}),
  };
  if (level === 'error') {
    console.error(JSON.stringify(payload));
  } else {
    console.info(JSON.stringify(payload));
  }
}

async function startServer() {
  const app = express();
  // Hide framework fingerprint.
  app.disable('x-powered-by');
  // Number of reverse proxies in front of this server (Cloud Run / Render / Railway = 1).
  // req.ip is then derived from the proxy-appended X-Forwarded-For entry, which clients cannot forge.
  // Override with TRUST_PROXY_HOPS if your platform adds more proxies (e.g. a CDN in front).
  app.set('trust proxy', Number(process.env.TRUST_PROXY_HOPS ?? 1));

  // Security headers across all responses
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');

    if (IS_PRODUCTION) {
      // Production-only: the Vite dev server needs inline scripts for hot reload.
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
      res.setHeader('Content-Security-Policy', PRODUCTION_CSP);
    }

    const allowedOrigin = process.env.CORS_ALLOWED_ORIGIN?.trim();
    if (req.path.startsWith('/api/') && allowedOrigin && req.headers.origin === allowedOrigin) {
      res.setHeader('Access-Control-Allow-Origin', allowedOrigin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    }

    if (req.method === 'OPTIONS' && req.path.startsWith('/api/')) {
      res.status(204).end();
      return;
    }
    next();
  });

  app.use('/api', express.json({ limit: '32kb' }));

  app.get('/api/health', (_req, res) => {
    const publicUrl = (process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || '').trim();
    const publicAnon = (process.env.VITE_SUPABASE_ANON_KEY || '').trim();
    const publicSupabaseConfigured =
      Boolean(publicUrl.startsWith('https://') || publicUrl.startsWith('http://')) &&
      !publicUrl.includes('YOUR_PROJECT_REF') &&
      publicAnon.length >= 12 &&
      !publicAnon.includes('YOUR_SUPABASE_ANON_KEY');

    res.status(200).json({
      ok: true,
      timestamp: new Date().toISOString(),
      environment: IS_PRODUCTION ? 'production' : 'development',
      publicSupabaseConfigured,
      serverDbPersistenceConfigured: isServerSupabaseConfigured(process.env),
      emailRelayConfigured: isEmailRelayConfigured(process.env),
    });
  });

  app.post('/api/contact', async (req, res) => {
    try {
      // req.ip honours the 'trust proxy' setting above. Never read X-Forwarded-For directly:
      // the left-most value is supplied by the client and can be rotated to dodge rate limits.
      const clientIp = req.ip || req.socket.remoteAddress || 'unknown';

      const result = await handleContactEnquirySubmission({
        body: req.body,
        ip: clientIp,
        userAgent: typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : '',
        rateLimiter: contactRateLimiter,
      });

      if (result.body.retryAfterSeconds) {
        res.setHeader('Retry-After', String(result.body.retryAfterSeconds));
      }

      structuredServerLog(result.body.ok ? 'info' : 'warn', 'contact_enquiry_processed', {
        code: result.body.code,
        status: result.httpStatus,
        persisted: result.body.persisted,
        emailStatus: result.body.emailStatus,
      });

      res.status(result.httpStatus).json(result.body);
    } catch (err) {
      structuredServerLog('error', 'contact_enquiry_exception', {
        message: err instanceof Error ? err.message : 'Unexpected server error',
      });
      res.status(500).json({
        ok: false,
        code: 'DATABASE_ERROR',
        message: 'Unexpected server error while processing enquiry.',
        persisted: false,
        emailDispatched: false,
        emailStatus: 'not_configured',
      });
    }
  });

  if (!IS_PRODUCTION) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(
      '/assets',
      express.static(path.join(distDir, 'assets'), {
        maxAge: '1y',
        immutable: true,
      })
    );
    app.use(express.static(distDir, { index: false }));
    app.get('*', (req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        // Share-preview tags (og:image etc.) need absolute URLs, so fill in this site's origin.
        const html = fs
          .readFileSync(indexFile, 'utf8')
          .split('__SITE_ORIGIN__')
          .join(siteOriginFor(req));
        res.setHeader('Cache-Control', 'no-cache');
        res.type('html').send(html);
      } else {
        res.status(503).send('Production build missing. Run npm run build first.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    structuredServerLog('info', 'server_listening', {
      port: PORT,
      mode: IS_PRODUCTION ? 'production' : 'development',
      serverDbConfigured: isServerSupabaseConfigured(process.env),
      emailRelayConfigured: isEmailRelayConfigured(process.env),
    });
  });
}

startServer().catch((err) => {
  structuredServerLog('error', 'server_boot_failed', {
    message: err instanceof Error ? err.message : String(err),
  });
  process.exit(1);
});
