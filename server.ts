import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import {
  ContactIdempotencyCache,
  extractBearerToken,
  handleContactEnquirySubmission,
  handleDirectResendContactSubmission,
  isAllowedRequestOrigin,
  isEmailRelayConfigured,
  isPublicSupabaseConfigured,
  isServerSupabaseConfigured,
  normalizeConfiguredAppUrl,
  normalizeContactRequestBody,
  parseIntEnv,
  resolveSiteOrigin,
  sanitizeServerLogDetail,
  SlidingWindowRateLimiter,
  verifyOwnerBearerToken,
} from './server/contactApi.ts';
import { handlePublicReviewSubmission } from './server/reviewsApi.ts';
import { renderCommercialRouteHtml } from './src/config/commercialHtml.ts';
import { applySeoHtml, type AppShellRoute } from './src/config/routeHtml.ts';
import { CANONICAL_SITE_ORIGIN, SERVICE_PATHS } from './src/config/site.ts';

const PORT = parseIntEnv(process.env.PORT, 3000, { min: 1, max: 65535 });
const TRUST_PROXY_HOPS = parseIntEnv(process.env.TRUST_PROXY_HOPS, 1, { min: 0, max: 10 });
const IS_PRODUCTION = process.env.NODE_ENV === 'production';

// Content-Security-Policy for the production bundle.
// - Scripts: same-origin only (Vite emits external module scripts, no inline code).
// - Styles: 'unsafe-inline' is required because motion/React set inline style attributes.
// - Supabase: REST/Auth/Storage over https and Realtime over wss.
// - Fonts: Google Fonts CSS + font files (self-host them to tighten this further).
function buildProductionCsp(env: NodeJS.ProcessEnv = process.env): string {
  let supabaseHttps = 'https://*.supabase.co';
  let supabaseWss = 'wss://*.supabase.co';
  const configuredSupabase = normalizeConfiguredAppUrl(env.SUPABASE_URL || env.VITE_SUPABASE_URL);
  if (configuredSupabase) {
    try {
      const parsed = new URL(configuredSupabase);
      supabaseHttps = parsed.origin;
      supabaseWss = `${parsed.protocol === 'https:' ? 'wss:' : 'ws:'}//${parsed.host}`;
    } catch {
      // Keep wildcard fallback if URL cannot be parsed.
    }
  }
  return [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' data: https://fonts.gstatic.com",
    `img-src 'self' data: blob: https:`,
    `media-src 'self' blob: ${supabaseHttps}`,
    `connect-src 'self' ${supabaseHttps} ${supabaseWss}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    'upgrade-insecure-requests',
  ].join('; ');
}

const PRODUCTION_CSP = buildProductionCsp(process.env);

// Note: Rate limiters and idempotency cache are single-instance in-memory structures.
// Restarts clear state and multiple instances do not share counters.
const contactIpRateLimiter = new SlidingWindowRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxRequests: 5,
});

const contactEmailRateLimiter = new SlidingWindowRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxRequests: 3,
});

const contactGlobalEmailRateLimiter = new SlidingWindowRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxRequests: 15,
});

const contactIdempotencyCache = new ContactIdempotencyCache({
  ttlMs: 15 * 60 * 1000,
  maxEntries: 5_000,
});

const reviewIpRateLimiter = new SlidingWindowRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxRequests: 3,
});

const reviewGlobalRateLimiter = new SlidingWindowRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxRequests: 30,
});

function structuredServerLog(
  level: 'info' | 'warn' | 'error',
  event: string,
  meta?: Record<string, unknown>
) {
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

function isAdminPath(pathname: string): boolean {
  return pathname === '/admin' || pathname.startsWith('/admin/');
}

async function startServer() {
  const app = express();
  // Hide framework fingerprint.
  app.disable('x-powered-by');
  // Number of reverse proxies in front of this server (validated integer; prevents NaN).
  app.set('trust proxy', TRUST_PROXY_HOPS);

  if (IS_PRODUCTION && !normalizeConfiguredAppUrl(process.env.APP_URL)) {
    structuredServerLog('warn', 'app_url_missing_in_production', {
      note: 'Set APP_URL to your canonical https origin so link-preview tags are populated safely.',
    });
  }

  // Security headers across all responses
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');

    if (isAdminPath(req.path) || req.path.startsWith('/api/')) {
      res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive');
    }

    if (IS_PRODUCTION) {
      // Production-only: the Vite dev server needs inline scripts for hot reload.
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
      res.setHeader('Content-Security-Policy', PRODUCTION_CSP);
    }

    const allowedOrigin = normalizeConfiguredAppUrl(process.env.CORS_ALLOWED_ORIGIN);
    if (req.path.startsWith('/api/') && allowedOrigin && req.headers.origin === allowedOrigin) {
      res.setHeader('Access-Control-Allow-Origin', allowedOrigin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    }

    if (req.method === 'OPTIONS' && req.path.startsWith('/api/')) {
      res.status(204).end();
      return;
    }
    next();
  });

  app.use('/api', express.json({ limit: '32kb' }));

  // Minimal public readiness probe (no internal configuration flags or environment strings).
  app.get('/api/health', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).json({
      ok: true,
      timestamp: new Date().toISOString(),
    });
  });

  // Owner-only backend readiness endpoint verified via Supabase Auth JWT + active owner row under RLS.
  app.get('/api/admin/status', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const token = extractBearerToken(
      typeof req.headers.authorization === 'string' ? req.headers.authorization : undefined
    );
    if (!token) {
      res.status(401).json({ ok: false, error: 'Authentication required.' });
      return;
    }

    try {
      const verification = await verifyOwnerBearerToken(token, process.env);
      if (!verification.authorized) {
        if (verification.reason === 'unauthenticated') {
          res.status(401).json({ ok: false, error: 'Invalid or expired authentication token.' });
          return;
        }
        if (verification.reason === 'unconfigured' || verification.reason === 'unavailable') {
          res.status(503).json({ ok: false, error: 'Authorization service is temporarily unavailable.' });
          return;
        }
        res.status(403).json({ ok: false, error: 'Owner authorization required.' });
        return;
      }

      res.status(200).json({
        ok: true,
        environment: IS_PRODUCTION ? 'production' : 'development',
        ownerAuthorizationVerified: true,
        adminUsersVerified: true,
        appUrlConfigured: Boolean(normalizeConfiguredAppUrl(process.env.APP_URL)),
        publicSupabaseConfigured: isPublicSupabaseConfigured(process.env),
        serverDbPersistenceConfigured: isServerSupabaseConfigured(process.env),
        emailRelayConfigured: isEmailRelayConfigured(process.env),
      });
    } catch (err) {
      structuredServerLog('error', 'admin_status_exception', {
        message: sanitizeServerLogDetail(err instanceof Error ? err.message : 'Unexpected server error'),
      });
      res.status(503).json({ ok: false, error: 'Authorization service is temporarily unavailable.' });
    }
  });

  app.post('/api/contact', async (req, res) => {
    try {
      const originAllowed = isAllowedRequestOrigin({
        origin: typeof req.headers.origin === 'string' ? req.headers.origin : undefined,
        appUrl: process.env.APP_URL,
        corsAllowedOrigin: process.env.CORS_ALLOWED_ORIGIN,
        requestHost: req.get('host'),
        isProduction: IS_PRODUCTION,
      });

      if (!originAllowed) {
        structuredServerLog('warn', 'contact_origin_rejected', {
          hasOrigin: Boolean(req.headers.origin),
        });
        res.status(403).json({
          ok: false,
          code: 'VALIDATION_ERROR',
          message: 'Cross-origin enquiry submission is not permitted.',
          persisted: false,
          emailDispatched: false,
          emailStatus: 'not_configured',
        });
        return;
      }

      // req.ip honours the validated 'trust proxy' setting above.
      const clientIp = req.ip || req.socket.remoteAddress || 'unknown';

      const normalizedBody = normalizeContactRequestBody(req.body);
      const useDatabaseFlow = isServerSupabaseConfigured(process.env);

      const result = useDatabaseFlow
        ? await handleContactEnquirySubmission({
            body: normalizedBody,
            ip: clientIp,
            userAgent: typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : '',
            rateLimiter: contactIpRateLimiter,
            emailRateLimiter: contactEmailRateLimiter,
            globalEmailRateLimiter: contactGlobalEmailRateLimiter,
            idempotencyCache: contactIdempotencyCache,
            onInternalError: (event, detail) => {
              structuredServerLog('error', event, { detail: sanitizeServerLogDetail(detail) });
            },
          })
        : await handleDirectResendContactSubmission({
            body: normalizedBody,
            ip: clientIp,
            rateLimiter: contactIpRateLimiter,
            emailRateLimiter: contactEmailRateLimiter,
            globalEmailRateLimiter: contactGlobalEmailRateLimiter,
            idempotencyCache: contactIdempotencyCache,
            onInternalError: (event, detail) => {
              structuredServerLog('error', event, { detail: sanitizeServerLogDetail(detail) });
            },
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
        message: sanitizeServerLogDetail(err instanceof Error ? err.message : 'Unexpected server error'),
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

  app.post('/api/reviews', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const originAllowed = isAllowedRequestOrigin({
        origin: typeof req.headers.origin === 'string' ? req.headers.origin : undefined,
        appUrl: process.env.APP_URL,
        corsAllowedOrigin: process.env.CORS_ALLOWED_ORIGIN,
        requestHost: req.get('host'),
        isProduction: IS_PRODUCTION,
      });

      if (!originAllowed) {
        structuredServerLog('warn', 'review_origin_rejected', {
          hasOrigin: Boolean(req.headers.origin),
        });
        res.status(403).json({
          ok: false,
          code: 'VALIDATION_ERROR',
          message: 'Cross-origin review submission is not permitted.',
        });
        return;
      }

      const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
      const result = await handlePublicReviewSubmission({
        body: req.body,
        ip: clientIp,
        env: process.env,
        rateLimiter: reviewIpRateLimiter,
        globalRateLimiter: reviewGlobalRateLimiter,
        onInternalError: (event, detail) => {
          structuredServerLog('error', event, { detail: sanitizeServerLogDetail(detail) });
        },
      });

      if (result.body.retryAfterSeconds) {
        res.setHeader('Retry-After', String(result.body.retryAfterSeconds));
      }

      structuredServerLog(result.body.ok ? 'info' : 'warn', 'public_review_processed', {
        code: result.body.code,
        status: result.httpStatus,
      });

      res.status(result.httpStatus).json(result.body);
    } catch (err) {
      structuredServerLog('error', 'public_review_exception', {
        message: sanitizeServerLogDetail(err instanceof Error ? err.message : 'Unexpected server error'),
      });
      res.status(500).json({
        ok: false,
        code: 'DATABASE_ERROR',
        message: 'Unexpected server error while processing review.',
      });
    }
  });

  // Always return JSON 404 for unknown API endpoints instead of SPA HTML fallback.
  app.use('/api', (_req, res) => {
    res.status(404).json({ ok: false, error: 'API route not found.' });
  });

  const httpServer = http.createServer(app);

  const staticRoot = IS_PRODUCTION
    ? path.resolve(process.cwd(), 'dist')
    : path.resolve(process.cwd(), 'public');

  const serveExplicitTextAsset = (
    routePath: string,
    fileName: string,
    contentType: string
  ) => {
    app.get(routePath, (_req, res) => {
      const target = path.join(staticRoot, fileName);
      if (!fs.existsSync(target)) {
        res.status(404).type('text/plain; charset=utf-8').send('Not Found');
        return;
      }
      res.setHeader('Content-Type', contentType);
      res.setHeader('Cache-Control', 'public, max-age=3600');
      res.sendFile(target);
    });
  };

  serveExplicitTextAsset('/robots.txt', 'robots.txt', 'text/plain; charset=utf-8');
  serveExplicitTextAsset('/sitemap.xml', 'sitemap.xml', 'application/xml; charset=utf-8');
  serveExplicitTextAsset(
    '/site.webmanifest',
    'site.webmanifest',
    'application/manifest+json; charset=utf-8'
  );

  app.get('/index.html', (_req, res) => {
    res.redirect(301, '/');
  });

  const commercialRoutePaths = [
    '/about',
    '/about/',
    '/contact',
    '/contact/',
    ...SERVICE_PATHS.flatMap((p) => [p, `${p}/`]),
  ];
  app.get(commercialRoutePaths, (req, res) => {
    const siteOrigin =
      resolveSiteOrigin({
        appUrl: process.env.APP_URL,
        isProduction: IS_PRODUCTION,
        protocol: req.protocol,
        host: req.get('host'),
      }) || CANONICAL_SITE_ORIGIN;
    const html = renderCommercialRouteHtml(req.path, siteOrigin);
    if (!html) {
      res.status(404).type('text/plain; charset=utf-8').send('Not Found');
      return;
    }
    res.setHeader('Cache-Control', 'no-cache');
    res.status(200).type('html').send(html);
  });

  if (!IS_PRODUCTION) {
    // Dynamically import Vite only in development so production startup stays lean.
    const { createServer: createViteServer } = await import('vite');
    // Share the app's HTTP server for the HMR WebSocket; the preview proxy only forwards this port.
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR === 'true' ? false : { server: httpServer },
      },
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

    const sendAppShell = (
      req: express.Request,
      res: express.Response,
      options: { route: AppShellRoute }
    ) => {
      const indexFile = path.join(distDir, 'index.html');
      if (!fs.existsSync(indexFile)) {
        res.status(503).send('Production build missing. Run npm run build first.');
        return;
      }
      const siteOrigin =
        resolveSiteOrigin({
          appUrl: process.env.APP_URL,
          isProduction: IS_PRODUCTION,
          protocol: req.protocol,
          host: req.get('host'),
        }) || CANONICAL_SITE_ORIGIN;
      const html = applySeoHtml(fs.readFileSync(indexFile, 'utf8'), {
        route: options.route,
        siteOrigin,
      });
      res.setHeader('Cache-Control', options.route === 'admin' ? 'no-store' : 'no-cache');
      if (options.route === 'admin') {
        res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive');
      } else if (options.route === 'review') {
        res.setHeader('X-Robots-Tag', 'noindex, follow');
      }
      res.status(200).type('html').send(html);
    };

    app.get('/', (req, res) => {
      sendAppShell(req, res, { route: 'home' });
    });

    app.get(['/review', '/review/'], (req, res) => {
      sendAppShell(req, res, { route: 'review' });
    });

    app.get(['/admin', '/admin/*'], (req, res) => {
      sendAppShell(req, res, { route: 'admin' });
    });

    app.use((req, res) => {
      res.setHeader('X-Robots-Tag', 'noindex, nofollow');
      res.setHeader('Cache-Control', 'no-cache');
      const isReadableMethod = req.method === 'GET' || req.method === 'HEAD';
      const hasFileExtension = Boolean(path.extname(req.path));
      const wantsHtml = req.accepts(['html', 'text', 'json']) === 'html';
      const notFoundFile = path.join(distDir, '404.html');

      if (isReadableMethod && !hasFileExtension && wantsHtml && fs.existsSync(notFoundFile)) {
        res.status(404).type('html').sendFile(notFoundFile);
        return;
      }

      res.status(404).type('text/plain; charset=utf-8').send('Not Found');
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    structuredServerLog('info', 'server_listening', {
      port: PORT,
      trustProxyHops: TRUST_PROXY_HOPS,
      mode: IS_PRODUCTION ? 'production' : 'development',
      appUrlConfigured: Boolean(normalizeConfiguredAppUrl(process.env.APP_URL)),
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
