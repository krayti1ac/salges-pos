import { register } from 'node:module'
import { pathToFileURL } from 'node:url'
import path from 'node:path'

const loaderCode = `
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const rootDir = ${JSON.stringify(path.resolve(import.meta.dirname, '..'))}

function resolveFileCandidate(base) {
  const candidates = [
    base,
    base + '.ts',
    base + '.tsx',
    base + '.mjs',
    base + '.js',
    path.join(base, 'index.ts'),
    path.join(base, 'index.tsx'),
    path.join(base, 'index.js'),
  ]
  for (const candidate of candidates) {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      return candidate
    }
  }
  return null
}

export async function resolve(specifier, context, nextResolve) {
  if (specifier.startsWith('@/')) {
    const found = resolveFileCandidate(path.join(rootDir, specifier.slice(2)))
    if (found) {
      return nextResolve(pathToFileURL(found).href, context)
    }
  }
  if ((specifier.startsWith('./') || specifier.startsWith('../')) && context.parentURL) {
    try {
      const parentDir = path.dirname(fileURLToPath(context.parentURL))
      const found = resolveFileCandidate(path.resolve(parentDir, specifier))
      if (found) {
        return nextResolve(pathToFileURL(found).href, context)
      }
    } catch {}
  }
  return nextResolve(specifier, context)
}
`

register('data:text/javascript,' + encodeURIComponent(loaderCode), pathToFileURL(import.meta.filename).href)
