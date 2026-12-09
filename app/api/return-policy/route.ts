import { NextResponse } from 'next/server'
import { requireSellerSessionApi } from '@/lib/auth/require-seller-session'
import {
  computeReturnMetricsContext,
  readReturnPolicy,
  validateReturnAgainstPolicy,
} from '@/lib/return-policy-server'
import { isGlobalOverrideActive } from '@/lib/return-policy'

export async function GET(req: Request) {
  const auth = await requireSellerSessionApi()
  if ('response' in auth) return auth.response

  try {
    const url = new URL(req.url)
    const clientId = url.searchParams.get('clientId')
    const clientCode = url.searchParams.get('clientCode')
    const sellerCode = url.searchParams.get('sellerCode') || auth.session.seller.seller_code
    const sellerId = url.searchParams.get('sellerId') || auth.session.seller.id
    const referenceDate = url.searchParams.get('date') || undefined

    const [policy, context] = await Promise.all([
      readReturnPolicy(),
      computeReturnMetricsContext({
        clientId,
        clientCode,
        sellerId,
        sellerCode,
        referenceDate,
      }),
    ])

    return NextResponse.json({
      success: true,
      policy,
      globalOverrideActive: isGlobalOverrideActive(policy),
      context,
    })
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Failed to load return policy' },
      { status: 500 }
    )
  }
}

export async function POST(req: Request) {
  const auth = await requireSellerSessionApi()
  if ('response' in auth) return auth.response

  try {
    const body = await req.json()
    const { policy, evaluation } = await validateReturnAgainstPolicy({
      clientId: body.clientId,
      clientCode: body.clientCode,
      sellerId: body.sellerId || auth.session.seller.id,
      sellerCode: body.sellerCode || auth.session.seller.seller_code,
      pendingReturnAmountDH: Number(body.pendingReturnAmountDH || 0),
      items: Array.isArray(body.items) ? body.items : [],
      referenceDate: body.referenceDate,
    })

    return NextResponse.json({
      success: true,
      policy,
      evaluation,
    })
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Failed to validate return request' },
      { status: 500 }
    )
  }
}
