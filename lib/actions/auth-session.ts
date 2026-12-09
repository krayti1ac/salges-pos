'use server'

import { clearSellerSessionCookie } from '@/lib/auth/seller-session'

export async function logoutSellerSession() {
  await clearSellerSessionCookie()
  return { ok: true }
}
