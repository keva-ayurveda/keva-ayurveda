import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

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
  plugins: [react()],
  server: { port: 5173 },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules/')) return;
          const name = packageName(id);
          if (name.startsWith('@tiptap/') || name.startsWith('prosemirror-') || EDITOR_PACKAGES.has(name))
            return 'editor';
          if (name.startsWith('@tanstack/')) return 'query';
          if (name.startsWith('@supabase/')) return 'supabase';
          return VENDOR_CHUNKS[name];
        },
      },
    },
  },
});
