import { chromium } from 'playwright-core'
import { canonical, Issue, type Permission } from './model.ts'
import { decode } from './extract.ts'
import { browserLocale, type Network, type Page } from './network.ts'

// Execute reviewed rendering resources in an isolated Chromium context. Chromium
// itself has only a dead loopback proxy. Every fulfilled byte came from Network.
export async function render(page: Page, grant: Permission, network: Network): Promise<Page> {
  if (!grant.browser_assets) throw new Issue('browser_not_approved')
  const resources = new Set(grant.browser_assets)
  const browser = await chromium.launch({
    channel: 'chrome',
    chromiumSandbox: true,
    proxy: { server: 'http://127.0.0.1:9', bypass: '<-loopback>' },
    args: ['--disable-background-networking', '--force-webrtc-ip-handling-policy=disable_non_proxied_udp']
  })
  try {
    const context = await browser.newContext({
      locale: browserLocale(),
      serviceWorkers: 'block',
      acceptDownloads: false,
      permissions: []
    })
    const tab = await context.newPage()
    let count = 0,
      bytes = page.bytes.length
    await context.routeWebSocket('**/*', (socket) => socket.close())
    await context.route('**/*', async (route) => {
      const req = route.request()
      try {
        if (++count > 32 || req.method() !== 'GET' || req.frame() !== tab.mainFrame())
          return await route.abort()
        const target = canonical(req.url())
        if (req.isNavigationRequest()) {
          if (target !== page.url || count !== 1) return await route.abort()
          return await route.fulfill({
            contentType: 'text/html; charset=utf-8',
            body: decode(page),
            headers: {
              'Content-Security-Policy':
                "default-src 'none'; script-src 'self' 'unsafe-inline'; connect-src 'self'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-src 'none'; worker-src 'none'"
            }
          })
        }
        if (
          new URL(target).origin !== new URL(page.url).origin ||
          !resources.has(target) ||
          !['script', 'xhr', 'fetch'].includes(req.resourceType()) ||
          bytes >= 4 * 1024 * 1024
        )
          return await route.abort()
        const r = await network.read(
          target,
          (u) => new URL(u).origin === new URL(page.url).origin && resources.has(u)
        )
        bytes += r.bytes.length
        if (bytes > 4 * 1024 * 1024) return await route.abort()
        await route.fulfill({ contentType: r.headers['content-type'] ?? 'text/plain', body: r.bytes })
      } catch {
        await route.abort().catch(() => {})
      }
    })
    await tab.goto(page.url, { waitUntil: 'load', timeout: 20_000 })
    await tab.waitForFunction(
      () =>
        (document.querySelector<HTMLElement>('main,article') ?? document.body).innerText.trim().length > 100,
      undefined,
      { timeout: 5000 }
    )
    const content = await tab.content()
    if (Buffer.byteLength(content) > 2 * 1024 * 1024) throw new Issue('too_large', 'unsupported')
    return { ...page, bytes: Buffer.from(content), headers: { 'content-type': 'text/html; charset=utf-8' } }
  } finally {
    await browser.close()
  }
}
