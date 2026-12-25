import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { sentryVitePlugin } from '@sentry/vite-plugin';

/**
 * Source maps go to Sentry only when a build has SENTRY_AUTH_TOKEN (Vercel). They are written hidden (no
 * reference from the bundles), uploaded, then deleted, so nothing readable is ever served. A build without
 * the token has no maps and no Sentry step. Org and project come from SENTRY_ORG / SENTRY_PROJECT.
 */
const sentryUpload = !!process.env.SENTRY_AUTH_TOKEN;

/** Vendor groups that change on their own cadence, so a release of app code never busts their cache. */
const VENDOR_CHUNKS: Record<string, string> = {
  react: 'react',
  'react-dom': 'react',
  scheduler: 'react',
  'react-router': 'react',
  'react-router-dom': 'react',
  '@remix-run/router': 'react',
  '@tanstack/react-query': 'query',
  '@tanstack/query-core': 'query',
  'lucide-react': 'icons',
};

/** Tiptap and everything it pulls in: only the rich-text editor pages load this chunk. */
const EDITOR_PACKAGES = new Set([
  'orderedmap',
  'w3c-keyname',
  'rope-sequence',
  'crelt',
  'linkifyjs',
  'linkify-it',
  'markdown-it',
  'punycode',
  'punycode.js',
]);

/** Package name from a resolved module id (pnpm nests the real package under a second node_modules). */
function packageName(id: string): string {
  const rest = id.split('node_modules/').pop() ?? '';
  const parts = rest.split('/');
  return parts[0]?.startsWith('@') ? `${parts[0]}/${parts[1]}` : (parts[0] ?? '');
}

export default defineConfig({
  plugins: [
    react(),
    ...(sentryUpload
      ? [
          sentryVitePlugin({
            org: process.env.SENTRY_ORG,
            project: process.env.SENTRY_PROJECT,
            authToken: process.env.SENTRY_AUTH_TOKEN,
            telemetry: false,
            sourcemaps: { filesToDeleteAfterUpload: ['./dist/**/*.map'] },
          }),
        ]
      : []),
  ],
  server: { port: 5173 },
  build: {
    sourcemap: sentryUpload ? 'hidden' : false,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules/')) return;
          const name = packageName(id);
          if (name.startsWith('@tiptap/') || name.startsWith('prosemirror-') || EDITOR_PACKAGES.has(name))
            return 'editor';
          if (name.startsWith('@tanstack/')) return 'query';
          if (name.startsWith('@sentry/') || name.startsWith('@sentry-internal/')) return 'sentry';
          if (name.startsWith('@supabase/')) return 'supabase';
          return VENDOR_CHUNKS[name];
        },
      },
    },
  },
});
