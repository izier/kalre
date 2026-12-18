import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

export default defineConfig({
  plugins: [react(), {
    name: 'kalre-offline-shell',
    apply: 'build',
    generateBundle(_options, bundle) {
      const assets = Object.keys(bundle).filter((file) => file.startsWith('assets/')).sort().map((file) => `/${file}`);
      const offlineShell = new Set<string>();
      const include = (file: string) => {
        if (offlineShell.has(file) || !bundle[file]) return;
        offlineShell.add(file);
        const chunk = bundle[file];
        if (chunk.type === 'chunk') chunk.imports.forEach(include);
      };
      for (const chunk of Object.values(bundle)) {
        if (chunk.type === 'chunk' && (chunk.isEntry || Object.keys(chunk.modules).some((id) => id.endsWith('/OfflineDrafts.tsx')))) {
          include(chunk.fileName);
        }
        if (chunk.type === 'asset' && chunk.fileName.endsWith('.css')) include(chunk.fileName);
      }
      const worker = readFileSync(new URL('./service-worker.js', import.meta.url), 'utf8');
      const precache = [...offlineShell].sort().map((file) => `/${file}`);
      const id = createHash('sha256').update(worker).update(JSON.stringify([assets, precache])).digest('hex').slice(0, 12);
      this.emitFile({ type: 'asset', fileName: 'sw.js',
        source: worker.replace('__BUILD__', id).replace('__ASSETS__', JSON.stringify(assets)).replace('__PRECACHE__', JSON.stringify(precache)) });
    }
  }],
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:3000',
        changeOrigin: true
      }
    }
  }
});
