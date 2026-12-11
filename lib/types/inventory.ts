export interface Product {
  id: string
  ordre?: number
  code: string
  designation: string
  pu: number
  ref: string | null
  packaging_qty: number
  stock: number
  valeur: number
  category: string | null
  image_url: string | null
  agency_id: string | null
  created_at: string
  updated_at: string
  optionCommande?: boolean
}

export type StockMovementType =
  | 'VENTE'
  | 'RETOUR'
  | 'TRANSFERT_IN'
  | 'TRANSFERT_OUT'
  | 'ECHANGE'
  | 'AJUSTEMENT'

export interface StockMovement {
  id: string
  seller_id: string
  product_id: string
  type: StockMovementType
  quantity: number
  previous_stock: number
  new_stock: number
  reference_id: string | null
  notes: string | null
  created_at: string
}

export interface InventoryItem {
  id: string
  code: string
  designation: string
  pu: number
  ref: string | null
  packaging_qty: number
  stock: number
  valeur: number
}

export interface UpdateStockInput {
  productId: string
  quantity: number
  type?: StockMovementType
  reason?: string
  referenceId?: string | null
  sellerId?: string
}

export interface TruckInventoryItem {
  id: string
  seller_id: string
  product_id: string
  stock: number
  product: Product
}

export interface InventoryValuation {
  totalValue: number
  totalItems: number
  totalStock: number
  items: InventoryItem[]
}
