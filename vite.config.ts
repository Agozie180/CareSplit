import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
// @ts-expect-error local server plugin is JavaScript
import { apiPlugin } from './scripts/api.mjs';
export default defineConfig({
  plugins: [react(), apiPlugin()],
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
    fs: {
      deny: [
        '.env',
        '.env.*',
        '*.{crt,pem,key}',
        '**/.git/**',
        '**/.secrets/**',
        '**/.data/**',
        '**/tools/**',
        '**/target/**',
      ],
    },
  },
  build: { chunkSizeWarningLimit: 1800 },
});
