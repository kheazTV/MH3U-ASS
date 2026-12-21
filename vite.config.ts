import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';
import { VitePWA } from 'vite-plugin-pwa';
import { viteSingleFile } from 'vite-plugin-singlefile';

export default defineConfig(({ mode }) => {
  const portable = mode === 'portable';
  return {
    base: './',
    plugins: [
      preact(),
      !portable &&
        VitePWA({
          registerType: 'autoUpdate',
          includeAssets: ['favicon.svg'],
          manifest: {
            name: 'MH3U Armor Set Search',
            short_name: 'MH3U-ASS',
            description: 'Armor Set Search for Monster Hunter 3 Ultimate — offline',
            start_url: './',
            scope: './',
            display: 'standalone',
            orientation: 'portrait',
            background_color: '#14161a',
            theme_color: '#14161a',
            icons: [
              { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
              { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
              { src: 'icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
            ],
          },
          workbox: {
            globPatterns: ['**/*.{js,css,html,png,svg,woff2}'],
            navigateFallback: 'index.html',
          },
        }),
      portable && viteSingleFile(),
    ].filter(Boolean),
    build: {
      outDir: portable ? 'dist-portable' : 'dist',
      chunkSizeWarningLimit: 1500,
    },
  };
});
