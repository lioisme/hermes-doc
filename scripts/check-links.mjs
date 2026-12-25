import fs from 'node:fs'
import path from 'node:path'
import { DIST, SITE_URL, internalTargets, listHtml, pagePath, resolveTarget } from './lib/site.mjs'

const errors = []
let checked = 0
let external = 0

const llms = path.join(DIST, 'llms.txt')
for (const file of [...listHtml(), llms]) {
  if (pagePath(file) === '/404.html') continue
  const html = fs.readFileSync(file, 'utf8')
  const refs = file === llms
    ? Array.from(html.matchAll(/\]\(([^)]+)\)/g), match => match[1])
    : internalTargets(html)
  if (file === llms && (!refs.length || refs.some(ref => !ref.startsWith(`${SITE_URL}/`)))) {
    errors.push(`llms.txt: expected absolute links under ${SITE_URL}/`)
  }
  for (const link of refs) {
    const ref = link.startsWith(`${SITE_URL}/`) ? link.slice(SITE_URL.length) : link
    if (/^(?:https?:)?\/\//.test(ref) || ref.startsWith('mailto:') || ref.startsWith('data:')) {
      external += 1
      continue
    }
    if (ref.startsWith('#')) continue
    checked += 1
    try {
      if (/[^\x00-\x7F]/.test(decodeURIComponent(ref))) {
        errors.push(`${pagePath(file)} -> ${ref}: non-ASCII URL`)
        continue
      }
    } catch {
      errors.push(`${pagePath(file)} -> ${ref}: malformed URL`)
      continue
    }
    const target = resolveTarget(file, ref)
    if (!target) {
      errors.push(`${pagePath(file)} -> ${ref}: outside dist`)
      continue
    }
    if (typeof target === 'object') {
      errors.push(`${pagePath(file)} -> ${ref}: missing`)
      continue
    }
    if (ref.includes('#') && target.endsWith('.html')) {
      const anchor = decodeURIComponent(ref.split('#')[1])
      if (anchor) {
        const doc = fs.readFileSync(target, 'utf8')
        if (!doc.includes(`id="${anchor}"`) && !doc.includes(`name="${anchor}"`)) {
          errors.push(`${pagePath(file)} -> ${ref}: missing anchor`)
        }
      }
    }
  }

  for (const img of html.matchAll(/<img\b([^>]*)>/g)) {
    if (!/\balt="/.test(img[1])) errors.push(`${pagePath(file)}: image without alt`)
  }
}

if (errors.length) {
  console.log(`FAIL links: ${errors.length} broken of ${checked}`)
  for (const error of errors.slice(0, 80)) console.log(`  - ${error}`)
  process.exit(1)
}
console.log(`PASS links: ${checked} internal refs, ${external} external refs (not fetched)`)
