import tailwindcss from '@tailwindcss/vite'

const publishableKey = process.env.NUXT_PUBLIC_CLERK_PUBLISHABLE_KEY?.trim() || ''

export default defineNuxtConfig({
  compatibilityDate: '2026-11-27',
  modules: publishableKey
    ? ['@nuxt/eslint', '@clerk/nuxt']
    : ['@nuxt/eslint'],
  runtimeConfig: {
    clerk: { secretKey: '' },
    public: {
      clerkConfigured: Boolean(publishableKey),
      clerk: { publishableKey, signInUrl: '/sign-in', signUpUrl: '/sign-up', afterSignOutUrl: '/' },
    },
  },
  css: ['~/assets/css/main.css', '~/assets/css/public.css'],
  app: { head: { htmlAttrs: { lang: 'en' } } },
  routeRules: {
    '/dashboard': { headers: { 'X-Robots-Tag': 'noindex, nofollow' } },
    '/dashboard/**': { headers: { 'X-Robots-Tag': 'noindex, nofollow' } },
  },
  devtools: { enabled: false },
  typescript: { strict: true },
  vite: { plugins: [tailwindcss()] },
  nitro: {
    preset: 'cloudflare-module',
    cloudflare: { deployConfig: true, nodeCompat: true },
  },
})
