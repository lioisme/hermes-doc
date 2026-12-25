import fs from 'node:fs'
import path from 'node:path'
import { chromium } from 'playwright-core'
import { ROOT, findChrome } from './lib/site.mjs'

const demo = 'https://tokenrs.cc.cd'
const assetsDir = path.resolve(ROOT, '..', 'hermes-router', 'docs', 'assets')
const routes = { landing: '/', models: '/models', rankings: '/rankings', ecosystem: '/ecosystem' }
const live = process.argv.includes('--live')
const executablePath = live && findChrome()
if (live) {
  if (!executablePath) throw new Error('Chromium is required for --live')
  fs.accessSync(executablePath, fs.constants.X_OK)
} else {
  for (const name of Object.keys(routes)) {
    const file = path.join(assetsDir, `${name}.png`)
    if (!fs.statSync(file, { throwIfNoEntry: false })?.isFile()) {
      throw new Error(`incomplete local screenshot set: missing ${file}; no images changed`)
    }
    fs.accessSync(file, fs.constants.R_OK)
  }
}

const parent = path.join(ROOT, 'private', 'shots-raw')
fs.mkdirSync(parent, { recursive: true })
const workDir = fs.mkdtempSync(path.join(parent, 'capture-'))
const report = { startedAt: new Date().toISOString(), source: live ? demo : assetsDir, items: [], errors: [] }
let browser
try {
  if (live) browser = await chromium.launch({ executablePath, headless: true })
  for (const [name, route] of Object.entries(routes)) {
    const file = `${name}.png`
    const dst = path.join(workDir, file)
    if (live) {
      const page = await browser.newPage({
        viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1,
        colorScheme: 'light', reducedMotion: 'reduce', locale: 'en-US',
      })
      try {
        const response = await page.goto(demo + route, { waitUntil: 'domcontentloaded', timeout: 45000 })
        if (!response?.ok() || page.url() !== demo + route) throw new Error(`unexpected response for ${route}`)
        await page.waitForFunction(() => document.body?.innerText.length > 300, null, { timeout: 45000 })
        if (!/tokenrs/i.test(`${await page.title()} ${await page.locator('body').innerText()}`)) {
          throw new Error(`missing Tokenrs marker on ${route}`)
        }
        await page.screenshot({ path: dst, fullPage: false })
      } finally {
        await page.close()
      }
    } else {
      fs.copyFileSync(path.join(assetsDir, file), dst)
    }
    report.items.push({ route, file, bytes: fs.statSync(dst).size })
  }
} catch (error) {
  report.errors.push(error.message)
  throw error
} finally {
  await browser?.close()
  fs.writeFileSync(path.join(workDir, 'report.json'), JSON.stringify(report, null, 2), { mode: 0o600 })
  console.log(`Review images and provenance before publishing: ${workDir}`)
}
