import { NextResponse } from 'next/server'
import { getAuthorizedAgenciesForUser } from '@/lib/actions/clients'

export const dynamic = 'force-dynamic'

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url)
    const rawUsername = searchParams.get('username')?.trim()

    if (!rawUsername) {
      return NextResponse.json(
        { error: 'Username parameter required' },
        { status: 400 }
      )
    }

    const username = rawUsername.replace(/^dafouane\./i, '').trim()
    const authorizedAgencies = await getAuthorizedAgenciesForUser(username)

    return NextResponse.json({
      success: true,
      username,
      authorizedAgencies,
      isAdmin: username.toLowerCase() === 'admin',
    })
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed'
    return NextResponse.json(
      { error: message },
      { status: 500 }
    )
  }
}