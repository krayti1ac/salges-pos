import type { Client, PaymentMethod } from '@/lib/types/sales'
import type { Product, TruckInventoryItem } from '@/lib/types/inventory'

export type View = 'catalog' | 'clients' | 'checkout'

export interface CartLine {
  product: TruckInventoryItem['product']
  truckStock: number
  quantity: number
  discount: number
  unitPrice: number
  isPromo?: boolean
  promoRuleId?: string
  promoTitle?: string
}

export interface ExchangeCartLine {
  product: Product
  quantity: number
  unitPrice: number
  discount?: number
  reason: string
  dlcDate?: string
}

export interface PaymentInfo {
  method: PaymentMethod
  regAmount: number
  checkNumber: string
  dueDate: string
}

export const NO_SALE_REASONS = [
  { id: 'closed', labelAr: 'المحل مغلق', labelFr: 'Magasin fermé' },
  { id: 'has_stock', labelAr: 'لديه مخزون كافٍ', labelFr: 'Stock suffisant' },
  { id: 'fridge_broken', labelAr: 'ثلاجة معطلة', labelFr: 'Frigo en panne' },
  { id: 'owner_absent', labelAr: 'غياب صاحب المحل', labelFr: 'Propriétaire absent' },
  { id: 'payment_issue', labelAr: 'رصيد معلق / تأجيل الدفع', labelFr: 'Problème de crédit' },
  { id: 'no_demand', labelAr: 'لا رغبة في الشراء اليوم', labelFr: 'Pas de besoin' },
]

export const DEFAULT_DAILY_CHANGE_QUOTA_DH = 300
export const STORAGE_KEY_DAILY_EXCHANGES = 'salges_daily_exchanges_v1'
export const POS_REMARQUES_CACHE_KEY = 'salges_pos_remarques_cache'

export const DEFAULT_EXCHANGE_REASONS = [
  { id: 'DLC / Périmé', labelAr: 'منتهي الصلاحية (DLC / Périmé)', labelFr: 'DLC dépassée / Périmé' },
  { id: 'Gonflage / Bombage', labelAr: 'انتفاخ العلبة (Gonflage)', labelFr: 'Gonflage / Bombage' },
  { id: 'Casse Transport', labelAr: 'كسر / تلف (Casse)', labelFr: 'Casse / Écrasé' },
  { id: 'Défaut Opercule', labelAr: 'ثقب الغطاء / تسرب (Opercule)', labelFr: 'Défaut opercule / Fuite' },
  { id: 'Chaîne de Froid', labelAr: 'مشكلة برودة (Chaîne froid)', labelFr: 'Rupture chaîne de froid' },
]

export const EMPTY_CLIENT: Client = {
  id: "",
  agency_id: "",
  sector_id: null,
  code: "",
  name: "",
  phone: null,
  ice: null,
  address: null,
  balance: 0,
  prix_type: "detail",
  notes: null,
  is_active: true,
  created_at: "",
  updated_at: "",
}
