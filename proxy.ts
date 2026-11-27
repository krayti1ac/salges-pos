import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'
import { SELLER_SESSION_COOKIE, verifySellerSessionToken } from '@/lib/auth/seller-session'

function isPublicAssetPath(pathname: string) {
  return (
    pathname.startsWith('/_next') ||
    pathname === '/favicon.ico' ||
    pathname === '/manifest.json' ||
    pathname === '/sw.js' ||
    pathname === '/offline.html' ||
    pathname.startsWith('/icons') ||
    pathname.startsWith('/images') ||
    /\.(?:svg|png|jpg|jpeg|gif|webp|ico|css|js|txt|xml|map|woff2?)$/i.test(pathname)
  )
}

function unauthorizedApiResponse() {
  return NextResponse.json({ error: 'Unauthorized', code: 'INVALID_SESSION' }, { status: 401 })
}

function settingsAllowedWithoutSession() {
  if (process.env.REQUIRE_SETTINGS_SESSION === 'true') return false
  if (process.env.REQUIRE_SETTINGS_SESSION === 'false') return true
  // Default: protect in production, keep accessible in development for PDA/device setup.
  return process.env.NODE_ENV !== 'production'
}

export function proxy(req: NextRequest) {
  const pathname = req.nextUrl.pathname
  const sessionToken = req.cookies.get(SELLER_SESSION_COOKIE)?.value
  const session = verifySellerSessionToken(sessionToken)

  if (isPublicAssetPath(pathname)) {
    return NextResponse.next()
  }

  if (pathname.startsWith('/api')) {
    if (pathname.startsWith('/api/auth') || pathname === '/api/version') return NextResponse.next()
    // Telegram webhooks may use their own secret; allow through here and enforce in-route when configured.
    if (pathname === '/api/telegram/alert') return NextResponse.next()
    return session ? NextResponse.next() : unauthorizedApiResponse()
  }

  if (pathname === '/login') {
    return NextResponse.next()
  }

  if (pathname === '/settings' && settingsAllowedWithoutSession()) {
    return NextResponse.next()
  }

  if (!session) {
    const loginUrl = new URL('/login', req.url)
    if (pathname && pathname !== '/') loginUrl.searchParams.set('next', pathname)
    return NextResponse.redirect(loginUrl)
  }

  return NextResponse.next()
}

export const config = {
  matcher: ['/((?!_next/static|_next/image).*)'],
}
