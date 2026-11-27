export interface AdminDashboardStats {
  dailyRevenue: number
  dailyCash: number
  dailyCheques: number
  dailyCredits: number
  depotStockValue: number
  truckStockValue: number
  totalStockValue: number
  activeTrucks: number
  todaySalesCount: number
}

export interface SellerOverview {
  id: string
  full_name: string
  seller_code: string
  phone: string | null
  todayInvoices: number
  todayRevenue: number
  todayCash: number
  truckStockValue: number
  lastSaleAt: string | null
  status: 'active' | 'idle' | 'offline'
}

export interface RecentSale {
  id: string
  invoice_number: string
  total: number
  payment_method: string
  reg_amount: number
  created_at: string
  client: { name: string; code: string } | null
  seller: { full_name: string; seller_code: string } | null
}

export interface DepotProduct {
  id: string
  code: string
  designation: string
  ref: string | null
  pu: number
  stock: number
  packaging_qty: number
  category: string | null
  image_url: string | null
  valeur: number
  stockColis: number
  stockUnites: number
}

export interface TruckItem {
  id: string
  seller_id: string
  product_id: string
  stock: number
  product: {
    id: string
    code: string
    designation: string
    ref: string | null
    pu: number
    packaging_qty: number
    category: string | null
    image_url: string | null
  }
}

export interface StockMovement {
  id: string
  seller_id: string
  product_id: string
  type: 'VENTE' | 'RETOUR' | 'TRANSFERT_IN' | 'TRANSFERT_OUT' | 'ECHANGE' | 'AJUSTEMENT' | 'RECEPTION_USINE'
  quantity: number
  previous_stock: number
  new_stock: number
  reference_id: string | null
  notes: string | null
  created_at: string
  product?: {
    id: string
    code: string
    designation: string
  }
  seller?: {
    id: string
    full_name: string
    seller_code: string
  }
}

export interface SellerForSelect {
  id: string
  seller_code: string
  full_name: string
}

export interface LoadingRecord {
  id: string
  seller_id: string
  type: 'BON_CHARGEMENT' | 'BON_DECHARGEMENT'
  items: LoadingItem[]
  total_value: number
  created_at: string
  seller?: {
    id: string
    full_name: string
    seller_code: string
  }
}

export interface LoadingItem {
  product_id: string
  product_code: string
  product_designation: string
  pu: number
  cartons: number
  units: number
  total_value: number
}

export interface AdminSale {
  id: string
  invoice_number: string
  created_at: string
  seller_id: string
  seller_name: string
  seller_code: string
  client_id: string
  client_name: string
  client_code: string
  sector_id: string | null
  sector_name: string | null
  total: number
  discount: number
  reg_amount: number
  balance_due: number
  payment_method: 'ESPECE' | 'CHEQ/EFF' | 'CREDIT'
  check_number: string | null
  due_date: string | null
  items: {
    product_id: string
    product_code: string
    product_designation: string
    product_ref: string | null
    quantity: number
    unit_price: number
    discount: number
    total: number
  }[]
}

export interface AdminSeller {
  id: string
  agency_id: string
  full_name: string
  seller_code: string
  phone: string | null
  sectors: { id: string; name: string; code: string }[]
  todayInvoices: number
  todayRevenue: number
  todayCash: number
  truckStockValue: number
  lastSaleAt: string | null
  status: 'active' | 'idle' | 'offline'
}

export interface AdminProduct {
  id: string
  code: string
  designation: string
  ref: string | null
  pu: number
  packaging_qty: number
  category: string | null
  image_url: string | null
  agency_id: string
  stock: number
  is_active: boolean
  created_at: string
}

export interface AdminClotureResult {
  success: boolean
  error?: string
  sellerName?: string
  sellerCode?: string
  actualCashReceived?: number
  expectedCash?: number
  difference?: number
  receiptNumber?: string
  receiptDate?: string
}

export interface SalesFilters {
  dateFrom?: string
  dateTo?: string
  sellerId?: string
  paymentMethod?: string
  search?: string
}

export interface AdminClient {
  id: string
  code: string
  name: string
  phone: string | null
  address: string | null
  sector_id: string | null
  sector_name: string | null
  sector_code: string | null
  prix_type: string
  seller_id: string | null
  seller_name: string | null
  seller_code: string | null
  balance: number
  is_active: boolean
  last_sale_at: string | null
  created_at: string
}

export interface ClientFinancialStatement {
  client: AdminClient
  invoices: {
    id: string
    invoice_number: string
    date: string
    total: number
    discount: number
    reg_amount: number
    balance_due: number
    payment_method: string
    check_number: string | null
    due_date: string | null
  }[]
  payments: {
    id: string
    amount: number
    date: string
    description: string | null
    created_at: string
  }[]
  returns: {
    id: string
    quantity: number
    refund_amount: number
    reason: string
    created_at: string
  }[]
  cumulative_balance: number
}

export interface AdminCheque {
  id: string
  check_number: string
  bank_name: string | null
  client_id: string
  client_name: string
  client_code: string
  seller_id: string
  seller_name: string
  seller_code: string
  amount: number
  received_date: string
  due_date: string | null
  status: 'in_portfolio' | 'deposited' | 'encashed' | 'bounced'
  sale_id: string
  invoice_number: string
  created_at: string
}

export interface TreasuryMovement {
  id: string
  type: string
  amount: number
  description: string | null
  reference_id: string | null
  reference_type: string | null
  date: string
  created_at: string
  solde: number
  category?: string
  seller_name?: string | null
}

export interface ExpenseWithSeller {
  id: string
  category: string
  amount: number
  date: string
  description: string | null
  created_at: string
  seller_id: string | null
  seller_name: string | null
  seller_code: string | null
  approved: boolean | null
}

export interface ReportData {
  salesByProduct: {
    product_id: string
    product_code: string
    product_designation: string
    total_quantity: number
    total_revenue: number
  }[]
  salesBySeller: {
    seller_id: string
    seller_name: string
    seller_code: string
    sector_name: string
    total_sales: number
    total_quantity: number
  }[]
  returnsReport: {
    id: string
    client_name: string
    product_code: string
    quantity: number
    refund_amount: number
    reason: string
    created_at: string
  }[]
  dailyCloture: {
    date: string
    total_sales: number
    total_cash: number
    total_cheques: number
    total_credits: number
    total_expenses: number
    net_cash: number
  }[]
}

export interface AdminPreOrder {
  id: string
  client_id: string
  client_name: string
  client_code: string
  seller_id: string | null
  seller_name: string | null
  seller_code: string | null
  items: {
    product_id: string
    product_code: string
    product_designation: string
    quantity: number
    unit_price: number
    total: number
  }[]
  total: number
  status: 'PENDING' | 'VALIDATED' | 'DELIVERED' | 'CANCELLED'
  notes: string | null
  truck_id: string | null
  truck_name: string | null
  created_at: string
}

export interface AdminExchange {
  id: string
  seller_id: string
  seller_name: string
  seller_code: string
  client_id: string | null
  client_name: string
  client_code: string
  returned_product_id: string
  returned_product_code: string
  returned_product_designation: string
  returned_qty: number
  replacement_product_id: string | null
  replacement_product_code: string | null
  replacement_product_designation: string | null
  replacement_qty: number | null
  reason: string | null
  type: 'CHANGE' | 'AVOIR'
  created_at: string
}

export interface AdminReturn {
  id: string
  client_id: string | null
  client_name: string
  product_id: string
  product_code: string
  product_designation: string
  quantity: number
  reason: string
  refund_amount: number
  seller_id: string | null
  seller_name: string | null
  created_at: string
}

export interface AdminTransfer {
  id: string
  seller_id: string
  seller_name: string
  seller_code: string
  from_warehouse: string
  from_warehouse_type: 'DEPOT' | 'CAMION'
  to_warehouse: string
  to_warehouse_type: 'DEPOT' | 'CAMION'
  product_id: string
  product_code: string
  product_designation: string
  quantity: number
  notes: string | null
  status: 'PENDING' | 'APPROVED' | 'REJECTED'
  created_at: string
}

export interface AdminSector {
  id: string
  agency_id: string
  code: string
  name: string
  visit_days: string[]
  seller_id: string | null
  seller_name: string | null
  seller_code: string | null
  clients_count: number
}

export interface AdminTarif {
  client_type: 'detail' | 'gros' | 'demi_gros'
  label: string
  max_discount: number
  products: {
    product_id: string
    product_code: string
    product_designation: string
    base_price: number
    final_price: number
  }[]
}

export interface AgencyDetails {
  id: string
  code: string
  name: string
  phone: string | null
  address: string | null
  header1: string | null
  header2: string | null
  footer1: string | null
  footer2: string | null
  quartier: string | null
  logo_url: string | null
  cachet_url: string | null
  created_at: string
  updated_at: string
}

export interface AdminUser {
  id: string
  agency_id: string | null
  agency_name: string | null
  agency_code: string | null
  full_name: string
  email: string | null
  phone: string | null
  seller_code: string | null
  role: 'admin' | 'seller' | 'operator'
  is_active: boolean
  created_at: string
}

export interface PdaPermission {
  id: string
  profile_id: string
  permission_key: string
  is_allowed: boolean
}

export interface MonthlyObjective {
  id: string
  seller_id: string
  seller_code: string
  seller_name: string
  month: number
  year: number
  amount: number
}

export interface ObjectiveSummary {
  seller_id: string
  seller_code: string
  seller_name: string
  agency_id: string | null
  agency_name: string | null
  objectives: {
    month: number
    year: number
    amount: number
    id: string | null
  }[]
}

export interface OrderFilters {
  dateFrom?: string
  dateTo?: string
  sellerId?: string
  clientId?: string
  status?: string
  search?: string
}

export interface ExchangeFilters {
  dateFrom?: string
  dateTo?: string
  sellerId?: string
  type?: 'CHANGE' | 'AVOIR' | ''
  search?: string
}

export interface TransferFilters {
  dateFrom?: string
  dateTo?: string
  sellerId?: string
  status?: string
  search?: string
}

export interface SellerCommission {
  id: string
  seller_id: string
  product_id: string
  product_code: string
  product_designation: string
  gain: number
  gain_percent: number
  erreur: string | null
}

export interface CommissionModelOption {
  seller_id: string
  seller_code: string
  seller_name: string
}
