export interface Client {
  id: string;
  code: string;
  name: string;
  phone: string | null;
  address: string | null;
  sector: string | null;
  ice: string | null;
  fridge_number?: string | null;
  email: string | null;
  type: string | null;
  prix_type: string | null;
  qr_code: string | null;
  balance: number;
  is_active?: boolean;
  shop_status?: 'ACTIF' | 'FERME';
  closed_reason?: string | null;
  closed_at?: string | null;
  created_at: string;
}

export interface Sale {
  id: string;
  client_id: string;
  seller_id: string;
  sale_date: string;
  total: number;
  payment_method: string;
  check_number: string | null;
  is_validated: boolean;
}

export interface Payment {
  id: string;
  client_id: string;
  amount: number;
  date: string;
  description: string | null;
  created_at: string;
}

export interface FinancialMovement {
  id: string;
  type: string;
  amount: number;
  description: string | null;
  reference_id: string | null;
  reference_type: string | null;
  date: string;
  created_at: string;
}

export interface ClientDetailData {
  client: Client;
  invoices: Sale[];
  payments: Payment[];
  balance: number;
  financialMovements: FinancialMovement[];
}
