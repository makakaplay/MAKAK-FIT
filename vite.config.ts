import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import type { Plugin } from 'vite';

function localOcrModels(): Plugin {
  const models = new Map(['eng', 'rus'].map(language => {
    const name = language + '.traineddata.gz';
    return ['ocr/' + name, resolve('node_modules', '@tesseract.js-data', language, '4.0.0_best_int', name)];
  }));
  return {
    name: 'local-ocr-models',
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        const file = models.get(request.url?.slice(1) ?? '');
        if (!file) return next();
        void readFile(file).then(data => {
          response.setHeader('Content-Type', 'application/octet-stream');
          response.end(data);
        }).catch(next);
      });
    },
    async generateBundle() {
      for (const [fileName, file] of models) this.emitFile({ type: 'asset', fileName, source: await readFile(file) });
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [react(), localOcrModels()],
  test: { include: ['src/**/*.test.ts'] },
  build: { target: 'safari16.4' },
});
