#!/usr/bin/env node
import crypto from 'node:crypto'
import { execSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const ROOT_DIR = process.cwd()
const PACKAGE_JSON_PATH = path.join(ROOT_DIR, 'package.json')
const PACKAGE_LOCK_PATH = path.join(ROOT_DIR, 'package-lock.json')
const META_PATH = path.join(ROOT_DIR, 'version-meta.json')
const OUTPUT_TS_PATH = path.join(ROOT_DIR, 'lib', 'app-version.ts')
const SW_PATH = path.join(ROOT_DIR, 'public', 'sw.js')
const REGISTRY_BLOB_PATH = 'salges-shared/shared-app-versions.json'

const IMPORTANT_DIRS = ['app', 'components', 'lib']
const IMPORTANT_ROOT_FILES = new Set([
  'next.config.ts',
  'postcss.config.mjs',
  'proxy.ts',
  'vercel.json',
])
const IMPORTANT_EXTENSIONS = new Set(['.ts', '.tsx', '.css', '.json'])
const EXCLUDED_FILES = new Set([
  'lib/app-version.ts',
  'version-meta.json',
  'package.json',
  'package-lock.json',
  'public/sw.js',
])

function toPosix(relPath) {
  return relPath.split(path.sep).join('/')
}

function isImportantSourcePath(relPath) {
  const clean = toPosix(relPath).replace(/^\.\//, '')
  if (EXCLUDED_FILES.has(clean)) return false
  if (IMPORTANT_ROOT_FILES.has(clean)) return true
  const topDir = clean.split('/')[0]
  if (!IMPORTANT_DIRS.includes(topDir)) return false
  const ext = path.extname(clean).toLowerCase()
  return IMPORTANT_EXTENSIONS.has(ext)
}

function collectFilesRecursive(dirAbs, baseRel = '', acc = []) {
  if (!fs.existsSync(dirAbs)) return acc
  const entries = fs.readdirSync(dirAbs, { withFileTypes: true })
  for (const entry of entries) {
    if (entry.name.startsWith('.') || entry.name === 'node_modules') continue
    const abs = path.join(dirAbs, entry.name)
    const rel = baseRel ? `${baseRel}/${entry.name}` : entry.name
    if (entry.isDirectory()) {
      collectFilesRecursive(abs, rel, acc)
    } else if (entry.isFile() && isImportantSourcePath(rel)) {
      acc.push(rel)
    }
  }
  return acc
}

function normalizeCodeLines(raw) {
  return raw
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) => line.trimEnd())
    .filter((line) => {
      const trimmed = line.trim()
      return trimmed.length > 0 && !trimmed.startsWith('//')
    })
}

function hashNormalizedContent(raw) {
  const lines = normalizeCodeLines(raw)
  const hash = crypto.createHash('sha256').update(lines.join('\n'), 'utf8').digest('hex')
  return { hash, lines: lines.length }
}

function scanCurrentWorkspace(pkg) {
  const files = {}
  for (const dir of IMPORTANT_DIRS) {
    const found = collectFilesRecursive(path.join(ROOT_DIR, dir), dir, [])
    for (const rel of found) {
      const raw = fs.readFileSync(path.join(ROOT_DIR, rel), 'utf8')
      files[rel] = hashNormalizedContent(raw)
    }
  }
  for (const rootFile of IMPORTANT_ROOT_FILES) {
    const abs = path.join(ROOT_DIR, rootFile)
    if (fs.existsSync(abs)) {
      const raw = fs.readFileSync(abs, 'utf8')
      files[rootFile] = hashNormalizedContent(raw)
    }
  }
  const pkgShape = JSON.stringify({
    scripts: pkg.scripts ?? {},
    dependencies: pkg.dependencies ?? {},
    devDependencies: pkg.devDependencies ?? {},
  })
  const pkgHash = crypto.createHash('sha256').update(pkgShape, 'utf8').digest('hex')
  files['package.json#config'] = { hash: pkgHash, lines: 1 }
  return files
}

function parseSemver(ver) {
  const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(String(ver || '').trim())
  if (!match) return { major: 3, minor: 0, patch: 0 }
  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
  }
}

function compareSemver(a, b) {
  const pa = parseSemver(a)
  const pb = parseSemver(b)
  if (pa.major !== pb.major) return pa.major > pb.major ? 1 : -1
  if (pa.minor !== pb.minor) return pa.minor > pb.minor ? 1 : -1
  if (pa.patch !== pb.patch) return pa.patch > pb.patch ? 1 : -1
  return 0
}

function maxSemver(a, b) {
  return compareSemver(a, b) >= 0 ? a : b
}

function bumpSemver(ver, bumpType) {
  const { major, minor, patch } = parseSemver(ver)
  if (bumpType === 'major') return `${major + 1}.0.0`
  if (bumpType === 'minor') return `${major}.${minor + 1}.0`
  if (bumpType === 'patch' || bumpType === 'deploy') return `${major}.${minor}.${patch + 1}`
  return `${major}.${minor}.${patch}`
}

function getTodayDateIso() {
  const now = new Date()
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, '0')
  const d = String(now.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

function safeExecGit(cmd) {
  try {
    return execSync(cmd, { cwd: ROOT_DIR, stdio: ['ignore', 'pipe', 'ignore'] })
      .toString('utf8')
      .replace(/[\r\n]+$/, '')
  } catch {
    return null
  }
}

function resolveBlobToken() {
  const envToken = process.env.BLOB_READ_WRITE_TOKEN?.trim()
  if (envToken) return envToken
  try {
    const envPath = path.join(ROOT_DIR, '.env.local')
    if (fs.existsSync(envPath)) {
      const content = fs.readFileSync(envPath, 'utf8')
      const match = content.match(/^\s*BLOB_READ_WRITE_TOKEN\s*=\s*(.+)\s*$/m)
      if (match?.[1]) {
        const cleaned = match[1].trim().replace(/^['"]|['"]$/g, '')
        if (cleaned) return cleaned
      }
    }
  } catch {
    // ignore
  }
  return null
}

async function withTimeout(promise, ms) {
  return Promise.race([
    promise,
    new Promise((resolve) => setTimeout(() => resolve(null), ms)),
  ])
}

async function readVersionRegistry() {
  const overridePath = process.env.SALGES_VERSION_REGISTRY_FILE?.trim()
  if (overridePath) {
    try {
      if (!fs.existsSync(overridePath)) return {}
      const raw = fs.readFileSync(overridePath, 'utf8')
      return raw.trim() ? JSON.parse(raw) : {}
    } catch {
      return {}
    }
  }

  if (process.env.SALGES_DISABLE_BLOB === '1' || process.env.NODE_TEST_CONTEXT) {
    return {}
  }

  const token = resolveBlobToken()
  if (!token) return {}

  try {
    const { get } = await import('@vercel/blob')
    const result = await withTimeout(
      get(REGISTRY_BLOB_PATH, { access: 'private', token, useCache: false }),
      4000
    )
    if (!result || result.statusCode !== 200 || !result.stream) return {}
    const raw = await new Response(result.stream).text()
    return raw.trim() ? JSON.parse(raw) : {}
  } catch {
    return {}
  }
}

async function writeVersionRegistry(registry, appName, entry) {
  const nextRegistry = {
    ...(registry && typeof registry === 'object' ? registry : {}),
    [appName]: entry,
  }
  const serialized = `${JSON.stringify(nextRegistry, null, 2)}\n`

  const overridePath = process.env.SALGES_VERSION_REGISTRY_FILE?.trim()
  if (overridePath) {
    try {
      fs.mkdirSync(path.dirname(overridePath), { recursive: true })
      fs.writeFileSync(overridePath, serialized, 'utf8')
      return true
    } catch {
      return false
    }
  }

  if (process.env.SALGES_DISABLE_BLOB === '1' || process.env.NODE_TEST_CONTEXT) {
    return false
  }

  const token = resolveBlobToken()
  if (!token) return false

  try {
    const { put } = await import('@vercel/blob')
    const res = await withTimeout(
      put(REGISTRY_BLOB_PATH, serialized, {
        access: 'private',
        addRandomSuffix: false,
        allowOverwrite: true,
        contentType: 'application/json',
        token,
      }),
      5000
    )
    return Boolean(res)
  } catch {
    return false
  }
}

function writeServiceWorkerCacheName(version, build) {
  if (!fs.existsSync(SW_PATH)) return
  try {
    const raw = fs.readFileSync(SW_PATH, 'utf8')
    const nextCache = `salges-pos-v${version}-b${build}`
    const updated = raw.replace(
      /const\s+CACHE_NAME\s*=\s*['"][^'"]+['"]\s*;/,
      `const CACHE_NAME = '${nextCache}';`
    )
    if (updated !== raw) {
      fs.writeFileSync(SW_PATH, updated, 'utf8')
    }
  } catch {
    // ignore SW rewrite failures
  }
}

function writeAppVersionTs(meta, deployId) {
  fs.mkdirSync(path.dirname(OUTPUT_TS_PATH), { recursive: true })
  const historyJson = JSON.stringify((meta.history || []).slice(0, 10), null, 2)
  const content = `// AUTO-GENERATED FILE BY scripts/auto-version.mjs — DO NOT EDIT MANUALLY
export interface AppVersionHistoryEntry {
  version: string
  build: number
  bumpType: 'initial' | 'patch' | 'minor' | 'major' | 'deploy'
  date: string
  deployId?: string
  summary: string
}

export const APP_VERSION = ${JSON.stringify(meta.version)}
export const APP_BUILD_NUMBER = ${meta.build}
export const APP_VERSION_UPDATED_AT = ${JSON.stringify(meta.updatedAt)}
export const APP_DEPLOY_ID = ${JSON.stringify(deployId)}
export const APP_VERSION_HISTORY: AppVersionHistoryEntry[] = ${historyJson}
`
  fs.writeFileSync(OUTPUT_TS_PATH, content, 'utf8')
}

function writePackageVersions(pkg, nextVersion) {
  if (pkg.version !== nextVersion) {
    pkg.version = nextVersion
    fs.writeFileSync(PACKAGE_JSON_PATH, `${JSON.stringify(pkg, null, 2)}\n`, 'utf8')
  }
  if (fs.existsSync(PACKAGE_LOCK_PATH)) {
    try {
      const lock = JSON.parse(fs.readFileSync(PACKAGE_LOCK_PATH, 'utf8'))
      let changed = false
      if (lock.version !== nextVersion) {
        lock.version = nextVersion
        changed = true
      }
      if (lock.packages && lock.packages[''] && lock.packages[''].version !== nextVersion) {
        lock.packages[''].version = nextVersion
        changed = true
      }
      if (changed) {
        fs.writeFileSync(PACKAGE_LOCK_PATH, `${JSON.stringify(lock, null, 2)}\n`, 'utf8')
      }
    } catch {
      // ignore invalid lockfile
    }
  }
}

function hasFileHashChanges(currentFiles, prevFiles) {
  if (!prevFiles || typeof prevFiles !== 'object') return false
  const curKeys = Object.keys(currentFiles)
  const prevKeys = Object.keys(prevFiles)
  if (curKeys.length !== prevKeys.length) return true
  for (const key of curKeys) {
    if (!prevFiles[key] || prevFiles[key].hash !== currentFiles[key].hash) {
      return true
    }
  }
  return false
}

function installGitPreCommitHook() {
  const hooksDir = path.join(ROOT_DIR, '.git', 'hooks')
  if (!fs.existsSync(hooksDir)) {
    return
  }
  const hookPath = path.join(hooksDir, 'pre-commit')
  const hookScript = [
    '#!/bin/sh',
    'if [ -f "scripts/auto-version.mjs" ]; then',
    '  node scripts/auto-version.mjs --from-git-hook || exit 1',
    '  git add package.json package-lock.json lib/app-version.ts version-meta.json public/sw.js 2>/dev/null || true',
    'fi',
    '',
  ].join('\n')
  fs.writeFileSync(hookPath, hookScript, 'utf8')
  try {
    fs.chmodSync(hookPath, 0o755)
  } catch {
    // ignore on Windows
  }
}

async function main() {
  const args = new Set(process.argv.slice(2))
  if (args.has('--install-hook')) {
    installGitPreCommitHook()
    return
  }

  const fromGitHook = args.has('--from-git-hook')
  const forcedBump = args.has('--major')
    ? 'major'
    : args.has('--minor')
    ? 'minor'
    : args.has('--patch')
    ? 'patch'
    : null

  const pkg = JSON.parse(fs.readFileSync(PACKAGE_JSON_PATH, 'utf8'))
  const appName = pkg.name || 'salges-app'
  const currentFiles = scanCurrentWorkspace(pkg)
  const today = getTodayDateIso()

  const localMeta = fs.existsSync(META_PATH)
    ? JSON.parse(fs.readFileSync(META_PATH, 'utf8'))
    : null
  const registry = await readVersionRegistry()
  const remoteEntry = registry && typeof registry === 'object' ? registry[appName] || null : null

  const baseVersion = maxSemver(
    pkg.version || '3.0.0',
    maxSemver(localMeta?.version || '3.0.0', remoteEntry?.version || '3.0.0')
  )
  const baseBuild = Math.max(Number(localMeta?.build) || 0, Number(remoteEntry?.build) || 0)

  if (fromGitHook) {
    const stagedRaw = safeExecGit('git diff --cached --name-status --diff-filter=ACMRD')
    if (!stagedRaw) return

    const stagedLines = stagedRaw.split(/\r?\n/).filter(Boolean)
    const touched = []
    for (const line of stagedLines) {
      const parts = line.split(/\t/)
      const filePath = parts.slice(1).join('\t')
      if (!isImportantSourcePath(filePath) && filePath !== 'package.json') continue
      if (filePath === 'package.json') {
        const pkgDiff = safeExecGit('git diff --cached -U0 -- package.json') || ''
        if (!/"(dependencies|devDependencies|scripts)"/.test(pkgDiff)) continue
      }
      touched.push(filePath)
    }

    if (touched.length === 0 && fs.existsSync(META_PATH)) return

    const bumpType = forcedBump || 'patch'
    const nextVersion = bumpSemver(baseVersion, bumpType)
    const nextBuild = baseBuild + 1
    const summary = `تحديث تلقائي قبل الرفع إلى GitHub (${touched.length || 1} ملف)`
    const nextEntry = {
      version: nextVersion,
      build: nextBuild,
      bumpType,
      date: today,
      deployId: 'git-commit',
      summary,
    }
    const nextMeta = {
      version: nextVersion,
      build: nextBuild,
      updatedAt: today,
      history: [nextEntry, ...(Array.isArray(localMeta?.history) ? localMeta.history : [])].slice(0, 15),
      files: currentFiles,
    }

    writePackageVersions(pkg, nextVersion)
    fs.writeFileSync(META_PATH, `${JSON.stringify(nextMeta, null, 2)}\n`, 'utf8')
    writeAppVersionTs(nextMeta, 'git-commit')
    writeServiceWorkerCacheName(nextVersion, nextBuild)
    console.log(`[auto-version] Git pre-commit bump: v${nextVersion} (build #${nextBuild})`)
    return
  }

  const isVercel = process.env.VERCEL === '1'
  const hasWorkspaceDiff = localMeta?.files ? hasFileHashChanges(currentFiles, localMeta.files) : false

  if (isVercel) {
    const currentDeployId = (
      process.env.VERCEL_DEPLOYMENT_ID ||
      process.env.VERCEL_URL ||
      process.env.VERCEL_GIT_COMMIT_SHA ||
      'vercel-build'
    ).trim()
    const shortDeployId = currentDeployId.slice(0, 16)
    const remoteDeployId = remoteEntry?.lastDeploymentId || null

    let nextVersion
    let nextBuild
    let bumpType = forcedBump || 'deploy'
    let summary

    if (remoteDeployId && remoteDeployId === currentDeployId) {
      // Case A: Idempotent re-entry inside the same Vercel build
      nextVersion = remoteEntry.version || baseVersion
      nextBuild = Number(remoteEntry.build) || Math.max(baseBuild, 1)
      summary = remoteEntry.summary || `نشر Vercel (${shortDeployId})`
    } else if (
      compareSemver(pkg.version || '3.0.0', remoteEntry?.version || '3.0.0') > 0 &&
      !hasWorkspaceDiff &&
      !forcedBump
    ) {
      // Case B: Committed version bump already exceeds latest cloud deploy and workspace matches commit
      nextVersion = pkg.version
      nextBuild = Math.max(Number(localMeta?.build) || 1, (Number(remoteEntry?.build) || 0) + 1)
      bumpType = 'patch'
      summary = `نشر Vercel للإصدار المحدّث v${nextVersion} (${shortDeployId})`
    } else {
      // Case C: Direct `vercel deploy`, uncommitted changes, or Vercel Redeploy -> always bump patch
      nextVersion = bumpSemver(baseVersion, forcedBump || 'patch')
      nextBuild = baseBuild + 1
      summary = `تحديث تلقائي عند النشر على Vercel (${shortDeployId})`
    }

    const nextEntry = {
      version: nextVersion,
      build: nextBuild,
      bumpType,
      date: today,
      deployId: shortDeployId,
      summary,
    }
    const existingHistory = Array.isArray(localMeta?.history) ? localMeta.history : []
    const nextHistory =
      existingHistory[0]?.version === nextVersion && existingHistory[0]?.build === nextBuild
        ? existingHistory
        : [nextEntry, ...existingHistory].slice(0, 15)

    const nextMeta = {
      version: nextVersion,
      build: nextBuild,
      updatedAt: today,
      history: nextHistory,
      files: currentFiles,
    }

    writePackageVersions(pkg, nextVersion)
    fs.writeFileSync(META_PATH, `${JSON.stringify(nextMeta, null, 2)}\n`, 'utf8')
    writeAppVersionTs(nextMeta, shortDeployId)
    writeServiceWorkerCacheName(nextVersion, nextBuild)

    await writeVersionRegistry(registry, appName, {
      version: nextVersion,
      build: nextBuild,
      lastDeploymentId: currentDeployId,
      updatedAt: new Date().toISOString(),
      summary,
    })

    console.log(`[auto-version] Vercel deploy version: v${nextVersion} (build #${nextBuild}, deploy=${shortDeployId})`)
    return
  }

  // Local Dev / Local Build Mode
  if (!localMeta) {
    const nextVersion = forcedBump ? bumpSemver(baseVersion, forcedBump) : baseVersion
    const nextBuild = forcedBump ? baseBuild + 1 : Math.max(baseBuild, 1)
    const meta = {
      version: nextVersion,
      build: nextBuild,
      updatedAt: today,
      history: [
        {
          version: nextVersion,
          build: nextBuild,
          bumpType: forcedBump || 'initial',
          date: today,
          deployId: 'local',
          summary: 'تهيئة نظام التحديث التلقائي للنسخة',
        },
      ],
      files: currentFiles,
    }
    writePackageVersions(pkg, nextVersion)
    fs.writeFileSync(META_PATH, `${JSON.stringify(meta, null, 2)}\n`, 'utf8')
    writeAppVersionTs(meta, 'local')
    writeServiceWorkerCacheName(nextVersion, nextBuild)
    console.log(`[auto-version] Initialized local version v${nextVersion} (build #${nextBuild})`)
    return
  }

  const remoteAhead = compareSemver(remoteEntry?.version || '0.0.0', pkg.version || '3.0.0') > 0
  if (hasWorkspaceDiff || forcedBump || remoteAhead) {
    const bumpType = forcedBump || 'patch'
    const nextVersion = bumpSemver(baseVersion, bumpType)
    const nextBuild = baseBuild + 1
    const summary = forcedBump
      ? `ترقية محلية (${bumpType}) إلى v${nextVersion}`
      : 'تحديث تلقائي مع تغييرات محلية'
    const nextEntry = {
      version: nextVersion,
      build: nextBuild,
      bumpType,
      date: today,
      deployId: 'local',
      summary,
    }
    const nextMeta = {
      version: nextVersion,
      build: nextBuild,
      updatedAt: today,
      history: [nextEntry, ...(Array.isArray(localMeta.history) ? localMeta.history : [])].slice(0, 15),
      files: currentFiles,
    }
    writePackageVersions(pkg, nextVersion)
    fs.writeFileSync(META_PATH, `${JSON.stringify(nextMeta, null, 2)}\n`, 'utf8')
    writeAppVersionTs(nextMeta, 'local')
    writeServiceWorkerCacheName(nextVersion, nextBuild)
    console.log(`[auto-version] Local bump: v${nextVersion} (build #${nextBuild})`)
    return
  }

  if (!fs.existsSync(OUTPUT_TS_PATH)) {
    writeAppVersionTs(localMeta, 'local')
  }
  writeServiceWorkerCacheName(localMeta.version, Number(localMeta.build) || 1)
}

main().catch((err) => {
  console.error('[auto-version] Error:', err)
  process.exit(1)
})
