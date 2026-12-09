import { safeLocalStorageSetItem } from '@/lib/safe-storage'
export type EmballageTvaRegime = 'HORS_CHAMP' | 'TTC' | 'HT'

export const DEFAULT_TVA_RATES: Array<{ value: number; label: string }> = [
  { value: 0, label: '0% (Cautionnement / ExonÃ©rÃ©)' },
  { value: 7, label: '7% (Taux SpÃ©cifique / Produits Laitiers)' },
  { value: 10, label: '10% (Taux IntermÃ©diaire)' },
  { value: 14, label: '14% (Taux RÃ©duit)' },
  { value: 20, label: '20% (Taux Normal)' },
]

const TVA_STORAGE_KEY = 'salges_custom_tva_rates_v1'

export function getAvailableTvaRates(): number[] {
  if (typeof window === 'undefined') return [0, 7, 10, 14, 20]
  try {
    const raw = window.localStorage.getItem(TVA_STORAGE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw)
      if (Array.isArray(parsed)) {
        return Array.from(new Set([0, 7, 10, 14, 20, ...parsed])).sort((a, b) => a - b)
      }
    }
  } catch {}
  return [0, 7, 10, 14, 20]
}

export function addCustomTvaRate(newRate: number): number[] {
  const valid = Math.round(Number(newRate) * 100) / 100
  if (isNaN(valid) || valid < 0) return getAvailableTvaRates()
  const current = getAvailableTvaRates()
  if (!current.includes(valid)) {
    const updated = [...current, valid].sort((a, b) => a - b)
    if (typeof window !== 'undefined') {
      safeLocalStorageSetItem(TVA_STORAGE_KEY, JSON.stringify(updated))
    }
    return updated
  }
  return current
}

export interface EmballageRecord {
  id: string
  slotIndex: number // 1..7 Ù…Ø·Ø§Ø¨Ù‚ Ù„Ù€ QteEmballage1..7 ÙÙŠ MS Access
  code: string      // كود التغليف في جدول T02 Emballages مثل '100', '200', '250', إلخ
  lookupCode?: string // ÙƒÙˆØ¯ Ø¨Ø¯ÙŠÙ„ Ù…Ø«Ù„ '600'
  nom: string       // اسم التغليف مثل 'CASIER 24', 'D40 HAUT', 'C.PLF'، إلخ
  abreviation?: string // Ø§Ù„Ø§Ø®ØªØµØ§Ø± Ø§Ù„Ù…Ø¹Ø±ÙˆØ¶ ÙÙŠ Ø§Ù„Ø§Ø³ØªÙ…Ø§Ø±Ø§Øª ÙˆØ§Ù„ØªÙ‚Ø§Ø±ÙŠØ±
  prix: number      // Ø³Ø¹Ø± Ø§Ù„Ø¹Ù‡Ø¯Ø© / Ø§Ù„ÙˆØ¯ÙŠØ¹Ø© Ø§Ù„Ø±Ø³Ù…ÙŠØ© Ù„Ù„ØºÙ„Ø§Ù (DH)
  prixAlt?: number  // Ø³Ø¹Ø± Ø¨Ø¯ÙŠÙ„ (Ù…Ø«Ù„ 40 DH Ù„Ù„ØºÙ„Ø§Ù 2)
  typeEmballage?: 'CONSIGNE' | 'PERDU'
  inclusCalcul?: boolean
  regimeTva?: EmballageTvaRegime // 'HORS_CHAMP' (DÃ©pÃ´t/Caution) | 'TTC' | 'HT'
  tauxTva?: number  // Ù†Ø³Ø¨Ø© Ø§Ù„Ø¶Ø±ÙŠØ¨Ø© (0%, 7%, 14%, 20%)
  active: boolean   // Ù…ÙØ¹Ù„ / Ù…Ø¹Ø·Ù„ ÙÙŠ Ø§Ù„Ø§Ø³ØªÙ…Ø§Ø±Ø§Øª
  description?: string
}

export function getDefaultEmballageAbbreviation(item: {
  slotIndex?: number
  code?: string
  nom?: string
}): string {
  const codeUpper = String(item.code || '').trim().toUpperCase()
  const nomUpper = String(item.nom || '').trim().toUpperCase()
  if (codeUpper === '100' || nomUpper === 'CASIER 24') return 'C24'
  if (codeUpper === '200' || codeUpper === '600' || nomUpper === 'D40 HAUT' || nomUpper === 'C.PLF2') return 'D40'
  if (codeUpper === '250' || nomUpper === 'C.PLF') return 'C.PLF'
  if (codeUpper === '251' || nomUpper === 'CASIER TETRA') return 'TETRA'
  if (codeUpper === '252' || nomUpper === 'PALETTE EN BOIS') return 'PA'
  if (codeUpper === '253' || nomUpper === 'AUTRE') return 'AUTRE'
  if (codeUpper === '335' || nomUpper === 'C. A LAIT' || nomUpper === 'C. ALAIT') return 'CAL'
  if (codeUpper === 'PACK' || nomUpper === 'PACK') return 'PACK'
  if (codeUpper === 'CARTON' || nomUpper === 'CARTON') return 'CARTON'
  const fallback = String(item.nom || item.code || '').trim()
  return fallback.length > 12 ? fallback.slice(0, 12).trim() : fallback
}

export function getEmballageAbbreviation(emb?: Partial<EmballageRecord> | null, fallback = ''): string {
  if (!emb) return fallback
  const custom = String(emb.abreviation || '').trim()
  if (custom) return custom
  return getDefaultEmballageAbbreviation(emb) || String(emb.nom || '').trim() || fallback
}

export function computeEmballagePricing(
  prix: number,
  regime: EmballageTvaRegime = 'HORS_CHAMP',
  tauxTva: number = 0
) {
  const p = Number(prix) || 0
  const t = Number(tauxTva) || 0

  if (regime === 'HORS_CHAMP' || t === 0) {
    return {
      prixHT: p,
      montantTva: 0,
      prixTTC: p,
      regimeLabel: 'Hors Champ TVA (0%)',
    }
  }

  if (regime === 'TTC') {
    const divisor = 1 + t / 100
    const prixHT = p / divisor
    const montantTva = p - prixHT
    return {
      prixHT,
      montantTva,
      prixTTC: p,
      regimeLabel: `TTC (${t}%)`,
    }
  }

  const montantTva = p * (t / 100)
  const prixTTC = p + montantTva
  return {
    prixHT: p,
    montantTva,
    prixTTC,
    regimeLabel: `HT + TVA (${t}%)`,
  }
}

export const DEFAULT_EMBALLAGES: EmballageRecord[] = [
  {
    id: 'emb-1',
    slotIndex: 1,
    code: '100',
    nom: 'CASIER 24',
    abreviation: 'C24',
    prix: 24,
    typeEmballage: 'CONSIGNE',
    inclusCalcul: true,
    regimeTva: 'HORS_CHAMP',
    tauxTva: 0,
    active: true,
    description: 'صندوق بلاستيكي 24 قارورة (عهدة قياسية)',
  },
  {
    id: 'emb-2',
    slotIndex: 2,
    code: '200',
    lookupCode: '600',
    nom: 'D40 HAUT',
    abreviation: 'D40',
    prix: 48,
    prixAlt: 40,
    typeEmballage: 'CONSIGNE',
    inclusCalcul: true,
    regimeTva: 'HORS_CHAMP',
    tauxTva: 0,
    active: true,
    description: 'صندوق D40 عالي / صيغة متوسطة دانون (48 درهم / بديل 40 درهم)',
  },
  {
    id: 'emb-3',
    slotIndex: 3,
    code: '250',
    nom: 'C.PLF',
    abreviation: 'C.PLF',
    prix: 32,
    typeEmballage: 'CONSIGNE',
    inclusCalcul: true,
    regimeTva: 'HORS_CHAMP',
    tauxTva: 0,
    active: true,
    description: 'صندوق PLF منتجات الألبان الطازجة',
  },
  {
    id: 'emb-4',
    slotIndex: 4,
    code: '251',
    nom: 'Casier Tetra',
    abreviation: 'TETRA',
    prix: 24,
    typeEmballage: 'CONSIGNE',
    inclusCalcul: true,
    regimeTva: 'HORS_CHAMP',
    tauxTva: 0,
    active: true,
     description: 'صندوق خاص لتغليف بركات تترا باك',
  },
  {
    id: 'emb-5',
    slotIndex: 5,
    code: '252',
    nom: 'PALETTE EN BOIS',
    abreviation: 'PA',
    prix: 200,
    typeEmballage: 'CONSIGNE',
    inclusCalcul: true,
    regimeTva: 'HORS_CHAMP',
    tauxTva: 0,
    active: true,
    description: 'Palette standard en bois euro consignÃ©e usine (200 DH)',
  },
  {
    id: 'emb-6',
    slotIndex: 6,
    code: '253',
    nom: 'AUTRE',
    abreviation: 'AUTRE',
    prix: 0,
    typeEmballage: 'CONSIGNE',
    inclusCalcul: true,
    regimeTva: 'HORS_CHAMP',
    tauxTva: 0,
    active: false,
     description: 'تغليف مساعد غير قياسي (محجوز)',
  },
  {
    id: 'emb-7',
    slotIndex: 7,
    code: '335',
    nom: 'C. A LAIT',
    abreviation: 'CAL',
    prix: 27,
    typeEmballage: 'CONSIGNE',
    inclusCalcul: true,
    regimeTva: 'HORS_CHAMP',
    tauxTva: 0,
    active: true,
     description: 'صندوق حليب مبستر أكياس (27 درهم)',
  },
  {
    id: 'emb-pack',
    slotIndex: 0,
    code: 'PACK',
    nom: 'Pack',
    abreviation: 'PACK',
    prix: 0,
    typeEmballage: 'PERDU',
    inclusCalcul: false,
    regimeTva: 'HORS_CHAMP',
    tauxTva: 0,
    active: true,
    description: 'Pack sous film rÃ©tractable plastique (Emballage perdu non consignÃ©)',
  },
  {
    id: 'emb-carton',
    slotIndex: 0,
    code: 'CARTON',
    nom: 'Carton',
    abreviation: 'CARTON',
    prix: 0,
    typeEmballage: 'PERDU',
    inclusCalcul: false,
    regimeTva: 'HORS_CHAMP',
    tauxTva: 0,
    active: true,
    description: 'Carton ondulÃ© jetable (Emballage perdu non consignÃ©)',
  },
]

function normalizePosEmballageRecord(e: any, idx: number): EmballageRecord {
  const nom = String(e?.nom || '').trim()
  const nomUpper = nom.toUpperCase()
  const isPerdu = e?.typeEmballage === 'PERDU' || nomUpper === 'PACK' || nomUpper === 'CARTON' || nomUpper === 'FILM'
  const slotIndex = e?.slotIndex != null && !Number.isNaN(Number(e.slotIndex))
    ? Number(e.slotIndex)
    : (isPerdu ? 0 : idx + 1)
  const code = String(e?.code || '').trim()
  const rawAbbr = String(e?.abreviation || '').trim()
  return {
    id: e?.id || `emb-${idx + 1}`,
    slotIndex,
    code,
    lookupCode: e?.lookupCode ? String(e.lookupCode).trim() : undefined,
    nom,
    abreviation: rawAbbr || getDefaultEmballageAbbreviation({ slotIndex, code, nom }),
    prix: Number(e?.prix) || 0,
    prixAlt: e?.prixAlt != null ? Number(e.prixAlt) : undefined,
    typeEmballage: (e?.typeEmballage || (isPerdu ? 'PERDU' : 'CONSIGNE')),
    inclusCalcul: e?.inclusCalcul != null ? Boolean(e.inclusCalcul) : !isPerdu,
    regimeTva: e?.regimeTva || 'HORS_CHAMP',
    tauxTva: e?.tauxTva != null ? Number(e.tauxTva) : 0,
    active: e?.active !== false,
    description: e?.description || '',
  }
}

export function getEmballagesTable(): EmballageRecord[] {
  if (typeof window !== 'undefined') {
    try {
      const saved = localStorage.getItem('salges_quick_emballages')
      if (saved) {
        const parsed = JSON.parse(saved)
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed.map((e: any, idx: number) => normalizePosEmballageRecord(e, idx))
        }
      }
      safeLocalStorageSetItem('salges_quick_emballages', JSON.stringify(DEFAULT_EMBALLAGES))
    } catch {}
  }
  return DEFAULT_EMBALLAGES
}

export function saveEmballagesTable(emballages: EmballageRecord[]): void {
  const normalized = emballages.map((e, idx) => normalizePosEmballageRecord(e, idx))
  if (typeof window !== 'undefined') {
    try {
      safeLocalStorageSetItem('salges_quick_emballages', JSON.stringify(normalized))
      window.dispatchEvent(new CustomEvent('salges_emballages_updated', { detail: { emballages: normalized } }))
      window.dispatchEvent(new Event('storage'))

      fetch('/api/sync-emballages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ emballages: normalized }),
      }).catch(() => {})
    } catch {}
  }
}

export function getVisibleEmballages(): EmballageRecord[] {
  const table = getEmballagesTable()
  return table
    .filter((e) => e.active !== false)
    .sort((a, b) => a.slotIndex - b.slotIndex)
}

export function getEmballageByCode(code: string): EmballageRecord | undefined {
  const table = getEmballagesTable()
  const clean = String(code || '').trim()
  return table.find((e) => e.code === clean || (e.lookupCode && e.lookupCode === clean))
}

export function getEmballageBySlot(slot: number): EmballageRecord | undefined {
  const table = getEmballagesTable()
  return table.find((e) => e.slotIndex === slot)
}

