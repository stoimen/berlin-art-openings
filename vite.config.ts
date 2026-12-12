import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { visualizer } from 'rollup-plugin-visualizer';

const repository = process.env.GITHUB_REPOSITORY;
const base = repository ? `/${repository.split('/')[1]}/` : '/';

export default defineConfig({
  base,
  plugins: [
    react(),
    process.env.ANALYZE ? visualizer({ open: true, filename: 'dist/bundle-stats.html' }) : null,
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: 'auto',
      includeAssets: [
        'icons/favicon-32.png',
        'icons/favicon-48.png',
        'icons/apple-touch-icon-152.png',
        'icons/apple-touch-icon-167.png',
        'icons/icon-192.png',
        'icons/icon-512.png',
        'icons/icon-maskable-512.png',
        'icons/apple-touch-icon.png',
        'offline.html',
        'data/events.json',
        'data/venues.json',
      ],
      manifest: {
        name: 'Berlin Art Openings',
        short_name: 'Art Openings',
        description: 'Mobile-first Berlin exhibition openings calendar with nearby ranking and offline support.',
        theme_color: '#ffffff',
        background_color: '#ffffff',
        display: 'standalone',
        start_url: '.',
        scope: '.',
        icons: [
          {
            src: 'icons/icon-192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: 'icons/icon-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: 'icons/icon-maskable-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg,json}'],
        navigateFallback: 'offline.html',
        cleanupOutdatedCaches: true,
        runtimeCaching: [
          {
            // Fonts are not precached (all Unicode subsets would be); cache the ones actually used.
            urlPattern: ({ url }) => url.pathname.endsWith('.woff2'),
            handler: 'CacheFirst',
            options: {
              cacheName: 'berlin-art-openings-fonts',
              expiration: { maxEntries: 12, maxAgeSeconds: 60 * 60 * 24 * 365 },
            },
          },
          {
            // OpenStreetMap tiles: keep recently viewed areas for offline use, refreshing in the
            // background (the OSM tile policy asks clients to cache, but not for too long).
            urlPattern: ({ url }) => url.hostname === 'tile.openstreetmap.org',
            handler: 'StaleWhileRevalidate',
            options: {
              cacheName: 'berlin-art-openings-osm-tiles',
              expiration: { maxEntries: 400, maxAgeSeconds: 60 * 60 * 24 * 7 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
          {
            urlPattern: ({ url }) =>
              url.pathname.endsWith('/data/events.json') || url.pathname.endsWith('/data/venues.json'),
            handler: 'NetworkFirst',
            options: {
              cacheName: 'berlin-art-openings-data',
              networkTimeoutSeconds: 4,
              expiration: {
                maxEntries: 6,
                maxAgeSeconds: 60 * 60 * 24,
              },
              cacheableResponse: {
                statuses: [0, 200],
              },
            },
          },
        ],
      },
    }),
  ],
});
