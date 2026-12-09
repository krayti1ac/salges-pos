import { NextResponse } from 'next/server'
import { requireSellerSessionApi } from '@/lib/auth/require-seller-session'
import { getCandidateFilePaths, readJsonSafely } from '@/lib/shared-paths'
import { formatMoroccanPhoneNumber } from '@/lib/whatsapp'
import {
  MDF_SETTINGS_KEYS,
  buildMdfWhatsAppReportMessage,
  buildResponsableMdfWhatsAppUrl,
  type MdfWhatsAppMessageInput,
} from '@/lib/mdf-whatsapp'

const SETTINGS_FILE = 'shared-system-settings.json'

interface SharedSystemSettingsDoc {
  params: Record<string, boolean | string | number>
}

export async function POST(req: Request) {
  const auth = await requireSellerSessionApi()
  if ('response' in auth) return auth.response

  try {
    const body = (await req.json()) as Partial<MdfWhatsAppMessageInput> & {
      message?: string
    }

    // Always resolve Responsible WhatsApp number strictly from Desktop-configured settings (never client phone)
    const doc = await readJsonSafely<SharedSystemSettingsDoc>(
      getCandidateFilePaths(SETTINGS_FILE),
      { params: {} }
    )
    const p = doc?.params || {}
    const responsablePhone = String(
      p[MDF_SETTINGS_KEYS.RESPONSABLE_PHONE] || process.env.MDF_RESPONSABLE_WHATSAPP || ''
    ).trim()
    const webhookUrl = String(
      p[MDF_SETTINGS_KEYS.WEBHOOK_URL] || process.env.WHATSAPP_MDF_WEBHOOK_URL || ''
    ).trim()
    const webhookApiKey = String(
      p[MDF_SETTINGS_KEYS.WEBHOOK_API_KEY] || process.env.WHATSAPP_MDF_API_KEY || ''
    ).trim()

    const message =
      typeof body.message === 'string' && body.message.trim()
        ? body.message.trim()
        : buildMdfWhatsAppReportMessage({
            refClient: String(body.refClient || ''),
            clientNom: String(body.clientNom || ''),
            clientTel: body.clientTel ?? '',
            clientAdresse: body.clientAdresse ?? '',
            codeFrigo: body.codeFrigo ?? '',
            serialFrigo: body.serialFrigo ?? '',
            typePanne: String(body.typePanne || 'PANNE FRIGO'),
            gpsLink: body.gpsLink ?? '',
            latitude: body.latitude,
            longitude: body.longitude,
            vendeurNom: body.vendeurNom ?? '',
            vendeurTel: body.vendeurTel ?? '',
          })

    const normalizedResponsable = formatMoroccanPhoneNumber(responsablePhone)
    const whatsappUrl = buildResponsableMdfWhatsAppUrl(responsablePhone, message)

    if (!normalizedResponsable || !whatsappUrl) {
      return NextResponse.json({
        ok: false,
        configured: false,
        error: 'Numéro WhatsApp du responsable MDF non configuré dans SALGES Desktop',
        message,
      })
    }

    // If an automated WhatsApp Gateway / Webhook (CallMeBot, UltraMsg, Evolution, Custom Webhook) is configured in Desktop, dispatch automatically server-to-server
    let autoDispatchedByApi = false
    if (webhookUrl) {
      try {
        if (webhookUrl.includes('callmebot.com')) {
          const url = new URL(webhookUrl)
          url.searchParams.set('phone', `+${normalizedResponsable}`)
          url.searchParams.set('text', message)
          if (webhookApiKey && !url.searchParams.has('apikey')) {
            url.searchParams.set('apikey', webhookApiKey)
          }
          const res = await fetch(url.toString(), {
            method: 'GET',
            signal: AbortSignal.timeout(6000),
          })
          autoDispatchedByApi = res.ok
        } else {
          const headers: Record<string, string> = {
            'Content-Type': 'application/json',
          }
          if (webhookApiKey) {
            headers['Authorization'] = `Bearer ${webhookApiKey}`
            headers['x-api-key'] = webhookApiKey
          }
          const res = await fetch(webhookUrl, {
            method: 'POST',
            signal: AbortSignal.timeout(6000),
            headers,
            body: JSON.stringify({
              to: normalizedResponsable,
              phone: `+${normalizedResponsable}`,
              number: normalizedResponsable,
              text: message,
              message,
              body: message,
            }),
          })
          autoDispatchedByApi = res.ok
        }
      } catch {
        autoDispatchedByApi = false
      }
    }

    return NextResponse.json({
      ok: true,
      configured: true,
      responsablePhone: normalizedResponsable,
      whatsappUrl,
      autoDispatchedByApi,
      message,
    })
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error: err instanceof Error ? err.message : 'WhatsApp MDF dispatch error',
      },
      { status: 500 }
    )
  }
}
