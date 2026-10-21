import { defineConfig, envField } from 'astro/config'
import { loadEnv } from 'vite'

import mkcert from 'vite-plugin-mkcert'

import UnoCSS from 'unocss/astro'

import node from '@astrojs/node'
import vue from '@astrojs/vue'
import AstroPWA from '@vite-pwa/astro'

const mode = process.env.NODE_ENV ?? 'development'

const { APP_HOST, APP_PORT, APP_SITE, APP_BASE } = loadEnv(mode, process.cwd(), '')

const basePath = `${(APP_BASE ?? '/').replace(/\/$/, '')}/`

export default defineConfig({
  output: 'server',
  server:
    mode === 'production'
      ? undefined
      : {
          host: APP_HOST,
          port: Number(APP_PORT ?? 8080),
        },
  site: APP_SITE,
  base: basePath,
  env: {
    schema: {
      // Read at runtime (not inlined into the bundle); provide it via the
      // container environment so the key can be rotated without a rebuild.
      PANAHON_API_KEY: envField.string({ context: 'server', access: 'secret', optional: true }),
    },
  },
  security: {
    checkOrigin: false,
  },
  integrations: [
    vue({ appEntrypoint: '/src/pages/_app' }),
    UnoCSS(),
    AstroPWA({
      // Keep the web manifest (installability) but retire the offline service
      // worker: the app is SSR and renders live data, so precaching (11+ MB)
      // only slows first load. Existing registrations unregister on update.
      selfDestroying: true,
      injectRegister: null,
      base: basePath,
      includeAssets: ['favicon.ico'],
      manifest: {
        name: 'Manila Observatory - Panahon',
        short_name: 'MO - Panahon',
        theme_color: '#ffffff',
        description: 'Manila Observatory - Panahon website',
        icons: [
          {
            src: 'pwa-64x64.png',
            sizes: '64x64',
            type: 'image/png',
          },
          {
            src: 'pwa-192x192.png',
            sizes: '192x192',
            type: 'image/png',
          },
          {
            src: 'pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png',
          },
          {
            src: 'maskable-icon-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      pwaAssets: {
        config: true,
      },
    }),
  ],
  vite: {
    plugins: [mkcert()],
    server: {
      proxy: {
        '/panahon': {
          target: 'https://panahon.observatory.ph',
          changeOrigin: true,
          secure: true,
          rewrite: (path) => path.replace(/^\/panahon/, ''),
        },
      },
    },
  },
  adapter: node({
    mode: 'standalone',
  }),
})
