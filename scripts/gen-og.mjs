import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { chromium } from 'playwright-core'

const root = path.resolve(import.meta.dirname, '..')
const outDir = path.join(root, 'docs', 'public', 'og')
fs.mkdirSync(outDir, { recursive: true })

const icon = fs.readFileSync(path.join(root, 'docs', 'public', 'icon.svg')).toString('base64')
const iconUri = `data:image/svg+xml;base64,${icon}`

const locales = {
  en: {
    headline: 'One endpoint.<br>Every provider.',
    sub: 'Self-hosted, OpenAI-compatible AI gateway in a single Rust binary.',
    stats: ['12 drivers', '4 protocols', '2 + 3 policies', '1 binary'],
    eyebrow: 'Self-hosted AI gateway',
  },
  zh: {
    headline: '一个端点。<br>接通所有提供商。',
    sub: '自托管、OpenAI 兼容的 AI 网关，单个 Rust 二进制。',
    stats: ['12 驱动', '4 协议', '2 + 3 策略', '1 二进制'],
    eyebrow: '自托管 AI 网关',
  },
  ja: {
    headline: 'ひとつのエンドポイント。<br>すべてのプロバイダーへ。',
    sub: 'セルフホスト型・OpenAI 互換 AI ゲートウェイ。単一の Rust バイナリ。',
    stats: ['12 ドライバー', '4 プロトコル', '2 + 3 ポリシー', '1 バイナリ'],
    eyebrow: 'セルフホスト AI ゲートウェイ',
  },
  ko: {
    headline: '하나의 엔드포인트.<br>모든 공급자.',
    sub: '셀프 호스팅 OpenAI 호환 AI 게이트웨이. 단일 Rust 바이너리.',
    stats: ['12 드라이버', '4 프로토콜', '2 + 3 정책', '1 바이너리'],
    eyebrow: '셀프 호스팅 AI 게이트웨이',
  },
  pt: {
    headline: 'Um endpoint.<br>Todos os provedores.',
    sub: 'Gateway de IA auto-alojado e compatível com OpenAI num único binário Rust.',
    stats: ['12 drivers', '4 protocolos', '2 + 3 políticas', '1 binário'],
    eyebrow: 'Gateway de IA auto-alojado',
  },
}

function findChrome() {
  if (process.env.CHROME_PATH && fs.existsSync(process.env.CHROME_PATH)) return process.env.CHROME_PATH
  const base = path.join(os.homedir(), 'Library', 'Caches', 'ms-playwright')
  if (!fs.existsSync(base)) return null
  const stack = [base]
  while (stack.length) {
    const dir = stack.pop()
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) stack.push(full)
      else if (['Google Chrome for Testing', 'Chromium', 'chrome'].includes(entry.name)) return full
    }
  }
  return null
}

function html(locale) {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<style>
  *{box-sizing:border-box}
  body{margin:0;width:1200px;height:630px;background:#FAF9F6;color:#141210;
    font-family:Inter,-apple-system,BlinkMacSystemFont,"PingFang SC","Hiragino Sans","Noto Sans KR",sans-serif;
    -webkit-font-smoothing:antialiased}
  .frame{position:absolute;inset:0;padding:56px 64px 44px;display:flex;flex-direction:column;justify-content:space-between;
    border:1px solid rgba(20,18,16,.14)}
  .bar{position:absolute;left:0;top:0;width:8px;height:100%;background:#D34516}
  .top{display:flex;align-items:center;gap:18px}
  .mark{width:64px;height:64px}
  .name{font-size:28px;font-weight:650;letter-spacing:-.03em}
  .eyebrow{margin-left:auto;font-family:"SF Mono",ui-monospace,monospace;font-size:11px;letter-spacing:.16em;
    text-transform:uppercase;color:#6E6458}
  .headline{font-size:62px;line-height:1.04;letter-spacing:-.045em;font-weight:650;max-width:1000px}
  .sub{margin-top:18px;font-size:21px;line-height:1.45;color:#3B342C;max-width:920px}
  .bottom{display:flex;align-items:center;gap:24px;border-top:1px solid rgba(20,18,16,.14);padding-top:18px;
    font-family:"SF Mono",ui-monospace,monospace;font-size:12px;letter-spacing:.06em;color:#6E6458}
  .bottom .site{margin-left:auto;color:#141210}
  .dot{width:6px;height:6px;border-radius:50%;background:#D34516}
</style></head>
<body><div class="bar"></div><div class="frame">
  <div class="top">
    <img class="mark" src="${iconUri}" alt="">
    <div class="name">Hermes Router</div>
    <div class="eyebrow">${locales[locale].eyebrow}</div>
  </div>
  <div>
    <div class="headline">${locales[locale].headline}</div>
    <div class="sub">${locales[locale].sub}</div>
  </div>
  <div class="bottom">
    <span class="dot"></span>
    ${locales[locale].stats.map((s) => `<span>${s}</span>`).join('')}
    <span class="site">hermesrouter.org</span>
  </div>
</div></body></html>`
}

const exe = findChrome()
if (!exe) {
  console.error('no Chromium executable found')
  process.exit(2)
}

const browser = await chromium.launch({ executablePath: exe, headless: true })
const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 })
for (const locale of Object.keys(locales)) {
  await page.setContent(html(locale), { waitUntil: 'load' })
  await page.evaluate(() => document.fonts.ready)
  const file = path.join(outDir, `${locale}.png`)
  await page.screenshot({ path: file, clip: { x: 0, y: 0, width: 1200, height: 630 } })
  console.log(locale, fs.statSync(file).size)
}
await browser.close()
