import { NextResponse } from 'next/server'
import { requireSellerSessionApi } from '@/lib/auth/require-seller-session'
import { DEFAULT_EMBALLAGES } from '@/lib/user-emballages'
import { getSharedFilePath, readJsonSafely, writeJsonAtomically } from '@/lib/shared-paths'

export async function GET() {
  const auth = await requireSellerSessionApi()
  if ('response' in auth) return auth.response
  try {
    const filePath = getSharedFilePath('shared-emballages.json')
    const emballages = await readJsonSafely<unknown[]>(filePath, DEFAULT_EMBALLAGES)
    return NextResponse.json({ success: true, emballages })
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}

export async function POST(req: Request) {
  const auth = await requireSellerSessionApi()
  if ('response' in auth) return auth.response
  try {
    const { emballages } = await req.json()
    if (!Array.isArray(emballages)) {
      return NextResponse.json({ error: 'Array of emballages required' }, { status: 400 })
    }

    const filePath = getSharedFilePath('shared-emballages.json')
    await writeJsonAtomically(filePath, emballages)

    return NextResponse.json({ success: true, count: emballages.length })
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
