import { createHmac, timingSafeEqual } from 'crypto'

export const SELLER_SESSION_COOKIE = 'seller_session'
const DEFAULT_MAX_AGE_SECONDS = 60 * 60 * 24 * 30

function resolveMaxAgeSeconds(override?: number): number {
  if (typeof override === 'number' && Number.isFinite(override) && override > 0) return Math.floor(override)
  const raw = process.env.POS_SESSION_MAX_AGE_SECONDS
  if (raw) {
    const parsed = Number(raw)
    if (Number.isFinite(parsed) && parsed > 0) return Math.floor(parsed)
  }
  return DEFAULT_MAX_AGE_SECONDS
}

export interface SellerSessionSeller {
  id: string
  full_name: string
  seller_code: string
  agency_id?: string
}

export interface SellerSessionAgency {
  id: string
  code: string
  name: string
}

export interface SellerSession {
  seller: SellerSessionSeller
  agency: SellerSessionAgency | null
  permissions?: Record<string, boolean>
  iat: number
  exp: number
  v: 1
}

export interface CreateSellerSessionInput {
  seller: SellerSessionSeller
  agency: SellerSessionAgency | null
  permissions?: Record<string, boolean>
  maxAgeSeconds?: number
}

function getSessionSecret(): string {
  const secret =
    process.env.POS_SESSION_SECRET ||
    process.env.SESSION_SECRET ||
    process.env.AUTH_SECRET
  if (secret) return secret
  const fallbackBase = process.env.NEXT_PUBLIC_SUPABASE_URL
  if (fallbackBase) return `salges-pos-insecure:${fallbackBase}`
  return 'salges-pos-insecure-default'
}

function toBase64Url(input: string): string {
  return Buffer.from(input, 'utf8').toString('base64url')
}

function fromBase64Url(input: string): string {
  return Buffer.from(input, 'base64url').toString('utf8')
}

function signPayload(payloadB64: string): string {
  return createHmac('sha256', getSessionSecret()).update(payloadB64).digest('base64url')
}

export function createSellerSession(input: CreateSellerSessionInput): { token: string; session: SellerSession; maxAgeSeconds: number } {
  const now = Math.floor(Date.now() / 1000)
  const maxAgeSeconds = resolveMaxAgeSeconds(input.maxAgeSeconds)
  const session: SellerSession = {
    seller: input.seller,
    agency: input.agency,
    permissions: input.permissions ?? {},
    iat: now,
    exp: now + maxAgeSeconds,
    v: 1,
  }
  const payloadB64 = toBase64Url(JSON.stringify(session))
  const signature = signPayload(payloadB64)
  return { token: `${payloadB64}.${signature}`, session, maxAgeSeconds }
}

export function verifySellerSessionToken(token: string | undefined | null): SellerSession | null {
  if (!token || typeof token !== 'string') return null
  const parts = token.split('.')
  if (parts.length !== 2) return null
  const [payloadB64, signature] = parts
  if (!payloadB64 || !signature) return null
  const expected = signPayload(payloadB64)
  const sigBuf = Buffer.from(signature)
  const expBuf = Buffer.from(expected)
  if (sigBuf.length !== expBuf.length) return null
  try {
    if (!timingSafeEqual(sigBuf, expBuf)) return null
  } catch {
    return null
  }
  try {
    const parsed = JSON.parse(fromBase64Url(payloadB64)) as Partial<SellerSession>
    if (!parsed || parsed.v !== 1 || !parsed.seller?.id || !parsed.seller?.seller_code) return null
    if (typeof parsed.exp !== 'number' || parsed.exp <= Math.floor(Date.now() / 1000)) return null
    if (parsed.agency !== null && parsed.agency !== undefined) {
      if (!parsed.agency.id || !parsed.agency.code) return null
    }
    return parsed as SellerSession
  } catch {
    return null
  }
}

export function getSellerSessionFromRequestCookies(get: (name: string) => { value: string } | undefined): SellerSession | null {
  return verifySellerSessionToken(get(SELLER_SESSION_COOKIE)?.value)
}

export async function getAuthenticatedSellerSession(): Promise<SellerSession | null> {
  const { cookies } = await import('next/headers')
  const cookieStore = await cookies()
  return verifySellerSessionToken(cookieStore.get(SELLER_SESSION_COOKIE)?.value)
}

export async function setSellerSessionCookie(input: CreateSellerSessionInput): Promise<SellerSession> {
  const { cookies } = await import('next/headers')
  const { token, session, maxAgeSeconds } = createSellerSession(input)
  const cookieStore = await cookies()
  cookieStore.set({
    name: SELLER_SESSION_COOKIE,
    value: token,
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: maxAgeSeconds,
  })
  return session
}

export async function clearSellerSessionCookie(): Promise<void> {
  const { cookies } = await import('next/headers')
  const cookieStore = await cookies()
  cookieStore.set({
    name: SELLER_SESSION_COOKIE,
    value: '',
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 0,
  })
}
