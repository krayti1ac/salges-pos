import { getTodayLocalDate, toLocalDateKey } from "./date-range";

export interface CreditSaleLike {
  id: string;
  invoice_number: string;
  total: number;
  payment_method?: string | null;
  reg_amount?: number | null;
  created_at: string;
  cancelled?: boolean;
  client?: {
    id?: string;
    name?: string | null;
    code?: string | null;
    balance?: number | null;
  } | null;
}

export interface CreditSettlementLike {
  saleId: string;
  invoiceNumber: string;
  paidAmount: number;
  invoicePaidAfter?: number;
}

const SETTLED_EPSILON = 0.009;

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Computes the total amount paid so far against a specific credit invoice,
 * combining server-persisted `reg_amount` and local settlement records
 * without double-counting.
 */
export function getInvoicePaidAmount(
  sale: CreditSaleLike,
  settlements: CreditSettlementLike[] = []
): number {
  const total = Math.max(0, Number(sale.total) || 0);
  const serverPaid = Math.max(0, Number(sale.reg_amount) || 0);

  const matching = settlements.filter(
    (s) =>
      (s.saleId && s.saleId === sale.id) ||
      (s.invoiceNumber && s.invoiceNumber === sale.invoice_number)
  );

  let localPaid = 0;
  for (const rec of matching) {
    if (typeof rec.invoicePaidAfter === "number" && Number.isFinite(rec.invoicePaidAfter)) {
      localPaid = Math.max(localPaid, rec.invoicePaidAfter);
    } else {
      localPaid = round2(localPaid + Math.max(0, Number(rec.paidAmount) || 0));
    }
  }

  return Math.min(total, round2(Math.max(serverPaid, localPaid)));
}

/**
 * Computes the remaining unpaid amount on a specific credit invoice.
 */
export function getInvoiceRemainingAmount(
  sale: CreditSaleLike,
  settlements: CreditSettlementLike[] = []
): number {
  const total = Math.max(0, Number(sale.total) || 0);
  if (total <= SETTLED_EPSILON) return 0;

  // If the client's overall balance is explicitly <= 0, no credit remains due.
  if (
    sale.client &&
    typeof sale.client.balance === "number" &&
    Number.isFinite(sale.client.balance) &&
    sale.client.balance <= SETTLED_EPSILON
  ) {
    return 0;
  }

  const paid = getInvoicePaidAmount(sale, settlements);
  const remaining = round2(total - paid);
  return remaining <= SETTLED_EPSILON ? 0 : remaining;
}

/**
 * Returns true if the credit invoice has been fully settled.
 */
export function isCreditInvoiceFullySettled(
  sale: CreditSaleLike,
  settlements: CreditSettlementLike[] = []
): boolean {
  return getInvoiceRemainingAmount(sale, settlements) <= SETTLED_EPSILON;
}

/**
 * Filters sales to ONLY today's non-cancelled CREDIT invoices that are NOT yet
 * fully settled. Once fully settled, an invoice disappears from `/sales/credit`
 * and remains visible in `/sales/history`.
 */
export function filterTodayUnsettledCreditSales<T extends CreditSaleLike>(
  sales: T[],
  options: {
    todayDate?: string;
    settlements?: CreditSettlementLike[];
    searchQuery?: string;
  } = {}
): T[] {
  const today = (options.todayDate || getTodayLocalDate()).trim();
  const settlements = options.settlements || [];
  const q = (options.searchQuery || "").trim().toLowerCase();

  return sales.filter((sale) => {
    if (sale.cancelled) return false;

    const pm = String(sale.payment_method || "").toUpperCase();
    if (pm !== "CREDIT") return false;

    if (toLocalDateKey(sale.created_at) !== today) return false;

    if (isCreditInvoiceFullySettled(sale, settlements)) return false;

    if (q) {
      const matchName = sale.client?.name?.toLowerCase().includes(q);
      const matchCode = sale.client?.code?.toLowerCase().includes(q);
      const matchInv = sale.invoice_number?.toLowerCase().includes(q);
      if (!matchName && !matchCode && !matchInv) return false;
    }

    return true;
  });
}

export type SalesHistoryPaymentFilter = "ALL" | "ESPECE" | "CREDIT" | "CHEQ/EFF";

/**
 * Filters sales for `/sales/history` (سجل الفواتير):
 * ONLY today's invoices that are:
 * - Cash (ESPECE / CASH)
 * - Cheque (CHEQ/EFF / CHEQUE)
 * - CREDIT invoices that have been FULLY settled.
 * Unsettled CREDIT invoices are excluded here (they appear in `/sales/credit`).
 */
export function filterTodaySettledSalesHistory<T extends CreditSaleLike>(
  sales: T[],
  options: {
    todayDate?: string;
    settlements?: CreditSettlementLike[];
    paymentFilter?: SalesHistoryPaymentFilter;
    searchQuery?: string;
  } = {}
): T[] {
  const today = (options.todayDate || getTodayLocalDate()).trim();
  const settlements = options.settlements || [];
  const paymentFilter = options.paymentFilter || "ALL";
  const q = (options.searchQuery || "").trim().toLowerCase();

  return sales.filter((sale) => {
    if (toLocalDateKey(sale.created_at) !== today) return false;

    const pm = String(sale.payment_method || "ESPECE").toUpperCase();
    const isCash = pm === "ESPECE" || pm === "CASH";
    const isCheque = pm.includes("CHEQ");
    const isCredit = pm === "CREDIT";

    if (isCredit) {
      if (!isCreditInvoiceFullySettled(sale, settlements)) return false;
    } else if (!isCash && !isCheque) {
      return false;
    }

    if (paymentFilter === "ESPECE" && !isCash) return false;
    if (paymentFilter === "CHEQ/EFF" && !isCheque) return false;
    if (paymentFilter === "CREDIT" && !isCredit) return false;

    if (q) {
      const matchName = sale.client?.name?.toLowerCase().includes(q);
      const matchCode = sale.client?.code?.toLowerCase().includes(q);
      const matchInv = sale.invoice_number?.toLowerCase().includes(q);
      if (!matchName && !matchCode && !matchInv) return false;
    }

    return true;
  });
}

export interface CreditCollectionClientLike {
  id: string;
  code: string;
  name: string;
  balance?: number | null;
  phone?: string | null;
  sector?: { name?: string | null } | null;
}

export interface OldCreditClientEntry<T extends CreditCollectionClientLike> {
  client: T;
  oldCreditBalance: number;
  todayCreditBalance: number;
}

function normalizeClientKey(value?: string | null): string {
  return String(value || "").trim().toLowerCase();
}

function saleMatchesClient(
  sale: CreditSaleLike,
  client: CreditCollectionClientLike
): boolean {
  const saleClientId = normalizeClientKey(sale.client?.id);
  const saleClientCode = normalizeClientKey(sale.client?.code);
  const clientId = normalizeClientKey(client.id);
  const clientCode = normalizeClientKey(client.code);

  if (clientId && (saleClientId === clientId || saleClientCode === clientId)) {
    return true;
  }
  if (clientCode && (saleClientCode === clientCode || saleClientId === clientCode)) {
    return true;
  }
  return false;
}

/**
 * Computes a client's OLD credit balance (strictly excluding today's unsettled
 * credit invoices, which belong in `/sales/credit`).
 */
export function getClientOldCreditSummary(
  client: CreditCollectionClientLike,
  todayCreditSales: CreditSaleLike[] = [],
  options: {
    todayDate?: string;
    settlements?: CreditSettlementLike[];
  } = {}
): { oldCreditBalance: number; todayCreditBalance: number } {
  const today = (options.todayDate || getTodayLocalDate()).trim();
  const settlements = options.settlements || [];
  const totalBalance = Math.max(0, Number(client.balance) || 0);

  if (totalBalance <= SETTLED_EPSILON) {
    return { oldCreditBalance: 0, todayCreditBalance: 0 };
  }

  let todayCreditBalance = 0;
  for (const sale of todayCreditSales) {
    if (sale.cancelled) continue;
    if (String(sale.payment_method || "").toUpperCase() !== "CREDIT") continue;
    if (toLocalDateKey(sale.created_at) !== today) continue;
    if (!saleMatchesClient(sale, client)) continue;
    todayCreditBalance = round2(
      todayCreditBalance + getInvoiceRemainingAmount(sale, settlements)
    );
  }

  const rawOld = round2(totalBalance - todayCreditBalance);
  const oldCreditBalance = rawOld <= SETTLED_EPSILON ? 0 : rawOld;
  return { oldCreditBalance, todayCreditBalance };
}

/**
 * Filters clients for `/caisse/collection` (تحصيل الكريدي):
 * ONLY clients whose OLD credit balance (excluding today's credit invoices)
 * is strictly greater than 0.
 */
export function filterOldCreditClients<T extends CreditCollectionClientLike>(
  clients: T[],
  todayCreditSales: CreditSaleLike[] = [],
  options: {
    todayDate?: string;
    settlements?: CreditSettlementLike[];
    searchQuery?: string;
  } = {}
): OldCreditClientEntry<T>[] {
  const q = (options.searchQuery || "").trim().toLowerCase();
  const results: OldCreditClientEntry<T>[] = [];

  for (const client of clients) {
    const { oldCreditBalance, todayCreditBalance } = getClientOldCreditSummary(
      client,
      todayCreditSales,
      options
    );
    if (oldCreditBalance <= SETTLED_EPSILON) continue;

    if (q) {
      const matchName = client.name.toLowerCase().includes(q);
      const matchCode = client.code.toLowerCase().includes(q);
      const matchSector = client.sector?.name?.toLowerCase().includes(q);
      const matchPhone = client.phone?.includes(q);
      if (!matchName && !matchCode && !matchSector && !matchPhone) continue;
    }

    results.push({ client, oldCreditBalance, todayCreditBalance });
  }

  return results.sort((a, b) => b.oldCreditBalance - a.oldCreditBalance);
}
