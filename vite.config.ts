import fs from 'node:fs';
import path from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';
import { getAllCommercialPagesHtml } from './src/config/commercialHtml.ts';
import { applySeoHtml } from './src/config/routeHtml.ts';

/**
 * Generates static route HTML files after the client build completes so Vercel serves:
 * - /review/index.html with noindex, follow and no canonical to /
 * - /about, /contact, and /services/* with full crawlable HTML, metadata, and JSON-LD
 */
function routeHtmlPlugin(): Plugin {
  let outDir = path.resolve(process.cwd(), 'dist');
  return {
    name: 'jeycyn-route-html',
    apply: 'build',
    configResolved(config) {
      outDir = path.resolve(config.root, config.build.outDir);
    },
    closeBundle() {
      const indexFile = path.join(outDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        const rawHtml = fs.readFileSync(indexFile, 'utf8');
        const reviewDir = path.join(outDir, 'review');
        fs.mkdirSync(reviewDir, { recursive: true });
        fs.writeFileSync(
          path.join(reviewDir, 'index.html'),
          applySeoHtml(rawHtml, { route: 'review' }),
          'utf8'
        );
      }

      for (const page of getAllCommercialPagesHtml()) {
        const target = path.join(outDir, page.fileName);
        fs.mkdirSync(path.dirname(target), { recursive: true });
        fs.writeFileSync(target, page.html, 'utf8');
      }
    },
  };
}

export default defineConfig(() => {
  return {
    plugins: [react(), tailwindcss(), routeHtmlPlugin()],
    resolve: {
      alias: {
        '@': fileURLToPath(new URL('.', import.meta.url)),
      },
    },
    build: {
      rolldownOptions: {
        output: {
          codeSplitting: {
            groups: [
              {
                name: 'react-vendor',
                test: /[\\/]node_modules[\\/](react|react-dom|scheduler)[\\/]/,
                priority: 30,
              },
              {
                name: 'motion-vendor',
                test: /[\\/]node_modules[\\/](motion|motion-dom|framer-motion)[\\/]/,
                priority: 25,
              },
              {
                name: 'supabase-vendor',
                test: /[\\/]node_modules[\\/]@supabase[\\/]/,
                priority: 20,
              },
            ],
          },
        },
      },
    },
    server: {
      allowedHosts: true as const,
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
