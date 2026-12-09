import { formatMoroccanPhoneNumber } from './whatsapp'

export type MdfAuditStatus = 'CONFORME' | 'CONCURRENTS' | 'NETTOYAGE' | 'PANNE'

export type MdfTraitementStatus =
  | 'NOUVEAU'
  | 'ENVOYE_RESPONSABLE'
  | 'EN_COURS'
  | 'TRAITE'

export interface MdfResponsibleWhatsappConfig {
  responsablePhone: string
  responsableNom: string
  autoSendOnSave: boolean
  webhookUrl?: string
  webhookApiKey?: string
}

export const MDF_SETTINGS_KEYS = {
  RESPONSABLE_PHONE: 'mdf_responsable_whatsapp',
  RESPONSABLE_NOM: 'mdf_responsable_nom',
  AUTO_SEND_ON_SAVE: 'mdf_whatsapp_auto_send',
  WEBHOOK_URL: 'mdf_whatsapp_webhook_url',
  WEBHOOK_API_KEY: 'mdf_whatsapp_api_key',
} as const

export const MDF_COMMON_PROBLEM_TYPES: Array<{
  code: string
  labelFr: string
  labelAr: string
}> = [
  { code: 'RESSORT PORTE', labelFr: 'RESSORT PORTE', labelAr: 'نابض الباب (RESSORT PORTE)' },
  { code: 'PB REFROIDISSEMENT', labelFr: 'PB REFROIDISSEMENT', labelAr: 'ضعف/انعدام التبريد (REFROIDISSEMENT)' },
  { code: 'PB COULISSEMENT', labelFr: 'PB COULISSEMENT', labelAr: 'انزلاق الباب (COULISSEMENT)' },
  { code: 'PB MOTEUR', labelFr: 'PB MOTEUR', labelAr: 'عطل المحرك (MOTEUR)' },
  { code: 'PB THERMOSTAT', labelFr: 'PB THERMOSTAT', labelAr: 'التيرموستات (THERMOSTAT)' },
  { code: "FUITE D'EAU", labelFr: "FUITE D'EAU", labelAr: "تسرب المياه (FUITE D'EAU)" },
  { code: 'PB ELECTRICITÉ', labelFr: 'PB ELECTRICITÉ', labelAr: 'مشكل كهرباء (ELECTRICITÉ)' },
  { code: 'PB ECLAIRAGE', labelFr: 'PB ECLAIRAGE', labelAr: 'عطل الإضاءة (ECLAIRAGE)' },
  { code: "CAGE D'AVANT", labelFr: "CAGE D'AVANT", labelAr: "الشبكة الأمامية (CAGE D'AVANT)" },
  { code: 'HABILLAGE', labelFr: 'HABILLAGE', labelAr: 'واجهة/تغليف الثلاجة (HABILLAGE)' },
  { code: 'JOINT DE PORTE', labelFr: 'JOINT DE PORTE', labelAr: 'مطاط الباب (JOINT DE PORTE)' },
]

export function extractEmbeddedMapsUrl(text?: string | null): string | null {
  if (!text || typeof text !== 'string') return null
  const match = text.match(/https?:\/\/(?:maps\.app\.goo\.gl|goo\.gl\/maps|(?:www\.)?google\.[a-z.]+\/maps)[^\s)]*/i)
  return match ? match[0].trim() : null
}

export function extractFridgeCodeFromText(text?: string | null): string | null {
  if (!text || typeof text !== 'string') return null
  const match = text.match(/\b((?:EVR|UGUR)[A-Z0-9_-]{3,})\b/i)
  return match ? match[1].toUpperCase() : null
}

export function resolveMdfMapsLink(params: {
  gpsLink?: string | null
  address?: string | null
  latitude?: number | null
  longitude?: number | null
}): string {
  const fromGps = extractEmbeddedMapsUrl(params.gpsLink)
  if (fromGps) return fromGps
  if (params.gpsLink && /^https?:\/\//i.test(params.gpsLink.trim())) {
    return params.gpsLink.trim()
  }
  const fromAddress = extractEmbeddedMapsUrl(params.address)
  if (fromAddress) return fromAddress

  const lat = typeof params.latitude === 'number' ? params.latitude : Number(params.latitude)
  const lng = typeof params.longitude === 'number' ? params.longitude : Number(params.longitude)
  if (Number.isFinite(lat) && Number.isFinite(lng) && (lat !== 0 || lng !== 0)) {
    return `https://www.google.com/maps?q=${lat},${lng}`
  }

  return ''
}

export function cleanPhoneCompact(phone?: string | null): string {
  if (!phone) return ''
  return String(phone).replace(/[^\d+]/g, '').trim()
}

export interface MdfWhatsAppMessageInput {
  refClient: string
  clientNom: string
  clientTel?: string | null
  clientAdresse?: string | null
  codeFrigo?: string | null
  serialFrigo?: string | null
  typePanne: string
  gpsLink?: string | null
  latitude?: number | null
  longitude?: number | null
  vendeurNom?: string | null
  vendeurTel?: string | null
}

/**
 * Generates the exact MDF fridge inspection / breakdown WhatsApp message for the Responsible:
 *
 * ( 5597 ) zeg25 MOHAMED EL BOUTOUBI / EVR06501500352:*111504278*
 *
 * ▫  🔧  *RESSORT PORTE*
 * ▫ 🌍  https://maps.app.goo.gl/MqEzRUvKL82zJbDu6  ☎ 0624361995
 * ▫ 🚛  MDF 📱0654051029
 */
export function buildMdfWhatsAppReportMessage(input: MdfWhatsAppMessageInput): string {
  const code = String(input.refClient || '').trim() || '0000'

  let cleanName = String(input.clientNom || '').trim() || 'CLIENT'
  const trailingCodeRe = new RegExp(`\\s*\\(\\s*${code.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\)\\s*$`)
  cleanName = cleanName.replace(trailingCodeRe, '').trim()

  let rawCode = String(input.codeFrigo || '').trim()
  let rawSerial = String(input.serialFrigo || '').trim()

  if (rawCode.includes(':') && !rawSerial) {
    const [cPart, sPart] = rawCode.split(':')
    rawCode = (cPart || '').trim()
    rawSerial = (sPart || '').replace(/\*/g, '').trim()
  } else if (rawSerial.includes(':') && !rawCode) {
    const [cPart, sPart] = rawSerial.split(':')
    rawCode = (cPart || '').trim()
    rawSerial = (sPart || '').replace(/\*/g, '').trim()
  }

  rawCode = rawCode.replace(/\*/g, '').trim()
  rawSerial = rawSerial.replace(/\*/g, '').trim()

  const embeddedCode = extractFridgeCodeFromText(cleanName)
  if (embeddedCode && (!rawCode || rawCode === rawSerial)) {
    rawCode = embeddedCode
  }

  if (rawCode && rawSerial && rawCode.toLowerCase() === rawSerial.toLowerCase()) {
    if (embeddedCode && embeddedCode.toLowerCase() === rawCode.toLowerCase()) {
      rawSerial = ''
    } else {
      rawCode = ''
    }
  }

  let headerLine = `( ${code} ) ${cleanName}`
  const nameHasCode =
    Boolean(rawCode) && cleanName.toLowerCase().includes(rawCode.toLowerCase())

  if (rawCode && rawSerial) {
    if (nameHasCode) {
      headerLine = `( ${code} ) ${cleanName}:*${rawSerial}*`
    } else {
      headerLine = `( ${code} ) ${cleanName} / ${rawCode}:*${rawSerial}*`
    }
  } else if (rawSerial) {
    headerLine = `( ${code} ) ${cleanName}:*${rawSerial}*`
  } else if (rawCode) {
    if (nameHasCode) {
      const escapedCode = rawCode.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      headerLine = `( ${code} ) ${cleanName.replace(new RegExp(escapedCode, 'i'), `*${rawCode}*`)}`
    } else {
      headerLine = `( ${code} ) ${cleanName} / *${rawCode}*`
    }
  }

  const problem =
    String(input.typePanne || '')
      .replace(/\*/g, '')
      .trim() || 'PANNE FRIGO'

  const mapsLink =
    resolveMdfMapsLink({
      gpsLink: input.gpsLink,
      address: input.clientAdresse,
      latitude: input.latitude,
      longitude: input.longitude,
    }) || 'Non renseigné'

  const clientTel = cleanPhoneCompact(input.clientTel) || '-'
  const vendeurNom = String(input.vendeurNom || '').trim() || 'MDF'
  const vendeurTel = cleanPhoneCompact(input.vendeurTel)

  const lineProblem = `▫  🔧  *${problem}*`
  const lineLocation = `▫ 🌍  ${mapsLink}  ☎ ${clientTel}`
  const lineSeller = vendeurTel
    ? `▫ 🚛  ${vendeurNom} 📱${vendeurTel}`
    : `▫ 🚛  ${vendeurNom}`

  return `${headerLine}\n\n${lineProblem}\n${lineLocation}\n${lineSeller}`
}

/**
 * Builds the WhatsApp URL strictly targeting the Responsible's phone number configured in Desktop
 * (NEVER the client's phone number).
 */
export function buildResponsableMdfWhatsAppUrl(
  responsablePhone: string | null | undefined,
  message: string
): string | null {
  const normalized = formatMoroccanPhoneNumber(responsablePhone)
  if (!normalized || normalized.replace(/\D/g, '').length < 9) {
    return null
  }
  return `https://wa.me/${normalized}?text=${encodeURIComponent(message)}`
}
