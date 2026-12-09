import type { PromotionRule } from "@/lib/actions/promotions"
import type { TruckInventoryItem } from "@/lib/types/inventory"
import { safeLocalStorageSetItem } from '@/lib/safe-storage'

export interface CartLineWithPromo {
  product: TruckInventoryItem["product"]
  truckStock: number
  quantity: number
  discount: number
  unitPrice: number
  isPromo?: boolean
  promoRuleId?: string
  promoTitle?: string
}

export interface AppliedPromoSummary {
  ruleId: string
  title: string
  rewardDesignation: string
  freeQuantity: number
  savingDH: number
}

export interface PromoEvaluationResult {
  updatedCart: CartLineWithPromo[]
  appliedPromos: AppliedPromoSummary[]
  totalSavingsDH: number
  hasNewPromoAdded: boolean
}

const LOCAL_STORAGE_KEY = "salges_promotions_cache"

/**
 * Cache promotions for 100% offline PDA usage.
 */
export function cachePromotionsLocally(rules: PromotionRule[]) {
  if (typeof window === "undefined") return
  try {
    safeLocalStorageSetItem(LOCAL_STORAGE_KEY, JSON.stringify(rules))
  } catch (err) {
    console.warn("Failed to cache promotions locally", err)
  }
}

/**
 * Retrieve promotions from offline cache or defaults.
 */
export function getCachedPromotionsLocally(defaultRules: PromotionRule[]): PromotionRule[] {
  if (typeof window === "undefined") return defaultRules
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw)
      if (Array.isArray(parsed) && parsed.length > 0) return parsed
    }
  } catch (err) {
    console.warn("Failed to read promotions cache", err)
  }
  return defaultRules
}

/**
 * Core Danone Promotions & Gratuités Engine.
 * Dynamically calculates free goods (Gratuités) based on active rules and cart contents.
 */
export function evaluateCartPromotions(
  cart: CartLineWithPromo[],
  rules: PromotionRule[],
  availableProducts: TruckInventoryItem[],
  isAr: boolean = true
): PromoEvaluationResult {
  // 1. Separate regular user-selected lines from auto promo lines
  const userLines = cart.filter((line) => !line.isPromo)
  const previousPromoRuleIds = new Set(
    cart.filter((l) => l.isPromo && l.promoRuleId).map((l) => l.promoRuleId!)
  )

  const activeRules = rules.filter((r) => r.isActive)
  const promoLines: CartLineWithPromo[] = []
  const appliedPromos: AppliedPromoSummary[] = []
  let totalSavingsDH = 0
  let hasNewPromoAdded = false

  for (const rule of activeRules) {
    let eligibleQty = 0

    if (rule.promoType === "buy_x_get_y" && rule.triggerProductCodes && rule.triggerProductCodes.length > 0) {
      const triggers = rule.triggerProductCodes.map((c) => c.trim().toLowerCase())
      eligibleQty = userLines
        .filter((l) => triggers.includes(l.product.code.trim().toLowerCase()))
        .reduce((sum, l) => sum + l.quantity, 0)
    } else if (rule.promoType === "family_volume" && rule.triggerCategory) {
      const cat = rule.triggerCategory.trim().toLowerCase()
      eligibleQty = userLines
        .filter((l) => (l.product.category || "").trim().toLowerCase() === cat)
        .reduce((sum, l) => sum + l.quantity, 0)
    } else if (rule.promoType === "order_total_gift") {
      eligibleQty = userLines.reduce((sum, l) => sum + l.quantity, 0)
    }

    if (eligibleQty >= rule.minQuantity && rule.minQuantity > 0) {
      const tiers = Math.floor(eligibleQty / rule.minQuantity)
      let freeCount = tiers * rule.rewardQtyPerTier

      if (rule.maxFreePerSale && rule.maxFreePerSale > 0) {
        freeCount = Math.min(freeCount, rule.maxFreePerSale)
      }

      if (freeCount > 0) {
        // Find product definition in truck products
        const matchedItem = availableProducts.find(
          (item) => item.product.code.trim().toLowerCase() === rule.rewardProductCode.trim().toLowerCase()
        )

        const regularUnitPrice = matchedItem?.product.pu || 2.50
        const saving = Math.round(freeCount * regularUnitPrice * 100) / 100
        totalSavingsDH += saving

        const promoTitle = isAr ? rule.titleAr : rule.titleFr

        const promoLine: CartLineWithPromo = {
          product: matchedItem
            ? {
                ...matchedItem.product,
                designation: `🎁 [GRATUIT] ${matchedItem.product.designation}`,
              }
            : {
                id: `promo-${rule.rewardProductCode}`,
                code: rule.rewardProductCode,
                designation: `🎁 [GRATUIT] ${rule.rewardDesignation}`,
                category: "Gratuité",
                pu: 0,
                packaging_qty: 1,
                stock: 99,
                valeur: 0,
                ref: "PROMO",
                image_url: null,
                agency_id: null,
                created_at: new Date().toISOString(),
                updated_at: new Date().toISOString(),
              },
          truckStock: matchedItem ? matchedItem.stock : 99,
          quantity: freeCount,
          discount: 100,
          unitPrice: 0,
          isPromo: true,
          promoRuleId: rule.id,
          promoTitle,
        }

        promoLines.push(promoLine)

        appliedPromos.push({
          ruleId: rule.id,
          title: promoTitle,
          rewardDesignation: rule.rewardDesignation,
          freeQuantity: freeCount,
          savingDH: saving,
        })

        if (!previousPromoRuleIds.has(rule.id)) {
          hasNewPromoAdded = true
        }
      }
    }
  }

  return {
    updatedCart: [...userLines, ...promoLines],
    appliedPromos,
    totalSavingsDH: Math.round(totalSavingsDH * 100) / 100,
    hasNewPromoAdded,
  }
}

