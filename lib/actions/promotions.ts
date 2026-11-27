"use server"

import { getSharedFilePath, getCandidateFilePaths, readJsonSafely, writeJsonAtomically } from "@/lib/shared-paths"

export type PromoType = 'buy_x_get_y' | 'family_volume' | 'order_total_gift' | 'percentage_discount'

export interface PromotionRule {
  id: string
  titleAr: string
  titleFr: string
  description: string
  promoType: PromoType
  isActive: boolean
  triggerProductCodes?: string[]
  triggerCategory?: string
  minQuantity: number
  rewardProductCode: string
  rewardDesignation: string
  rewardQtyPerTier: number
  maxFreePerSale?: number
  discountPercent?: number
  startDate?: string
  endDate?: string
}

const DEFAULT_PROMOTIONS: PromotionRule[] = [
  {
    id: "promo-jamila-10-plus-1",
    titleAr: "عرض رايبي جميلة 10 + 1 مجاناً",
    titleFr: "Offre Jamila 10 + 1 Gratuit",
    description: "عند شراء كل 10 علب رايبي جميلة، تحصل على 1 علبة إضافية مجاناً (10+1)",
    promoType: "buy_x_get_y",
    isActive: true,
    triggerProductCodes: ["1160"],
    minQuantity: 10,
    rewardProductCode: "1160",
    rewardDesignation: "JAMILA GRENADINE 165G (مجاني / Gratuit)",
    rewardQtyPerTier: 1,
    maxFreePerSale: 10,
  },
  {
    id: "promo-salim-20-plus-1",
    titleAr: "عرض حليب سليم طري 20 + 1 مجاناً",
    titleFr: "Offre Salim Frais 20 + 1 Gratuit",
    description: "عند شراء 20 كيس حليب سليم طري، تحصل على كيس مجاني إضافي",
    promoType: "buy_x_get_y",
    isActive: true,
    triggerProductCodes: ["1010"],
    minQuantity: 20,
    rewardProductCode: "1010",
    rewardDesignation: "LP SALIM ELO 47CL (مجاني / Gratuit)",
    rewardQtyPerTier: 1,
    maxFreePerSale: 5,
  },
  {
    id: "promo-derives-24-plus-2",
    titleAr: "عرض باقة المشتقات والياغورت (24 + 2 رايبي)",
    titleFr: "Pack Dérivés & Yaourts (24 + 2 Jamila)",
    description: "عند شراء 24 وحدة من مشتقات دانون (Dérivés)، تحصل على 2 رايبي جميلة مجاناً",
    promoType: "family_volume",
    isActive: true,
    triggerCategory: "Dérive",
    minQuantity: 24,
    rewardProductCode: "1160",
    rewardDesignation: "JAMILA GRENADINE 165G (مجاني / Gratuit)",
    rewardQtyPerTier: 2,
    maxFreePerSale: 6,
  },
  {
    id: "promo-actimel-12-plus-1",
    titleAr: "عرض أكتيميل 12 + 1 مجاناً",
    titleFr: "Offre Actimel Protect 12 + 1 Gratuit",
    description: "عند شراء 12 وحدة أكتيميل، تحصل على وحدة مجاناً",
    promoType: "buy_x_get_y",
    isActive: true,
    triggerProductCodes: ["1100", "1101"],
    minQuantity: 12,
    rewardProductCode: "1100",
    rewardDesignation: "ACTIMEL PROTECT 100G (مجاني / Gratuit)",
    rewardQtyPerTier: 1,
    maxFreePerSale: 3,
  },
]

export async function getPromotions(): Promise<PromotionRule[]> {
  try {
    const candidates = getCandidateFilePaths("shared-promotions.json")
    const rules = await readJsonSafely<PromotionRule[]>(candidates, DEFAULT_PROMOTIONS)
    return rules && rules.length > 0 ? rules : DEFAULT_PROMOTIONS
  } catch (err) {
    console.error("[getPromotions] Error:", err)
    return DEFAULT_PROMOTIONS
  }
}

export async function savePromotions(promotions: PromotionRule[]): Promise<{ success: boolean; error?: string }> {
  try {
    const targetPath = getSharedFilePath("shared-promotions.json")
    const ok = await writeJsonAtomically(targetPath, promotions)
    if (!ok) return { success: false, error: "Failed to save promotions file" }
    return { success: true }
  } catch (err: any) {
    return { success: false, error: err?.message || "Unknown error" }
  }
}

export async function togglePromotion(promoId: string, active: boolean): Promise<{ success: boolean; error?: string }> {
  try {
    const current = await getPromotions()
    const updated = current.map((p) => (p.id === promoId ? { ...p, isActive: active } : p))
    return await savePromotions(updated)
  } catch (err: any) {
    return { success: false, error: err?.message || "Unknown error" }
  }
}

