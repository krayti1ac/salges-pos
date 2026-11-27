import { NextResponse } from 'next/server'
import { requireSellerSessionApi } from '@/lib/auth/require-seller-session'
import { getSharedFilePath, readJsonSafely, writeJsonAtomically } from '@/lib/shared-paths'

export async function GET() {
  const auth = await requireSellerSessionApi()
  if ('response' in auth) return auth.response
  try {
    const filePath = getSharedFilePath('shared-agencies.json')
    const agencies = await readJsonSafely<any[]>(filePath, [])
    return NextResponse.json({ success: true, agencies })
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Failed' }, { status: 500 })
  }
}

export async function POST(req: Request) {
  const auth = await requireSellerSessionApi()
  if ('response' in auth) return auth.response
  try {
    const { agencies } = await req.json()
    if (!Array.isArray(agencies)) {
      return NextResponse.json({ error: 'Array of agencies required' }, { status: 400 })
    }

    const filePath = getSharedFilePath('shared-agencies.json')
    await writeJsonAtomically(filePath, agencies)

    return NextResponse.json({ success: true, count: agencies.length })
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Failed' }, { status: 500 })
  }
}
