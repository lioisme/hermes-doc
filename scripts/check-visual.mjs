import fs from 'node:fs'
import path from 'node:path'
import { chromium } from 'playwright-core'
import { ROOT, findChrome, serveDist } from './lib/site.mjs'

const server = await serveDist(0)
const browser = await chromium.launch({ executablePath: findChrome(), headless: true })
const parent = path.join(ROOT, 'private', 'shots-raw')
fs.mkdirSync(parent, { recursive: true })
const outDir = fs.mkdtempSync(path.join(parent, 'visual-'))
const errors = []

const routes = ['/', '/zh/', '/ja/', '/ko/', '/pt/', '/guide/quickstart.html', '/migrate/newapi.html', '/reference/drivers.html']
const viewports = [
  { width: 1440, height: 1000, label: '1440' },
  { width: 768, height: 1024, label: '768' },
  { width: 390, height: 844, label: '390' },
]

for (const route of routes) {
  for (const viewport of viewports) {
    const scheme = route === '/' && viewport.width === 1440 ? 'dark' : 'light'
    const context = await browser.newContext({ viewport, colorScheme: scheme })
    const page = await context.newPage()
    await page.goto(`${server.url}${route}`, { waitUntil: 'networkidle', timeout: 60000 })
    await page.evaluate(() => document.fonts.ready)
    const overflow = await page.evaluate(() => {
      const width = window.innerWidth
      const pageOverflow = document.documentElement.scrollWidth > width + 1
      const elements = [...document.querySelectorAll('body *')]
        .filter((el) => {
          if (el.closest('.VPSidebar, .VPNavBar, .header-anchor')) return false
          let parent = el.parentElement
          while (parent) {
            const overflowX = getComputedStyle(parent).overflowX
            if (overflowX === 'auto' || overflowX === 'scroll') return false
            parent = parent.parentElement
          }
          const rect = el.getBoundingClientRect()
          return rect.width > 0 && (rect.right > width + 1 || rect.left < -1)
        })
        .slice(0, 6)
        .map((el) => `${el.tagName.toLowerCase()}.${(el.className || '').toString().split(' ').slice(0, 2).join('.')} right=${Math.round(el.getBoundingClientRect().right)}`)
      return { pageOverflow, elements }
    })
    const name = `${route.replace(/[^a-z0-9]+/gi, '_') || 'root'}-${viewport.label}-${scheme}.png`
    await page.screenshot({ path: path.join(outDir, `visual-${name}`), fullPage: false })
    if (overflow.pageOverflow) errors.push(`${route} @${viewport.label}: page horizontal scroll`)
    if (overflow.elements.length) errors.push(`${route} @${viewport.label}: overflow ${overflow.elements.join('; ')}`)
    await context.close()
  }
}

await browser.close()
await server.close()

if (errors.length) {
  console.log(`FAIL visual: ${errors.length}`)
  for (const error of errors.slice(0, 40)) console.log(`  - ${error}`)
  process.exit(1)
}
console.log('PASS visual: no page horizontal scroll, no overflowing elements outside scroll containers')
