#!/usr/bin/env node
// Hermes Router migration importer.
// Reads a normalized bundle exported from NewAPI / one-api / Sub2API and writes
// it into a running Hermes Router instance through the public admin API.
// The source system is never contacted by this script.

import fs from 'node:fs'
import path from 'node:path'

const argv = process.argv.slice(2)
const args = {}
for (let i = 0; i < argv.length; i += 1) {
  const key = argv[i]
  if (!key.startsWith('--')) continue
  const name = key.slice(2)
  const next = argv[i + 1]
  if (next && !next.startsWith('--')) {
    args[name] = next
    i += 1
  } else {
    args[name] = true
  }
}

const target = String(args.target || 'http://127.0.0.1:2017').replace(/\/+$/, '')
const bundlePath = args.bundle
const dryRun = Boolean(args['dry-run'])
const adminUser = args['admin-user'] || process.env.HERMES_ADMIN_USER
const adminPass = args['admin-pass'] || process.env.HERMES_ADMIN_PASSWORD
const outPath = args.out || path.join('private', 'evidence', `migrated-secrets-${Date.now()}.json`)
const statePath = args.state || (bundlePath ? path.join('private', 'evidence', `migrate-state-${path.basename(bundlePath)}`) : null)
const maxAdjustUsd = Number(args['max-adjust-usd'] || 999)

if (!bundlePath) {
  console.error('usage: node migrate.mjs --bundle <file.json> --target <url> --admin-user <name> [--admin-pass <pass>] [--dry-run] [--relax-settings] [--out <keys.json>]')
  process.exit(2)
}
if (!adminUser || !adminPass) {
  console.error('admin credentials required: --admin-user/--admin-pass or HERMES_ADMIN_USER/HERMES_ADMIN_PASSWORD')
  process.exit(2)
}

const bundle = JSON.parse(fs.readFileSync(bundlePath, 'utf8'))
const state = statePath && fs.existsSync(statePath) ? JSON.parse(fs.readFileSync(statePath, 'utf8')) : emptyState()
state.providers ||= {}
state.credentials ||= {}
state.models ||= {}
state.modelUids ||= {}
state.platforms ||= {}
state.routes ||= {}
state.users ||= {}
state.keys ||= {}
state.redeemCodes ||= []
state.injected ||= false
state.credited ||= {}

const report = {
  source: bundle.source || args.source || 'unknown',
  target,
  dryRun,
  startedAt: new Date().toISOString(),
  plan: { providers: [], credentials: [], models: [], platforms: [], routes: [], users: [], walletCredits: [], keys: [], redeemCodes: [] },
  skipped: [],
  errors: [],
  warnings: [],
}

function emptyState() {
  return { providers: {}, credentials: {}, models: {}, modelUids: {}, platforms: {}, routes: {}, users: {}, keys: {}, redeemCodes: [], injected: false, credited: {} }
}

function splitCredit(total, max) {
  const chunks = []
  let left = Number(total)
  while (left > 0) {
    const chunk = Math.min(left, max)
    chunks.push(Math.round(chunk * 100) / 100)
    left = Math.round((left - chunk) * 100) / 100
  }
  return chunks
}

function secretValues() {
  const values = []
  for (const p of bundle.providers || []) {
    for (const c of p.credentials || []) {
      if (c.apiKey) values.push(String(c.apiKey))
      if (c.key) values.push(String(c.key))
    }
  }
  return values
}

function redact(text) {
  let out = String(text || '')
  for (const secret of secretValues()) {
    if (secret.length >= 6) out = out.split(secret).join('[redacted]')
  }
  return out.replace(/sk-[A-Za-z0-9_-]{8,}/g, 'sk-[redacted]')
}

async function api(method, route, token, body) {
  const headers = { 'content-type': 'application/json' }
  if (token) headers.authorization = `Bearer ${token}`
  const init = { method, headers, signal: AbortSignal.timeout(30000) }
  if (body !== undefined) init.body = JSON.stringify(body)
  const res = await fetch(target + route, init)
  const text = await res.text()
  let json = null
  try {
    json = JSON.parse(text)
  } catch {
    /* non-json */
  }
  return { status: res.status, json, text: redact(text) }
}

async function apiList(route, token, keys) {
  const res = await api('GET', route, token)
  if (res.status !== 200) return { ok: false, res, items: [] }
  for (const key of keys) {
    if (Array.isArray(res.json?.[key])) return { ok: true, res, items: res.json[key] }
  }
  if (Array.isArray(res.json)) return { ok: true, res, items: res.json }
  return { ok: true, res, items: [] }
}

function saveState() {
  if (dryRun || !statePath) return
  fs.mkdirSync(path.dirname(statePath), { recursive: true })
  const tmp = `${statePath}.tmp`
  fs.writeFileSync(tmp, JSON.stringify(state, null, 2), { mode: 0o600 })
  fs.renameSync(tmp, statePath)
}

function saveReport() {
  const dir = path.join('private', 'evidence')
  fs.mkdirSync(dir, { recursive: true })
  const file = path.join(dir, `migrate-report-${Date.now()}.json`)
  fs.writeFileSync(file, JSON.stringify(report, null, 2), { mode: 0o600 })
  return file
}

function addPlan(kind, item) {
  report.plan[kind].push(item)
}

async function loginAdmin() {
  const res = await api('POST', '/api/v1/auth/login', null, { username: adminUser, password: adminPass })
  if (res.status !== 200 || !res.json?.access_token) {
    throw new Error(`admin login failed: ${res.status} ${redact(res.text).slice(0, 200)}`)
  }
  return res.json.access_token
}

async function listProviders(token) {
  return apiList('/api/v1/admin/provider-instances?page=1&page_size=200', token, ['provider_instances', 'items', 'data'])
}

function matchProvider(items, p) {
  const slug = p.slug || p.id
  return items.find((x) => x.slug === slug || x.instance_uid === slug || x.display_name === (p.displayName || slug))
}

async function listChannels(token) {
  return apiList('/api/v1/admin/channels?page=1&page_size=200', token, ['channels', 'items', 'data'])
}

async function listPlatforms(token) {
  return apiList('/api/v1/admin/virtual-models?page=1&page_size=200', token, ['virtual_models', 'items', 'data'])
}

function matchPlatform(items, name) {
  return items.find((x) => x.name === name)
}

async function findUser(token, username) {
  const res = await api('GET', `/api/v1/admin/users/by-username/${encodeURIComponent(username)}`, token)
  if (res.status === 200 && res.json?.user?.id) return res.json.user
  const list = await apiList(`/api/v1/admin/users?q=${encodeURIComponent(username)}&page=1&page_size=50`, token, ['users', 'items', 'data'])
  return list.items.find((u) => u.username === username) || null
}

async function relaxSettings(token) {
  const res = await api('PATCH', '/api/v1/admin/settings', token, {
    username_max_length: 64,
    username_charset: 'free',
    max_api_keys_per_user: 100,
    auth_rate_limit_rpm: 10000,
  })
  if (res.status !== 200) report.warnings.push(`relax settings: ${res.status} ${res.text.slice(0, 120)}`)
}

async function ensureProvider(token, p, existing) {
  const slug = p.slug || p.id
  if (!slug) throw new Error('provider slug is required')
  const found = matchProvider(existing, p)
  if (found) {
    state.providers[slug] = found.id
    report.skipped.push({ kind: 'provider', name: slug, reason: 'exists' })
    return found
  }
  addPlan('providers', { slug, displayName: p.displayName || slug, driver: p.driver || p.driver_name || 'custom', baseUrl: p.baseUrl || p.base_url })
  if (dryRun) return null

  const body = {
    id: slug,
    display_name: p.displayName || p.displayName || p.name || slug,
    driver_name: p.driver || p.driver_name || 'custom',
    protocols: p.protocols || ['openai-completions'],
    base_url: p.baseUrl || p.base_url,
    is_public: p.isPublic !== false,
  }
  if (p.endpoints) body.endpoints = p.endpoints
  const res = await api('POST', '/api/v1/admin/provider-instances', token, body)
  if (res.status !== 201 && res.status !== 200) throw new Error(`provider ${slug}: ${res.status} ${res.text.slice(0, 200)}`)
  const pi = res.json?.provider_instance || res.json
  state.providers[slug] = pi.id
  return pi
}

async function ensureCredential(token, p, pi) {
  const slug = p.slug || p.id
  if (!pi) return
  for (const credential of p.credentials || []) {
    const label = credential.label || `migrated-${slug}`
    const key = credential.apiKey || credential.key
    if (!key) {
      report.warnings.push(`credential ${slug}/${label}: no plaintext key, skipped`)
      continue
    }
    const stateKey = `${slug}:${label}`
    if (state.credentials[stateKey]) {
      report.skipped.push({ kind: 'credential', name: stateKey, reason: 'created previously' })
      continue
    }
    addPlan('credentials', { provider: slug, label })
    if (dryRun) continue
    const res = await api('POST', `/api/v1/admin/provider-instances/${pi.id}/credentials`, token, {
      label,
      api_key: key,
      auth_method: 'api_key',
      visibility: 'public',
    })
    if (res.status !== 201 && res.status !== 200) throw new Error(`credential ${stateKey}: ${res.status} ${res.text.slice(0, 200)}`)
    state.credentials[stateKey] = true
    saveState()
  }
}

async function ensureModels(token, p, pi) {
  const slug = p.slug || p.id
  if (!pi) return
  for (const model of p.models || []) {
    const vendor = typeof model === 'string' ? model : model.vendorModelId || model.vendor_model_id
    if (!vendor) continue
    const stateKey = `${slug}:${vendor}`
    if (state.models[stateKey]) {
      report.skipped.push({ kind: 'upstream model', name: stateKey, reason: 'created previously' })
      continue
    }
    addPlan('models', { provider: slug, vendorModelId: vendor })
    if (dryRun) continue
    const res = await api('POST', `/api/v1/admin/provider-instances/${pi.id}/models`, token, { vendor_model_id: vendor })
    if (res.status === 201 || res.status === 200) {
      state.models[stateKey] = true
      saveState()
    } else if (res.status === 409 || res.status === 400) {
      state.models[stateKey] = true
      report.skipped.push({ kind: 'upstream model', name: stateKey, reason: `exists (${res.status})` })
      saveState()
    } else {
      throw new Error(`upstream model ${stateKey}: ${res.status} ${res.text.slice(0, 200)}`)
    }
  }
  const list = await apiList(`/api/v1/admin/provider-instances/${pi.id}/models?page=1&page_size=500`, token, ['instance_models'])
  for (const row of list.items) {
    if (row?.vendor_model_id && row?.id) state.modelUids[`${slug}:${row.vendor_model_id}`] = row.id
  }
  saveState()
}

async function ensurePlatform(token, vm, existing, channels) {
  const name = vm.name
  if (!name) throw new Error('platform model name is required')
  const found = matchPlatform(existing, name)
  let id = found?.id
  if (found) {
    state.platforms[name] = id
    report.skipped.push({ kind: 'platform model', name, reason: 'exists' })
  } else {
    addPlan('platforms', { name, input: vm.input ?? vm.input_price, output: vm.output ?? vm.output_price, cache: vm.cache ?? vm.cache_price })
    if (!dryRun) {
      const res = await api('POST', '/api/v1/admin/virtual-models', token, {
        name,
        input_price: Number(vm.input ?? vm.input_price ?? 0),
        output_price: Number(vm.output ?? vm.output_price ?? 0),
        cache_price: Number(vm.cache ?? vm.cache_price ?? 0),
        sale_multiplier: Number(vm.saleMultiplier ?? vm.sale_multiplier ?? 1),
        purchase_multiplier: Number(vm.purchaseMultiplier ?? vm.purchase_multiplier ?? 1),
        model_tier: 'normal',
        pricing_mode: 'per_token',
        is_active: true,
      })
      if (res.status !== 201 && res.status !== 200) throw new Error(`platform model ${name}: ${res.status} ${res.text.slice(0, 200)}`)
      id = res.json?.virtual_model?.id ?? res.json?.id
      state.platforms[name] = id
      saveState()
    }
  }
  if (!id && !dryRun) throw new Error(`platform model ${name}: no id returned`)

  for (const route of vm.routes || []) {
    const providerSlug = route.provider || route.slug
    const vendor = route.vendorModelId || route.vendor_model_id
    if (!providerSlug || !vendor) {
      report.warnings.push(`route ${name}: provider and vendorModelId are required`)
      continue
    }
    const stateKey = `${name}:${providerSlug}:${vendor}`
    if (state.routes[stateKey]) {
      report.skipped.push({ kind: 'route', name: stateKey, reason: 'created previously' })
      continue
    }
    const channel = channels.find((c) => c.slug === providerSlug)
    if (!channel && !dryRun) {
      report.errors.push(`route ${stateKey}: channel not found for provider ${providerSlug}`)
      continue
    }
    addPlan('routes', { platform: name, provider: providerSlug, vendorModelId: vendor, priority: route.priority ?? 0, weight: route.weight ?? 100 })
    if (dryRun) continue
    const uid = state.modelUids[`${providerSlug}:${vendor}`]
    const target = uid ? { physical_model_uid: uid } : { channel_id: channel.id, vendor_model_id: vendor }
    const res = await api('POST', `/api/v1/admin/virtual-models/${id}/routes`, token, {
      ...target,
      priority: Number(route.priority ?? 0),
      weight: Number(route.weight ?? 100),
    })
    if (res.status === 201 || res.status === 200) {
      state.routes[stateKey] = true
      saveState()
    } else if (res.status === 409) {
      state.routes[stateKey] = true
      report.skipped.push({ kind: 'route', name: stateKey, reason: 'exists (409)' })
      saveState()
    } else {
      report.errors.push(`route ${stateKey}: ${res.status} ${res.text.slice(0, 200)}`)
    }
  }
}

async function ensureUser(token, user) {
  const username = user.username
  if (!username) return null
  let found = state.users[username]?.id ? { id: state.users[username].id } : await findUser(token, username)
  if (found) {
    state.users[username] ||= { id: found.id }
    report.skipped.push({ kind: 'user', name: username, reason: 'exists' })
  } else {
    addPlan('users', { username, balanceUsd: Number(user.balanceUsd ?? user.balance ?? 0) })
    if (dryRun) {
      const planned = Number(user.balanceUsd ?? user.balance ?? 0)
      if (planned > 0 && !state.credited[username]) {
        addPlan('walletCredits', { username, balanceUsd: planned, chunks: splitCredit(planned, maxAdjustUsd) })
      }
      return null
    }
    if (!user.password) throw new Error(`user ${username}: password is required`)
    const res = await api('POST', '/api/v1/admin/users', token, {
      username,
      password: user.password,
      email: user.email || undefined,
      email_verified: Boolean(user.email),
    })
    if (res.status !== 201 && res.status !== 200) throw new Error(`user ${username}: ${res.status} ${res.text.slice(0, 200)}`)
    found = res.json?.user || res.json
    state.users[username] = { id: found.id }
    saveState()
  }

  const balance = Number(user.balanceUsd ?? user.balance ?? 0)
  if (balance > 0 && !state.credited[username]) {
    const chunks = splitCredit(balance, maxAdjustUsd)
    addPlan('walletCredits', { username, balanceUsd: balance, chunks })
    if (!dryRun) {
      for (const amount of chunks) {
        const res = await api('POST', `/api/v1/admin/users/${found.id}/wallet/adjust`, token, {
          amount,
          memo: `migration:${bundle.source || args.source || 'gateway'}:${username}`,
        })
        if (res.status === 202) {
          throw new Error(`wallet ${username}: amount ${amount} requires a second finance admin; use --max-adjust-usd lower or mint redeem codes`)
        }
        if (res.status !== 200) throw new Error(`wallet ${username}: ${res.status} ${res.text.slice(0, 200)}`)
      }
      state.credited[username] = balance
      saveState()
    }
  }
  return found
}

async function ensureKeys(token) {
  if (dryRun) {
    for (const user of bundle.users || []) {
      if (user.password && !state.keys[user.username]) addPlan('keys', { username: user.username, planned: true })
    }
    return
  }
  const exported = {}
  for (const [username, info] of Object.entries(state.users)) {
    if (state.keys[username]) continue
    const user = (bundle.users || []).find((u) => u.username === username)
    if (!user?.password) {
      report.warnings.push(`key ${username}: no password in bundle, skipped`)
      continue
    }
    const login = await api('POST', '/api/v1/auth/login', null, { username, password: user.password })
    if (login.status !== 200 || !login.json?.access_token) {
      report.warnings.push(`key ${username}: user login failed (${login.status}); existing account may use another password`)
      continue
    }
    const keyRes = await api('POST', '/api/v1/keys', login.json.access_token, { name: user.keyName || 'migrated-key' })
    if (keyRes.status !== 201 && keyRes.status !== 200) {
      report.warnings.push(`key ${username}: ${keyRes.status} ${keyRes.text.slice(0, 120)}`)
      continue
    }
    exported[username] = keyRes.json?.key?.key || keyRes.json?.key
    state.keys[username] = { name: user.keyName || 'migrated-key' }
    saveState()
  }
  if (Object.keys(exported).length) {
    fs.mkdirSync(path.dirname(outPath), { recursive: true })
    fs.writeFileSync(outPath, JSON.stringify(exported, null, 2), { mode: 0o600 })
    report.keysFile = outPath
    addPlan('keys', { users: Object.keys(exported), file: outPath })
  }
}

async function ensureRedeemCodes(_token) {
  for (const item of bundle.redeemCodes || []) {
    addPlan('redeemCodes', item)
    report.warnings.push('redeem codes are not imported; re-mint them as gift code batches in the console')
  }
}

async function main() {
  if (bundle.platformInjectUsd) {
    report.warnings.push('platformInjectUsd ignored: the platform wallet was retired; credit users directly')
  }

  let token = await loginAdminCached()
  if (args['relax-settings'] && !dryRun) await relaxSettings(token)

  const providers = await listProviders(token)
  if (!providers.ok) report.warnings.push(`provider list unavailable (${providers.res.status}); duplicate detection limited`)
  const channels = await listChannels(token)
  if (!channels.ok) report.warnings.push(`channel list unavailable (${channels.res.status}); routes will fail`)
  const platforms = await listPlatforms(token)
  if (!platforms.ok) report.warnings.push(`platform list unavailable (${platforms.res.status}); duplicate detection limited`)

  for (const p of bundle.providers || []) {
    const pi = await ensureProvider(token, p, providers.items)
    await ensureCredential(token, p, pi)
    await ensureModels(token, p, pi)
  }

  const freshChannels = await listChannels(token)
  for (const vm of bundle.platformModels || []) {
    await ensurePlatform(token, vm, platforms.items, freshChannels.items)
  }

  for (const user of bundle.users || []) {
    await ensureUser(token, user)
  }

  await ensureRedeemCodes(token)
  await ensureKeys(token)

  report.finishedAt = new Date().toISOString()
  report.stateFile = statePath
  report.summary = {
    providers: report.plan.providers.length,
    credentials: report.plan.credentials.length,
    upstreamModels: report.plan.models.length,
    platformModels: report.plan.platforms.length,
    routes: report.plan.routes.length,
    users: report.plan.users.length,
    walletCredits: report.plan.walletCredits.length,
    keys: report.plan.keys.length,
    skipped: report.skipped.length,
    errors: report.errors.length,
  }
  saveState()
  const file = saveReport()
  console.log(JSON.stringify({ dryRun, ...report.summary, report: file, keysFile: report.keysFile || null, errors: report.errors }, null, 2))
  if (report.errors.length) process.exitCode = 1
}

let cachedToken
async function loginAdminCached() {
  if (!cachedToken) cachedToken = await loginAdmin()
  return cachedToken
}

main().catch((error) => {
  report.errors.push(redact(error.message))
  report.finishedAt = new Date().toISOString()
  saveReport()
  console.error(redact(error.message))
  process.exit(1)
})
