import { fileURLToPath } from 'node:url';
import { defineConfig } from 'electron-vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import type { Plugin } from 'vite';

const preloadEntry = fileURLToPath(
  new URL('./src/preload/preload.ts', import.meta.url),
);

const productionCspPlugin: Plugin = {
  name: 'inject-production-csp',
  apply: 'build',
  transformIndexHtml(html) {
    const csp = [
      "default-src 'self'",
      "script-src 'self'",
      "style-src 'self'",
      "img-src 'self' data:",
      "font-src 'self'",
      "connect-src 'self'",
      "object-src 'none'",
      "base-uri 'self'",
    ].join('; ');
    return html.replace(
      '<meta name="color-scheme" content="light dark" />',
      `<meta name="color-scheme" content="light dark" />\n    <meta http-equiv="Content-Security-Policy" content="${csp}" />`,
    );
  },
};

export default defineConfig({
  main: {
    build: {
      externalizeDeps: true,
    },
  },
  preload: {
    build: {
      externalizeDeps: false,
      rolldownOptions: {
        input: {
          preload: preloadEntry,
        },
      },
    },
  },
  renderer: {
    plugins: [react(), tailwindcss(), productionCspPlugin],
  },
});
