/**
 * PDA Permissions Utility Module
 * 
 * Normalizes and enforces PDA permissions from Supabase or shared-permissions.json fallback.
 * Handles reverse logic for `cacherCA` (true = hide revenue) and safe fallback when no permissions record exists.
 */

// ============================================================
// Permission Action Types
// ============================================================

/** All 17 PDA permission keys as defined in the database and shared-permissions.json */
export type PdaAction =
  | 'suppTicket'       // Supprimer le ticket / bon de livraison
  | 'credit'           // Vente à crédit (Autoriser Crédit)
  | 'prevente'         // Pré-commandes / Préventes
  | 'venteDirect'      // Vente directe
  | 'avoir'            // Avoir / Retours / Échanges (Avoir / Changes)
  | 'reglement'        // Encaissements / Règlements
  | 'livraisonCmds'    // Bons de livraison / Commandes
  | 'ajClient'         // Ajouter un client
  | 'modeReglement'    // Mode de règlement : Chèque / Effet (CHEQ/EFF)
  | 'remiseClient'     // Remise / Réduction client
  | 'cacherCA'         // Cacher le chiffre d'affaires / Montants (LOGIQUE INVERSE)
  | 'modifierClient'   // Modifier un client
  | 'affectationArticles' // Affectation articles
  | 'changesMobile'    // Échanges / Changes mobile
  | 'modifierCmds'     // Modifier les commandes
  | 'saisirCharges'    // Saisir les charges / dépenses
  | 'quotaCmds';       // Quota commandes

/** Human-readable labels for each permission (for UI tooltips/labels) */
export const PDA_ACTION_LABELS: Record<PdaAction, { ar: string; fr: string }> = {
  suppTicket: { ar: 'حذف الوصل', fr: 'Supprimer le bon' },
  credit: { ar: 'البيع بالأجل', fr: 'Vente à crédit' },
  prevente: { ar: 'الطلبات المسبقة', fr: 'Pré-commandes' },
  venteDirect: { ar: 'البيع المباشر', fr: 'Vente directe' },
  avoir: { ar: 'الإرجاع والتبديل', fr: 'Avoir / Échanges' },
  reglement: { ar: 'التصفيات/التحصيلات', fr: 'Règlements/Encaissements' },
  livraisonCmds: { ar: 'أوامر التوصيل', fr: 'Bons de livraison' },
  ajClient: { ar: 'إضافة زبون', fr: 'Ajouter un client' },
  modeReglement: { ar: 'طريقة الدفع (شيك/كمبيالة)', fr: 'Mode paiement (Chèque/Effet)' },
  remiseClient: { ar: 'الخصم للزبون', fr: 'Remise client' },
  cacherCA: { ar: 'إخفاء رقم المعاملات', fr: 'Cacher CA / Montants' },
  modifierClient: { ar: 'تعديل الزبون', fr: 'Modifier client' },
  affectationArticles: { ar: 'توزيع المقالات', fr: 'Affectation articles' },
  changesMobile: { ar: 'التبديل بالجوال', fr: 'Changes mobile' },
  modifierCmds: { ar: 'تعديل الطلبات', fr: 'Modifier commandes' },
  saisirCharges: { ar: 'تسجيل المصاريف', fr: 'Saisir charges' },
  quotaCmds: { ar: 'حصة الطلبات', fr: 'Quota commandes' },
};

/** Actions that gate UI elements in the Sale Checkout flow */
export const SALE_UI_ACTIONS: PdaAction[] = [
  'credit',         // CREDIT payment method button
  'modeReglement',  // CHEQ/EFF payment method button
  'remiseClient',   // Discount % field in QuantityModal & cart lines
  'suppTicket',     // Delete line / remove from cart (X button)
];

/** Actions that gate client management operations */
export const CLIENT_OPS_ACTIONS: PdaAction[] = [
  'ajClient',          // Add client button
  'modifierClient',    // Edit client button
  'avoir',             // Avoir/Returns action
  'changesMobile',     // Changes/Exchanges action
  'saisirCharges',     // Expenses action
  'cacherCA',          // Revenue display (reverse logic)
];

/** All 17 actions for iteration */
export const ALL_PDA_ACTIONS: PdaAction[] = [
  'suppTicket',
  'credit',
  'prevente',
  'venteDirect',
  'avoir',
  'reglement',
  'livraisonCmds',
  'ajClient',
  'modeReglement',
  'remiseClient',
  'cacherCA',
  'modifierClient',
  'affectationArticles',
  'changesMobile',
  'modifierCmds',
  'saisirCharges',
  'quotaCmds',
];

// ============================================================
// Types
// ============================================================

/** Raw permission entry from database or JSON */
export interface RawPdaPermission {
  permission_key: string;
  is_allowed: boolean;
}

/** Normalized permissions map: action -> allowed (boolean) */
export type NormalizedPdaPermissions = Record<PdaAction, boolean>;

/** Result of permission check */
export interface PermissionCheckResult {
  allowed: boolean;
  reason?: string;
}

// ============================================================
// Normalization
// ============================================================

/**
 * Default permissions when no record exists: all FALSE (deny by default for safety)
 * Exception: `cacherCA` defaults to FALSE meaning "do NOT hide" = SHOW revenue.
 */
function getDefaultPermissions(): NormalizedPdaPermissions {
  const defaults: NormalizedPdaPermissions = {} as NormalizedPdaPermissions;
  for (const action of ALL_PDA_ACTIONS) {
    defaults[action] = false;
  }
  return defaults;
}

/**
 * Normalize raw permissions array/object into a typed map with safe defaults.
 * - Missing keys default to `false` (deny)
 * - `cacherCA`: true = HIDE revenue, false = SHOW revenue
 * @param raw Array of { permission_key, is_allowed } or object map
 * @returns Normalized permissions with all 17 keys present
 */
export function normalizePdaPermissions(raw: RawPdaPermission[] | Record<string, boolean> | null | undefined): NormalizedPdaPermissions {
  const defaults = getDefaultPermissions();
  
  if (!raw) return defaults;
  
  const result = { ...defaults };
  
  // Helper to properly convert values to boolean (handles 'true'/'false' strings)
  const toBool = (val: unknown): boolean => {
    if (typeof val === 'boolean') return val;
    if (typeof val === 'string') return val.toLowerCase() === 'true';
    return Boolean(val);
  };
  
  if (Array.isArray(raw)) {
    for (const entry of raw) {
      const key = entry.permission_key as PdaAction;
      if (key in result) {
        result[key] = toBool(entry.is_allowed);
      }
    }
  } else if (typeof raw === 'object') {
    for (const [key, value] of Object.entries(raw)) {
      if (key in result) {
        result[key as PdaAction] = toBool(value);
      }
    }
  }
  
  return result;
}

// ============================================================
// Permission Checks
// ============================================================

/**
 * Check if a seller can perform a specific action.
 * - Returns `false` (deny) if permission is explicitly `false`
 * - Returns `true` (allow) if permission is explicitly `true`
 * - Returns `false` (deny) if permission key is missing (safe default)
 * @param permissions Normalized permissions map
 * @param action Action to check
 * @returns true if allowed, false if denied
 */
export function canSellerPerform(permissions: NormalizedPdaPermissions, action: PdaAction): boolean {
  // Explicit deny: key exists and is false
  if (action in permissions && permissions[action] === false) {
    return false;
  }
  // Explicit allow: key exists and is true
  if (action in permissions && permissions[action] === true) {
    return true;
  }
  // Missing key: safe default = deny
  return false;
}

/**
 * Check if seller revenue (CA) should be hidden.
 * REVERSE LOGIC: `cacherCA: true` = HIDE revenue, `cacherCA: false` = SHOW revenue
 * @param permissions Normalized permissions map
 * @returns true if revenue should be HIDDEN, false if VISIBLE
 */
export function shouldHideSellerRevenue(permissions: NormalizedPdaPermissions): boolean {
  return permissions.cacherCA === true;
}

/**
 * Get human-readable label for a permission action
 * @param action Permission action
 * @param language 'ar' or 'fr'
 * @returns Label string
 */
export function getPdaPermissionLabel(action: PdaAction, language: 'ar' | 'fr' = 'fr'): string {
  const labels = PDA_ACTION_LABELS[action];
  return labels ? labels[language] : action;
}

// ============================================================
// LocalStorage Cache Keys
// ============================================================

/** LocalStorage key for caching PDA permissions per seller */
export const PDA_PERMISSIONS_STORAGE_PREFIX = 'salges_pda_permissions_';

/** Get the localStorage key for a specific seller */
export function getPdaPermissionsStorageKey(sellerId: string): string {
  return `${PDA_PERMISSIONS_STORAGE_PREFIX}${sellerId}`;
}

/** Save permissions to localStorage cache */
export function cachePdaPermissions(sellerId: string, permissions: NormalizedPdaPermissions): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(getPdaPermissionsStorageKey(sellerId), JSON.stringify(permissions));
  } catch {
    // Ignore storage errors
  }
}

/** Load permissions from localStorage cache */
export function getCachedPdaPermissions(sellerId: string): NormalizedPdaPermissions | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(getPdaPermissionsStorageKey(sellerId));
    if (raw) {
      return JSON.parse(raw) as NormalizedPdaPermissions;
    }
  } catch {
    // Ignore parse errors
  }
  return null;
}

/** Clear cached permissions for a seller (on logout/switch) */
export function clearCachedPdaPermissions(sellerId: string): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem(getPdaPermissionsStorageKey(sellerId));
  } catch {
    // Ignore
  }
}