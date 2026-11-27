import type { TruckInventoryItem } from "@/lib/types/inventory";
import type { Client } from "@/lib/types/sales";
import { safeLocalStorageSetItem } from '@/lib/safe-storage'

export interface SavedClientOrderItem {
  productId: string;
  productCode: string;
  designation: string;
  quantity: number;
  unitPrice: number;
}

export interface SavedClientOrder {
  clientId: string;
  clientCode: string;
  dateIso: string;
  items: SavedClientOrderItem[];
}

const STORAGE_KEY = "salges_client_last_orders_v1";

function loadOrdersMap(): Record<string, SavedClientOrder[]> {
  if (typeof window === "undefined") return {};
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

export function saveClientOrderHistory(
  clientId: string,
  clientCode: string,
  items: SavedClientOrderItem[]
): void {
  if (typeof window === "undefined" || !items.length) return;
  try {
    const map = loadOrdersMap();
    const record: SavedClientOrder = {
      clientId,
      clientCode: clientCode || clientId,
      dateIso: new Date().toISOString(),
      items: items.filter((it) => it.quantity > 0 && it.unitPrice > 0),
    };
    if (record.items.length === 0) return;

    const keys = Array.from(new Set([clientId, clientCode].filter(Boolean)));
    for (const k of keys) {
      const existing = Array.isArray(map[k]) ? map[k] : [];
      map[k] = [record, ...existing].slice(0, 5);
    }
    safeLocalStorageSetItem(STORAGE_KEY, JSON.stringify(map));
  } catch {
    // ignore storage errors
  }
}

export function getClientOrderHistory(
  clientId?: string | null,
  clientCode?: string | null
): SavedClientOrder[] {
  const map = loadOrdersMap();
  if (clientId && Array.isArray(map[clientId]) && map[clientId].length > 0) {
    return map[clientId];
  }
  if (clientCode && Array.isArray(map[clientCode]) && map[clientCode].length > 0) {
    return map[clientCode];
  }
  return [];
}

/**
 * Generates either a repeat of the client's last order or an intelligent Danone suggested basket
 * tailored to the client's profile and current truck stock.
 */
export function generateClientOrderItems(
  client: Client,
  truckInventory: TruckInventoryItem[],
  mode: "LAST_ORDER" | "SMART_SUGGESTED"
): {
  items: { inventoryItem: TruckInventoryItem; quantity: number }[];
  sourceLabelAr: string;
  sourceLabelFr: string;
} {
  const available = truckInventory.filter((i) => i.stock > 0);
  if (available.length === 0) {
    return {
      items: [],
      sourceLabelAr: "المخزون فارغ",
      sourceLabelFr: "Stock épuisé",
    };
  }

  const history = getClientOrderHistory(client.id, client.code);

  // 1. Repeat Last Order Mode
  if (mode === "LAST_ORDER" && history.length > 0) {
    const lastOrder = history[0];
    const matched: { inventoryItem: TruckInventoryItem; quantity: number }[] = [];

    for (const savedItem of lastOrder.items) {
      const found = available.find(
        (inv) =>
          inv.product.id === savedItem.productId ||
          inv.product.code === savedItem.productCode
      );
      if (found) {
        const qty = Math.min(savedItem.quantity, found.stock);
        if (qty > 0) {
          matched.push({ inventoryItem: found, quantity: qty });
        }
      }
    }

    if (matched.length > 0) {
      const dateStr = new Date(lastOrder.dateIso).toLocaleDateString("fr-FR", {
        day: "2-digit",
        month: "2-digit",
      });
      return {
        items: matched,
        sourceLabelAr: `آخر فاتورة بتاريخ ${dateStr}`,
        sourceLabelFr: `Dernière facture du ${dateStr}`,
      };
    }
  }

  // 2. Smart Suggested Order Mode (or fallback when no previous order is stored yet)
  if (history.length > 0 && mode === "SMART_SUGGESTED") {
    // Aggregate average quantities across client's recent orders
    const sumMap = new Map<string, { count: number; totalQty: number }>();
    for (const ord of history) {
      for (const it of ord.items) {
        const key = it.productCode || it.productId;
        const cur = sumMap.get(key) || { count: 0, totalQty: 0 };
        cur.count += 1;
        cur.totalQty += it.quantity;
        sumMap.set(key, cur);
      }
    }

    const suggested: { inventoryItem: TruckInventoryItem; quantity: number }[] = [];
    for (const [key, stats] of sumMap.entries()) {
      const found = available.find(
        (inv) => inv.product.code === key || inv.product.id === key
      );
      if (found) {
        const pkg = found.product.packaging_qty || 16;
        const avgQty = Math.round(stats.totalQty / stats.count);
        const roundedToPkg = Math.max(pkg, Math.round(avgQty / pkg) * pkg);
        const finalQty = Math.min(roundedToPkg, found.stock);
        if (finalQty > 0) {
          suggested.push({ inventoryItem: found, quantity: finalQty });
        }
      }
    }

    // Also add 1 fast-moving Danone priority SKU not yet in their basket if available
    const existingIds = new Set(suggested.map((s) => s.inventoryItem.product.id));
    const focusCandidate = available.find(
      (inv) =>
        !existingIds.has(inv.product.id) &&
        /danette|activia|jibi|raibi|jamila|assil|yawmy/i.test(inv.product.designation)
    );
    if (focusCandidate && suggested.length < 6) {
      const pkg = focusCandidate.product.packaging_qty || 16;
      suggested.push({
        inventoryItem: focusCandidate,
        quantity: Math.min(pkg, focusCandidate.stock),
      });
    }

    if (suggested.length > 0) {
      return {
        items: suggested,
        sourceLabelAr: "مقترح ذكي بناءً على مسحوبات الزبون + منتجات دانون الأساسية",
        sourceLabelFr: "Suggestion IA basée sur l'historique client + Focus Danone",
      };
    }
  }

  // 3. Default Habitual Danone Assortment for Grocery Stores (when client has no prior local history)
  const isGros = client.prix_type === "gros" || client.prix_type === "demi_gros";
  const crateMultiplier = isGros ? 2 : 1;

  // Prioritize core Danone categories: Lait, Raibi/Boisson, Yaourt (Assil/Yawmy/Veloute), Dessert (Danette/Flan)
  const priorityPatterns = [
    /lait|سليم|حليب|تسمية/i,
    /raibi|jamila|رايبي|جميلة|jibi|جيبي/i,
    /assil|yawmy|أصيل|يومي|velout|مفيد|moufid/i,
    /danette|دانيت|activia|أكتيفيا|danino|دانينو/i,
  ];

  const picked: { inventoryItem: TruckInventoryItem; quantity: number }[] = [];
  const usedIds = new Set<string>();

  for (const regex of priorityPatterns) {
    const match = available.find(
      (inv) => !usedIds.has(inv.product.id) && regex.test(inv.product.designation)
    );
    if (match) {
      usedIds.add(match.product.id);
      const pkg = match.product.packaging_qty || 16;
      const desired = pkg * crateMultiplier;
      picked.push({
        inventoryItem: match,
        quantity: Math.min(desired, match.stock),
      });
    }
  }

  // Fallback to top 4 available items if product names didn't match regexes
  if (picked.length === 0) {
    for (const inv of available.slice(0, 4)) {
      const pkg = inv.product.packaging_qty || 16;
      picked.push({
        inventoryItem: inv,
        quantity: Math.min(pkg * crateMultiplier, inv.stock),
      });
    }
  }

  return {
    items: picked,
    sourceLabelAr:
      mode === "LAST_ORDER"
        ? "تشكيلة الزبون المعتادة (حليب ومشتقات دانون)"
        : "الطلب المقترح القياسي لمحلات البقالة (دانون)",
    sourceLabelFr:
      mode === "LAST_ORDER"
        ? "Panier habituel client (Assortiment Danone)"
        : "Commande suggérée standard (Assortiment Danone)",
  };
}

