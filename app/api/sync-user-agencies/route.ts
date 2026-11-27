import { NextResponse } from 'next/server'
import { requireSellerSessionApi } from '@/lib/auth/require-seller-session'
import { getSharedFilePath, readJsonSafely, writeJsonAtomically } from '@/lib/shared-paths'

export async function POST(req: Request) {
  const auth = await requireSellerSessionApi()
  if ('response' in auth) return auth.response
  try {
    const { username, agenciesMap } = await req.json()
    if (!username) return NextResponse.json({ error: 'Username required' }, { status: 400 })

    const filePath = getSharedFilePath('shared-user-agencies.json')
    const current = await readJsonSafely<Record<string, Record<string, boolean>>>(filePath, {})

    const clean = String(username).replace(/^dafouane\./i, '').trim()
    current[clean] = agenciesMap
    await writeJsonAtomically(filePath, current)

    return NextResponse.json({ success: true })
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Failed' }, { status: 500 })
  }
}
