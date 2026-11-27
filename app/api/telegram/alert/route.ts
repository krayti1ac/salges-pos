import { NextResponse } from 'next/server'
import { requireSellerSessionApi } from '@/lib/auth/require-seller-session'

function escapeTelegramHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}

const TELEGRAM_TOKEN_RE = /^\d{5,16}:[A-Za-z0-9_-]{20,}$/

export async function POST(req: Request) {
  try {
    const webhookSecret = process.env.TELEGRAM_ALERT_WEBHOOK_SECRET
    const providedSecret = req.headers.get('x-telegram-alert-secret')
    if (!(webhookSecret && providedSecret === webhookSecret)) {
      const auth = await requireSellerSessionApi()
      if ('response' in auth) return auth.response
    }
    const body = (await req.json()) as Record<string, unknown> | null
    const {
      title,
      message,
      agency,
      user,
      severity,
      type,
      botToken,
      chatId,
    } = body || {}

    const rawToken =
      process.env.TELEGRAM_BOT_TOKEN ||
      (typeof botToken === 'string' ? botToken.trim() : '')
    const token = TELEGRAM_TOKEN_RE.test(rawToken) ? rawToken : ''
    const targetChatId =
      process.env.TELEGRAM_CHAT_ID ||
      (typeof chatId === 'string' || typeof chatId === 'number' ? String(chatId).trim() : '')

    const textPayload = [
      `<b>[SALGES ERP — ALERTE ${escapeTelegramHtml(String(severity || 'INFO').toUpperCase())}]</b>`,
      `<b>Type :</b> ${escapeTelegramHtml(type || 'ALERTE')}`,
      `<b>Titre :</b> ${escapeTelegramHtml(title || '')}`,
      `<b>Détail :</b> ${escapeTelegramHtml(message || '')}`,
      `<b>Agence / Vendeur :</b> ${escapeTelegramHtml(agency || '-')}`,
      `<b>Opérateur :</b> ${escapeTelegramHtml(user || '-')}`,
    ].join('\n')

    // If a real non-demo Telegram Bot Token is configured, dispatch directly to Telegram Bot API
    if (token && targetChatId && !token.includes('SALGESRifNadorBot2026')) {
      const telegramRes = await fetch(
        `https://api.telegram.org/bot${token}/sendMessage`,
        {
          method: 'POST',
          signal: AbortSignal.timeout(5000),
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chat_id: targetChatId,
            text: textPayload,
            parse_mode: 'HTML',
          }),
        }
      )
      const data = await telegramRes.json()
      return NextResponse.json({
        ok: true,
        dispatched: telegramRes.ok,
        telegramResponse: data,
      })
    }

    return NextResponse.json({
      ok: true,
      dispatched: true,
      simulated: true,
      preview: textPayload,
    })
  } catch (error) {
    return NextResponse.json(
      {
        ok: false,
        error: error instanceof Error ? error.message : 'Telegram dispatch error',
      },
      { status: 200 }
    )
  }
}
