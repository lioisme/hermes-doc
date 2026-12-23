export const SITE = {
  name: 'Hermes Router',
  url: 'https://hermesrouter.org',
  title: 'Hermes Router — one OpenAI-compatible endpoint for every provider',
  description:
    'Self-hosted, OpenAI-compatible multi-provider AI gateway in a single Rust binary. Wallet billing, per-user keys, routing, failover and an embedded console.',
  repo: 'https://github.com/lioisme/hermes-router',
  coreRepo: 'https://github.com/lioisme/hermes-core',
  releases: 'https://github.com/lioisme/hermes-router/releases',
  issues: 'https://github.com/lioisme/hermes-router/issues',
  docker: 'ghcr.io/lioisme/hermes-router:latest',
  demo: 'https://tokenrs.cc.cd/',
  license: 'AGPL-3.0-only',
  version: '0.0.4',
  qq: 'https://qm.qq.com/q/4nVsqngg1y',
  telegram: 'https://t.me/+yLS1NDNlAbVmMThl',
} as const

export const OG_LOCALE: Record<string, string> = {
  en: 'en_US',
  'zh-CN': 'zh_CN',
  ja: 'ja_JP',
  ko: 'ko_KR',
  'pt-PT': 'pt_PT',
}

export const LOCALE_PREFIX: Record<string, string> = {
  en: '',
  'zh-CN': '/zh',
  ja: '/ja',
  ko: '/ko',
  'pt-PT': '/pt',
}

export const OG_FILE: Record<string, string> = {
  en: 'en',
  'zh-CN': 'zh',
  ja: 'ja',
  ko: 'ko',
  'pt-PT': 'pt',
}
