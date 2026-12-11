import { defineConfig } from 'vite';
import { resolve } from 'node:path';
import { stackPages } from './src/stack/stack-plugin.js';

export default defineConfig({
  cacheDir: '.vite-cache',
  plugins: [stackPages(), {
    name: 'scrollo-route-alias',
    configureServer(server) {
      server.middlewares.use((request, _response, next) => {
        const url = new URL(request.url, 'http://vite.local');
        if (/^\/scrollo\/?$/.test(url.pathname)) request.url = `/scroll/${url.search}`;
        next();
      });
    },
    generateBundle: {
      order: 'post',
      handler(_options, bundle) {
        const page = bundle['scroll/index.html'];
        if (page?.type !== 'asset') this.error('Missing built Scrollo page');
        this.emitFile({ type: 'asset', fileName: 'scrollo/index.html', source: page.source });
      },
    },
  }],
  build: {
    rollupOptions: {
      input: {
        pitchdeck: resolve(import.meta.dirname, 'pitchdeck/index.html'),
        events: resolve(import.meta.dirname, 'events/index.html'),
        demoday: resolve(import.meta.dirname, 'demoday/index.html'),
        scroll: resolve(import.meta.dirname, 'scroll/index.html'),
        main: resolve(import.meta.dirname, 'index.html'),
        proposed: resolve(import.meta.dirname, 'proposed/index.html'),
        leadgen: resolve(import.meta.dirname, 'leadgen/index.html'),
        playground: resolve(import.meta.dirname, 'playground.html'),
        memo: resolve(import.meta.dirname, 'practice/memo/index.html'),
        howWeBuild: resolve(import.meta.dirname, 'how-we-build/index.html'),
        useCases: resolve(import.meta.dirname, 'use-cases/index.html'),
        cat: resolve(import.meta.dirname, 'cat/index.html'),
        catPlayground: resolve(import.meta.dirname, 'cat/playground.html'),
      },
    },
  },
});
