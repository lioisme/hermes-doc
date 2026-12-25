import { createRequire } from 'node:module'
import { chromium } from 'playwright-core'
import { findChrome, serveDist } from './lib/site.mjs'

const require = createRequire(import.meta.url)
const axePath = require.resolve('axe-core/axe.min.js')
const server = await serveDist(0)
const browser = await chromium.launch({ executablePath: findChrome(), headless: true })
const errors = []
const pages = [
  ['/', 'light'],
  ['/', 'dark'],
  ['/zh/', 'light'],
  ['/guide/quickstart.html', 'light'],
  ['/migrate/newapi.html', 'light'],
  ['/reference/drivers.html', 'light'],
]

for (const [route, scheme] of pages) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, colorScheme: scheme })
  const page = await context.newPage()
  page.on('pageerror', error => errors.push(`${route}: ${error.message}`))
  await page.goto(`${server.url}${route}`, { waitUntil: 'networkidle', timeout: 60000 })
  // VitePress sets the theme switch title in a post-hydration effect.
  await page.locator('.VPNavBarAppearance .VPSwitchAppearance[title]:not([title=""])').waitFor({ timeout: 15000 })
  await page.addScriptTag({ path: axePath })
  const result = await page.evaluate(async () => {
    return await window.axe.run(document, {
      runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] },
    })
  })
  const bad = result.violations.filter((v) => ['critical', 'serious'].includes(v.impact))
  if (bad.length) {
    for (const violation of bad) {
      errors.push(`${route} (${scheme}): ${violation.id} [${violation.impact}] ${violation.help} (${violation.nodes.length} nodes)`)
      for (const node of violation.nodes) console.error(`${node.target.join(' ')}: ${node.failureSummary}`)
    }
  }
  console.log(`${route} (${scheme}): ${result.violations.length} violations, ${bad.length} critical/serious`)
  await context.close()
}

await browser.close()
await server.close()

if (errors.length) {
  console.log(`FAIL a11y: ${errors.length}`)
  for (const error of errors.slice(0, 40)) console.log(`  - ${error}`)
  process.exit(1)
}
console.log('PASS a11y: no critical or serious WCAG A/AA violations')
