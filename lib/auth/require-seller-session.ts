import { NextResponse } from 'next/server'
import { getAuthenticatedSellerSession, type SellerSession } from '@/lib/auth/seller-session'

export async function requireSellerSessionApi(): Promise<
  { session: SellerSession } | { response: NextResponse }
> {
  const session = await getAuthenticatedSellerSession()
  if (!session) {
    return { response: NextResponse.json({ error: 'Unauthorized', code: 'INVALID_SESSION' }, { status: 401 }) }
  }
  return { session }
}
