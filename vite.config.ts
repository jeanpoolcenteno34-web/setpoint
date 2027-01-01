import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  // Rutas relativas: el build funciona en GitHub Pages (subcarpeta /setpoint/),
  // túneles temporales y cualquier hosting estático sin reescribir rutas.
  base: './',
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'SetPoint — Gestión de Vóley',
        short_name: 'SetPoint',
        description: 'Organiza sesiones, jugadores, equipos, partidos, pagos, caja y estadísticas de tus jornadas de vóley.',
        theme_color: '#0d1b3e',
        background_color: '#f3f5fa',
        display: 'standalone',
        orientation: 'portrait',
        start_url: './',
        scope: './',
        lang: 'es',
        icons: [
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          { src: 'pwa-maskable-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
        ]
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,woff2,png,svg,ico,webmanifest}'],
        cleanupOutdatedCaches: true,
        clientsClaim: true,
        skipWaiting: true,
        navigateFallback: 'index.html'
      },
      devOptions: { enabled: false }
    })
  ],
  server: { port: 5183, host: true, allowedHosts: ['.trycloudflare.com', '.loca.lt'] },
  preview: {
    port: 5183,
    host: true,
    allowedHosts: ['.trycloudflare.com', '.loca.lt'],
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts']
  }
});
