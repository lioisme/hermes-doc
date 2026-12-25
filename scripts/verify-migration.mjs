import fs from 'node:fs'
import path from 'node:path'
import net from 'node:net'
import { spawn, spawnSync } from 'node:child_process'

const root = path.resolve(import.meta.dirname, '..')
const hr = path.resolve(root, '..', 'hermes-router')
const binary = process.platform === 'win32' ? 'hermes-router.exe' : 'hermes-router'
const release = path.join(hr, 'target', 'release', binary)
const gatewayBin = process.env.HERMES_ROUTER_SERVER_BIN
  ? path.resolve(process.env.HERMES_ROUTER_SERVER_BIN)
  : fs.existsSync(release) ? release : path.join(hr, 'target', 'debug', binary)
const mockScript = path.join(hr, 'scripts', 'validation', 'mock_upstream.mjs')
const importer = path.join(root, 'scripts', 'migrate.mjs')
for (const file of [gatewayBin, mockScript, importer]) {
  try {
    fs.accessSync(file, file === gatewayBin ? fs.constants.X_OK : fs.constants.R_OK)
    if (!fs.statSync(file).isFile()) throw new Error('not a regular file')
  } catch (error) {
    console.error(`cannot use ${file}: ${error.message}`)
    process.exit(2)
  }
}

const evidenceDir = path.join(root, 'private', 'evidence')
fs.mkdirSync(evidenceDir, { recursive: true })
const workDir = fs.mkdtempSync(path.join(evidenceDir, 'migration-'))
const dbPath = path.join(workDir, 'hermes.db')
const gatewayEnv = { PATH: process.env.PATH, DATABASE_URL: dbPath, HERMES_ROUTER_ENV: 'dev' }
const admin = { username: 'gwadm', password: 'Migrate#2026' }
const user = { username: 'miguser', password: 'Temp#Passw0rd', email: 'miguser@example.com', balanceUsd: 12.34 }

const evidence = {
  startedAt: new Date().toISOString(),
  gateway: gatewayBin,
  source: 'synthetic NewAPI-shaped bundle (no source database or exporter)',
  upstream: 'local mock_upstream.mjs',
  steps: [],
  errors: [],
}

let mock
let gateway

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function waitFor(url, predicate, timeoutMs = 30000) {
  const started = Date.now()
  while (Date.now() - started < timeoutMs) {
    try {
      const res = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(3000) })
      const text = await res.text()
      let json
      try {
        json = JSON.parse(text)
      } catch {
        /* ignore */
      }
      if (predicate(res, json, text)) return { res, json, text }
    } catch {
      /* retry */
    }
    await sleep(250)
  }
  throw new Error(`timeout waiting for ${url}`)
}

async function freePort(preferred) {
  return new Promise((resolve, reject) => {
    const server = net.createServer()
    server.once('error', () => {
      const fallback = net.createServer()
      fallback.once('error', reject)
      fallback.listen(0, '127.0.0.1', () => {
        const port = fallback.address().port
        fallback.close(() => resolve(port))
      })
    })
    server.listen(preferred, '127.0.0.1', () => {
      const port = server.address().port
      server.close(() => resolve(port))
    })
  })
}

function run(args, env) {
  const result = spawnSync(process.execPath, [importer, ...args], {
    cwd: workDir,
    env,
    encoding: 'utf8',
    timeout: 180000,
  })
  if (result.error) throw result.error
  return result
}

async function api(method, route, token, body) {
  const headers = { 'content-type': 'application/json' }
  if (token) headers.authorization = `Bearer ${token}`
  const res = await fetch(`http://127.0.0.1:${gatewayPort}${route}`, {
    method,
    redirect: 'error',
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(45000),
  })
  const text = await res.text()
  let json
  try {
    json = JSON.parse(text)
  } catch {
    /* ignore */
  }
  return { status: res.status, json, text }
}

const gatewayPort = await freePort(20170)
const mockPort = await freePort(25110)

try {
  const migration = spawnSync(gatewayBin, ['migrate', '--db', dbPath], {
    cwd: workDir, env: gatewayEnv, encoding: 'utf8', timeout: 60000,
  })
  if (migration.error) throw migration.error
  if (migration.status !== 0) throw new Error(`migrate failed (${migration.status}): ${migration.stderr}`)
  evidence.steps.push({ step: 'offline migrate', status: migration.status })

  mock = spawn(process.execPath, [mockScript, '--port', String(mockPort), '--bind', '127.0.0.1'], {
    stdio: 'ignore',
    cwd: workDir, env: {},
  })
  await waitFor(`http://127.0.0.1:${mockPort}/models`, (res) => res.status === 200)
  evidence.steps.push({ step: 'mock upstream ready', port: mockPort })

  gateway = spawn(
    gatewayBin,
    ['--db', dbPath, '--bind', '127.0.0.1', '--port', String(gatewayPort), '--public-base-url', `http://127.0.0.1:${gatewayPort}`],
    { stdio: 'ignore', cwd: workDir, env: gatewayEnv },
  )
  await waitFor(`http://127.0.0.1:${gatewayPort}/ready`, (res, json) => res.ok && json?.ready === true, 45000)
  evidence.steps.push({ step: 'gateway ready', port: gatewayPort })

  const register = await api('POST', '/api/v1/auth/register', null, {
    username: admin.username,
    password: admin.password,
    email: 'gwadm@example.com',
  })
  if (![200, 201].includes(register.status)) throw new Error(`admin registration ${register.status}`)
  evidence.steps.push({ step: 'register admin', status: register.status })

  const login = await api('POST', '/api/v1/auth/login', null, admin)
  if (login.status !== 200 || !login.json?.access_token) throw new Error(`admin login ${login.status}: ${login.text.slice(0, 200)}`)
  evidence.steps.push({ step: 'admin login', status: login.status })

  const bundle = {
    source: 'newapi',
    users: [
      {
        username: user.username,
        email: user.email,
        password: user.password,
        balanceUsd: user.balanceUsd,
        keyName: 'migrated-key',
      },
    ],
    providers: [
      {
        slug: 'mock-provider',
        displayName: 'mock-provider',
        driver: 'custom',
        protocols: ['openai-completions'],
        baseUrl: `http://127.0.0.1:${mockPort}/v1`,
        credentials: [{ label: 'mock-key', apiKey: 'mock-upstream-key' }],
        models: ['mock-chat'],
      },
    ],
    platformModels: [
      {
        name: 'mig-model',
        input: 0.1,
        output: 0.3,
        cache: 0.05,
        routes: [{ provider: 'mock-provider', vendorModelId: 'mock-chat', priority: 0, weight: 100 }],
      },
    ],
  }
  const bundlePath = path.join(workDir, 'bundle.json')
  fs.writeFileSync(bundlePath, JSON.stringify(bundle, null, 2))
  const statePath = path.join(workDir, 'state.json')
  const keysPath = path.join(workDir, 'keys.json')
  const baseArgs = ['--bundle', bundlePath, '--target', `http://127.0.0.1:${gatewayPort}`, '--admin-user', admin.username, '--state', statePath, '--out', keysPath]
  const env = { HERMES_ADMIN_PASSWORD: admin.password }

  const dry1 = run([...baseArgs, '--dry-run'], env)
  if (dry1.status !== 0) throw new Error(`dry run failed: ${dry1.stderr || dry1.stdout}`)
  const plan = JSON.parse(dry1.stdout)
  evidence.dryRunBefore = plan
  const counts = ['providers', 'credentials', 'upstreamModels', 'platformModels', 'routes', 'users', 'walletCredits', 'keys']
  if (counts.some(key => plan[key] !== 1)) {
    throw new Error(`unexpected dry-run plan: ${dry1.stdout}`)
  }

  const real = run(baseArgs, env)
  if (real.status !== 0) throw new Error(`import failed: ${real.stderr || real.stdout}`)
  const imported = JSON.parse(real.stdout)
  evidence.import = imported

  if (!fs.existsSync(keysPath)) throw new Error('key file was not written')
  const keys = JSON.parse(fs.readFileSync(keysPath, 'utf8'))
  const userKey = keys[user.username]
  if (!userKey?.startsWith('sk-')) throw new Error('user key missing')
  evidence.steps.push({ step: 'api key issued', user: user.username })

  const userLogin = await api('POST', '/api/v1/auth/login', null, { username: user.username, password: user.password })
  if (userLogin.status !== 200 || !userLogin.json?.access_token) throw new Error(`user login ${userLogin.status}`)
  const userToken = userLogin.json.access_token
  const before = await api('GET', '/api/v1/wallet', userToken)
  if (before.status !== 200 || before.json?.balance !== user.balanceUsd) throw new Error('initial wallet credit incorrect')

  const chat = await api('POST', '/v1/chat/completions', userKey, {
    model: 'mig-model',
    messages: [{ role: 'user', content: 'Reply with OK' }],
  })
  if (chat.status !== 200) throw new Error(`chat ${chat.status}: ${chat.text.slice(0, 300)}`)
  const content = chat.json?.choices?.[0]?.message?.content || ''
  if (!content.includes('mock')) throw new Error(`unexpected chat content: ${JSON.stringify(chat.json).slice(0, 300)}`)
  evidence.canary = {
    status: chat.status,
    model: chat.json?.model,
    content,
    usage: chat.json?.usage,
  }

  const messages = await api('POST', '/v1/messages', userKey, {
    model: 'mig-model',
    max_tokens: 32,
    messages: [{ role: 'user', content: 'Reply with OK' }],
  })
  evidence.crossProtocol = { status: messages.status, type: messages.json?.type, content: messages.json?.content?.[0]?.text }

  if (messages.status !== 200 || !evidence.crossProtocol.content?.includes('mock')) {
    throw new Error(`cross-protocol canary failed: ${messages.status}`)
  }

  const deadline = Date.now() + 10000
  do {
    const logs = await api('GET', '/api/v1/usage/logs?page=1&page_size=10', userToken)
    const wallet = await api('GET', '/api/v1/wallet', userToken)
    if (logs.status !== 200 || !Array.isArray(logs.json?.data)) throw new Error(`invalid usage response: ${logs.status}`)
    const balance = wallet.json?.balance
    if (wallet.status !== 200 || !Number.isFinite(balance)) throw new Error(`invalid wallet response: ${wallet.status}`)
    evidence.usage = { rows: logs.json.data.length, total: logs.json.total }
    evidence.wallet = { before: before.json.balance, balance }
    if (evidence.usage.rows >= 2 && balance < before.json.balance) break
    if (Date.now() >= deadline) throw new Error('missing canary usage or wallet debit')
    await sleep(250)
  } while (true)

  const dry2 = run([...baseArgs, '--dry-run'], env)
  if (dry2.status !== 0) throw new Error(`second dry run failed: ${dry2.stderr || dry2.stdout}`)
  const rerun = JSON.parse(dry2.stdout)
  evidence.dryRunAfter = rerun
  if (counts.some(key => rerun[key] !== 0)) {
    throw new Error(`rerun is not idempotent: ${dry2.stdout}`)
  }
  if (!(rerun.skipped > 0)) throw new Error('rerun did not report skipped rows')

  evidence.result = 'passed'
  console.log(JSON.stringify({ result: 'passed', canary: evidence.canary.status, content: evidence.canary.content, balance: evidence.wallet.balance, usageRows: evidence.usage.rows, rerun }, null, 2))
} catch (error) {
  evidence.result = 'failed'
  evidence.errors.push(error.message)
  console.error(error.message)
  process.exitCode = 1
} finally {
  for (const child of [gateway, mock]) {
    if (child && child.exitCode === null) {
      child.kill('SIGTERM')
      await sleep(400)
      if (child.exitCode === null) child.kill('SIGKILL')
    }
  }
  evidence.finishedAt = new Date().toISOString()
  const file = path.join(workDir, 'result.json')
  fs.writeFileSync(file, JSON.stringify(evidence, null, 2), { mode: 0o600 })
  console.log(`evidence: ${file}`)
}
