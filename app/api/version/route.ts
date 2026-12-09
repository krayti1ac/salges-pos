import { NextResponse } from 'next/server'
import {
  APP_BUILD_NUMBER,
  APP_DEPLOY_ID,
  APP_VERSION,
  APP_VERSION_UPDATED_AT,
} from '@/lib/app-version'

export const dynamic = 'force-dynamic'

export async function GET() {
  return NextResponse.json(
    {
      app: 'salges-mobile-pos',
      version: APP_VERSION,
      build: APP_BUILD_NUMBER,
      updatedAt: APP_VERSION_UPDATED_AT,
      deployId: APP_DEPLOY_ID,
    },
    {
      headers: {
        'Cache-Control': 'no-store, max-age=0',
      },
    }
  )
}
