import { NextResponse } from 'next/server'
import { requireSellerSessionApi } from '@/lib/auth/require-seller-session'
import { getCandidateFilePaths, readJsonSafely } from '@/lib/shared-paths'

const SETTINGS_FILE = 'shared-system-settings.json'

interface SharedSystemSettingsDoc {
  params: Record<string, boolean | string | number>
  updatedAt?: string
}

export async function GET() {
  const auth = await requireSellerSessionApi()
  if ('response' in auth) return auth.response

  try {
    const doc = await readJsonSafely<SharedSystemSettingsDoc>(
      getCandidateFilePaths(SETTINGS_FILE),
      { params: {} }
    )
    const params = doc?.params && typeof doc.params === 'object' ? doc.params : {}
    return NextResponse.json({
      success: true,
      params,
      updatedAt: doc?.updatedAt ?? null,
    })
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Failed to load shared system settings' },
      { status: 500 }
    )
  }
}
