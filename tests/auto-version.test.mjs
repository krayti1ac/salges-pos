import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import {
  APP_BUILD_NUMBER,
  APP_DEPLOY_ID,
  APP_VERSION,
  APP_VERSION_UPDATED_AT,
} from '../lib/app-version.ts'

const SCRIPT_PATH = path.resolve(process.cwd(), 'scripts/auto-version.mjs')

test('lib/app-version.ts exports valid SemVer metadata', () => {
  assert.match(APP_VERSION, /^\d+\.\d+\.\d+$/)
  assert.ok(Number.isInteger(APP_BUILD_NUMBER) && APP_BUILD_NUMBER >= 1)
  assert.match(APP_VERSION_UPDATED_AT, /^\d{4}-\d{2}-\d{2}$/)
  assert.ok(typeof APP_DEPLOY_ID === 'string' && APP_DEPLOY_ID.length > 0)
})

test('auto-version.mjs bumps on every Vercel pass, is idempotent per deployId, avoids double bump after commit, and updates sw.js', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'salges-pos-ver-'))
  try {
    const registryFile = path.join(tmpDir, 'shared-app-versions.json')
    fs.mkdirSync(path.join(tmpDir, 'app'), { recursive: true })
    fs.mkdirSync(path.join(tmpDir, 'public'), { recursive: true })
    fs.writeFileSync(path.join(tmpDir, 'app', 'page.tsx'), 'export default function Page() { return null }\n', 'utf8')
    fs.writeFileSync(path.join(tmpDir, 'public', 'sw.js'), "const CACHE_NAME = 'salges-pos-v4';\n", 'utf8')
    fs.writeFileSync(
      path.join(tmpDir, 'package.json'),
      JSON.stringify({ name: 'salges-mobile-pos', version: '3.0.0', scripts: { build: 'next build' } }, null, 2),
      'utf8'
    )

    const runScript = (args = [], extraEnv = {}) =>
      execFileSync(process.execPath, [SCRIPT_PATH, ...args], {
        cwd: tmpDir,
        env: {
          ...process.env,
          SALGES_DISABLE_BLOB: '1',
          SALGES_VERSION_REGISTRY_FILE: registryFile,
          NODE_TEST_CONTEXT: '',
          ...extraEnv,
        },
        stdio: 'pipe',
      }).toString('utf8')

    // Pass 1 on Vercel: 3.0.0 -> 3.0.1
    runScript([], { VERCEL: '1', VERCEL_DEPLOYMENT_ID: 'dpl_pass_one_123456' })
    let pkg = JSON.parse(fs.readFileSync(path.join(tmpDir, 'package.json'), 'utf8'))
    let sw = fs.readFileSync(path.join(tmpDir, 'public', 'sw.js'), 'utf8')
    assert.equal(pkg.version, '3.0.1')
    assert.ok(sw.includes("const CACHE_NAME = 'salges-pos-v3.0.1-b1';"))

    // Pass 2 on Vercel with ZERO source changes: 3.0.1 -> 3.0.2
    runScript([], { VERCEL: '1', VERCEL_DEPLOYMENT_ID: 'dpl_pass_two_789012' })
    pkg = JSON.parse(fs.readFileSync(path.join(tmpDir, 'package.json'), 'utf8'))
    sw = fs.readFileSync(path.join(tmpDir, 'public', 'sw.js'), 'utf8')
    assert.equal(pkg.version, '3.0.2')
    assert.ok(sw.includes("const CACHE_NAME = 'salges-pos-v3.0.2-b2';"))

    // Idempotent re-run inside same Vercel deploy: stays 3.0.2
    runScript([], { VERCEL: '1', VERCEL_DEPLOYMENT_ID: 'dpl_pass_two_789012' })
    pkg = JSON.parse(fs.readFileSync(path.join(tmpDir, 'package.json'), 'utf8'))
    assert.equal(pkg.version, '3.0.2')

    // Local commit bump -> 3.0.3, followed by fresh Vercel deploy -> publishes 3.0.3 without double bump
    runScript(['--patch'], { VERCEL: '' })
    pkg = JSON.parse(fs.readFileSync(path.join(tmpDir, 'package.json'), 'utf8'))
    assert.equal(pkg.version, '3.0.3')

    runScript([], { VERCEL: '1', VERCEL_DEPLOYMENT_ID: 'dpl_pass_three_3456' })
    pkg = JSON.parse(fs.readFileSync(path.join(tmpDir, 'package.json'), 'utf8'))
    const registry = JSON.parse(fs.readFileSync(registryFile, 'utf8'))
    assert.equal(pkg.version, '3.0.3')
    assert.equal(registry['salges-mobile-pos'].lastDeploymentId, 'dpl_pass_three_3456')
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true })
  }
})
