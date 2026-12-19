export type PaymentMethod = 'ESPECE' | 'CHEQ/EFF' | 'CREDIT'

export type PriceType = 'detail' | 'gros' | 'demi_gros'

export interface Client {
  id: string
  agency_id: string
  sector_id: string | null
  code: string
  name: string
  phone: string | null
  ice: string | null
  fridge_number?: string | null
  address: string | null
  balance: number
  prix_type: PriceType
  notes: string | null
  is_active: boolean
  shop_status?: 'ACTIF' | 'FERME'
  closed_reason?: string | null
  closed_at?: string | null
  created_at: string
  updated_at: string
  visit_frequency?: string | null
  visit_days?: number[] | null
  last_visit_at?: string | null
  last_visit_outcome?: 'SALE' | 'NO_SALE' | string | null
  weekly_visit_rate?: number | null
  recent_visits_count?: number | null
  latitude?: number | null
  longitude?: number | null
  credit_limit?: number | null
  is_cash_only?: boolean | null
  is_credit_blocked?: boolean | null
  payment_delay_days?: number | null
  casiers_balance?: number | null
  qr_code?: string | null
  sector?: {
    id: string
    name: string
    code: string
  } | null
}

export interface Sector {
  id: string
  agency_id: string
  code: string
  name: string
  visit_frequency?: string | null
  visit_days?: number[] | null
}

export interface ClientVisitRecord {
  id: string
  client_id: string
  seller_id?: string | null
  agency_id?: string | null
  outcome: 'SALE' | 'NO_SALE'
  reason_ar?: string | null
  sale_id?: string | null
  gps_lat?: number | null
  gps_lng?: number | null
  visited_at: string
}

export interface Agency {
  id: string
  code: string
  name: string
  phone: string | null
  address: string | null
}

export interface Seller {
  id: string
  agency_id: string
  full_name: string
  seller_code: string
  phone: string | null
}

export interface SaleItemInput {
  productId: string
  quantity: number
  packageCount: number
  unitPrice: number
  discount: number
  totalLine: number
  costPrice?: number
}

export interface SaleItem {
  id: string
  sale_id: string
  product_id: string
  quantity: number
  unit_price: number
  discount: number
  total: number
  cost_price?: number
  product?: {
    code: string
    designation: string
    ref: string | null
  } | null
}

export interface SaleExchangeItemInput {
  productId: string
  code?: string
  ref?: string | null
  designation?: string
  quantity: number
  unitPrice: number
  totalLine: number
  reason: string
  dlcDate?: string | null
}

export interface SaleExchangeItem {
  id: string
  product_id: string
  code: string
  ref?: string | null
  designation: string
  quantity: number
  unit_price: number
  total: number
  reason: string
  dlc_date?: string | null
}

export interface PaymentSummary {
  method: PaymentMethod
  regAmount: number
  checkNumber?: string | null
  dueDate?: string | null
  total: number
  balanceDue: number
}

export interface Invoice {
  id: string
  invoice_number: string
  header: string
  seller: Seller
  client: Client
  items: SaleItem[]
  payment: PaymentSummary
  total: number
  gross_total?: number
  exchange_total?: number
  exchange_items?: SaleExchangeItem[]
  discount: number
  reg_amount: number
  balance_due: number
  payment_method: PaymentMethod
  check_number: string | null
  due_date: string | null
  signature?: string | null
  clientTxId?: string | null
  casiers_delivered?: number
  casiers_returned?: number
  casiers_balance_after?: number
  gps_lat?: number | null
  gps_lng?: number | null
  created_at: string
}

export interface CreateSaleInput {
  sellerId: string
  clientId: string
  items: SaleItemInput[]
  paymentMethod: PaymentMethod
  regAmount: number
  discount?: number
  exchangeItems?: SaleExchangeItemInput[]
  exchangeTotal?: number
  checkNumber?: string | null
  dueDate?: string | null
  idempotencyKey?: string | null
  temporaryInvoiceNumber?: string | null
  clientTxId?: string | null
  signature?: string | null
  casiersDelivered?: number
  casiersReturned?: number
  gpsLat?: number | null
  gpsLng?: number | null
  requireRemotePersistence?: boolean
}

export interface Sale {
  id: string
  invoiceNumber: string
  clientId: string
  sellerId: string
  total: number
  grossTotal?: number
  exchangeTotal?: number
  exchangeItems?: SaleExchangeItem[]
  discount: number
  regAmount: number
  paymentMethod: string
  checkNumber: string | null
  dueDate: string | null
  signature?: string | null
  clientTxId?: string | null
  createdAt: string
}

export interface ProductExchange {
  id: string
  seller_id: string
  client_id: string
  returned_product_id: string
  returned_qty: number
  replacement_product_id: string
  replacement_qty: number
  reason: string | null
  created_at: string
}

export interface Transfer {
  id: string
  seller_id: string
  from_warehouse: string
  to_warehouse: string
  product_id: string
  quantity: number
  type: 'TRANSFERT_IN' | 'TRANSFERT_OUT'
  notes: string | null
  created_at: string
  products?: {
    code: string
    designation: string
  } | null
}

export interface Expense {
  id: string
  seller_id: string
  category: string
  amount: number
  date: string
  description: string | null
  created_at: string
}

export interface FinancialMovement {
  id: string
  type: string
  amount: number
  description: string | null
  reference_id: string | null
  reference_type: string | null
  date: string
  created_at: string
  solde?: number
}
