import type { NextConfig } from 'next'
import createNextIntlPlugin from 'next-intl/plugin'

const withNextIntl = createNextIntlPlugin('./i18n.ts')

const nextConfig: NextConfig = {
  // Enable React Strict Mode for better development warnings
  reactStrictMode: true,

  // Allow images from trusted external sources
  images: {
    remotePatterns: [
      { protocol: 'https', hostname: '*.supabase.co' },
    ],
  },

  // Expose only public env vars to the browser bundle
  env: {
    NEXT_PUBLIC_APP_NAME: 'FreshFlow',
    NEXT_PUBLIC_APP_VERSION: '1.0.0',
  },
}

export default withNextIntl(nextConfig)
