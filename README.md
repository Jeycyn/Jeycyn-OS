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

## Deploy

See `docs/DEPLOYMENT_GUIDE.md` (hosting, env vars, Supabase setup) and
`docs/SUPABASE_CMS_SETUP.md` (database, auth, storage). Backups: `docs/BACKUP_AND_RECOVERY.md`.
