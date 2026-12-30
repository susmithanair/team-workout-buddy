import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { loadEnv } from 'vite'
import { defineConfig } from 'vitest/config'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const configuredSupabaseKey = process.env.VITE_SUPABASE_ANON_KEY ?? env.VITE_SUPABASE_ANON_KEY
  if (configuredSupabaseKey && isServiceRoleKey(configuredSupabaseKey)) {
    throw new Error('VITE_SUPABASE_ANON_KEY must be a public anon/publishable key, not a service-role key.')
  }

  const repositoryName = process.env.GITHUB_REPOSITORY?.split('/').pop() || 'team-workout-buddy'
  const base = process.env.GITHUB_ACTIONS === 'true' ? `/${repositoryName}/` : '/'

  return {
    base,
    plugins: [
      react(),
      VitePWA({
        registerType: 'autoUpdate',
        injectRegister: 'auto',
        includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
        manifest: {
          name: 'Team Workout Buddy',
          short_name: 'Workout Buddy',
          description:
            'Shared workouts with individual scaling. Saved on this phone and available offline.',
          theme_color: '#16382b',
          background_color: '#efe7d6',
          display: 'standalone',
          orientation: 'portrait',
          start_url: base,
          scope: base,
          lang: 'en',
          icons: [
            {
              src: 'pwa-192x192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: 'pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: 'maskable-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          globPatterns: ['**/*.{js,css,html,svg,png,ico,webmanifest}'],
          navigateFallback: 'index.html',
        },
      }),
    ],
    test: {
      environment: 'node',
      include: ['src/**/*.test.ts', 'scripts/**/*.test.mjs'],
      coverage: {
        provider: 'v8',
        include: ['src/**/*.{ts,tsx}', 'scripts/**/*.mjs'],
        exclude: ['**/*.test.*', '**/*.d.ts'],
        reporter: ['text', 'lcov'],
        thresholds: {
          statements: 44.9,
          branches: 44.4,
          functions: 39,
          lines: 46.3,
        },
      },
    },
  }
})

function isServiceRoleKey(key: string): boolean {
  if (/service[_-]?role|sb_secret_/iu.test(key)) return true
  const payload = key.split('.')[1]
  if (!payload) return false
  try {
    const claims: unknown = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'))
    return Boolean(
      claims
      && typeof claims === 'object'
      && 'role' in claims
      && claims.role === 'service_role',
    )
  } catch {
    return false
  }
}
