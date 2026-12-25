import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, readdirSync, rmSync, copyFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import test from 'node:test'

test('missing gateway fails before touching a previous migration workspace', (t) => {
  const root = mkdtempSync(path.join(tmpdir(), 'hermes-migration-test-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const prior = path.join(root, 'private', 'verify', 'keep')
  mkdirSync(path.dirname(prior), { recursive: true })
  writeFileSync(prior, 'previous run')
  const script = path.join(root, 'scripts', 'verify-migration.mjs')
  mkdirSync(path.dirname(script))
  copyFileSync(path.resolve(import.meta.dirname, '..', 'verify-migration.mjs'), script)
  const missing = path.join(root, 'missing-gateway')
  const result = spawnSync(process.execPath, [script], {
    cwd: root, env: { HERMES_ROUTER_SERVER_BIN: missing }, encoding: 'utf8', timeout: 5000,
  })
  assert.equal(result.status, 2, result.stderr)
  assert.ok(result.stderr.includes(missing))
  assert.equal(readFileSync(prior, 'utf8'), 'previous run')
  assert.deepEqual(readdirSync(path.join(root, 'private')), ['verify'])
})
