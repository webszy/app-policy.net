import withNuxt from './.nuxt/eslint.config.mjs'

export default withNuxt({
  ignores: ['.wrangler/**', '.pnpm-store/**', 'worker-configuration.d.ts'],
})
