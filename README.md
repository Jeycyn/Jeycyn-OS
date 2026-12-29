# JEYCYN OS

Personal portfolio operating environment for Jeffbyron Onyango (Jeycyn Jeff).
React 19 + TypeScript + Vite + Tailwind 4, an Express server, and a private Supabase CMS at `/admin`.

## Run locally

Requires Node.js 22.18 or newer.

```bash
npm install
cp .env.example .env     # fill in Supabase values (optional: site runs read-only without them)
npm run dev              # http://localhost:3000
```

## Verify before shipping

```bash
npm test && npm run lint && npm run build
```

## Setup & Migrations

1. Copy `.env.example` to `.env`. For `/api/contact` persistence, both `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` must be set explicitly (no fallback to `VITE_SUPABASE_URL`).
2. Review and manually apply SQL migrations in order from `supabase/migrations/`: `0001`–`0004`, then pre-flight checks and `0005` (single-owner hardening & constraints), then `0006` (database-triggered audit log).

## Operational Notes

- Rate limiters and the `/api/contact` idempotency cache are single-instance in-memory stores (reset on restart; not shared across multiple instances).
- If Resend email dispatch fails after a confirmed DB save, the enquiry remains stored with `email_dispatch_status = 'failed'` in `public.cms_contact_enquiries` and appears in the CMS Enquiries Inbox for manual follow-up.
