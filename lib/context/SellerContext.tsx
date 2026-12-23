"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { logoutSellerSession } from "@/lib/actions/auth-session";
import { safeLocalStorageSetItem } from '@/lib/safe-storage'
import {
  NormalizedPdaPermissions,
  canSellerPerform,
  shouldHideSellerRevenue,
  cachePdaPermissions,
  getCachedPdaPermissions,
  clearCachedPdaPermissions,
  ALL_PDA_ACTIONS,
  type PdaAction,
} from '@/lib/auth/pda-permissions-utils'

export interface Seller {
  id: string;
  full_name: string;
  seller_code: string;
}

export interface Agency {
  id: string;
  code: string;
  name: string;
}

export interface SellerContextValue {
  seller: Seller | null;
  agency: Agency | null;
  permissions: Record<string, boolean>;
  /** PDA-specific permissions (17 keys, normalized with safe defaults) */
  pdaPermissions: NormalizedPdaPermissions;
  /** Generic permission check (legacy, for backward compatibility) */
  hasPermission: (key: string, defaultValue?: boolean) => boolean;
  /** Strict PDA permission check: returns false if explicitly denied or missing */
  canPerform: (action: PdaAction) => boolean;
  /** Reverse logic for cacherCA: true = hide revenue, false = show revenue */
  shouldHideRevenue: () => boolean;
  isAuthenticated: boolean;
  login: (seller: Seller, agency: Agency, permissions?: Record<string, boolean>) => void;
  logout: () => void;
  switchSeller: (sellerId: string) => void;
}

const SellerContext = createContext<SellerContextValue | undefined>(undefined);

const SELLER_STORAGE_KEY = "seller_session";

function getInitialState(): {
  seller: Seller | null;
  agency: Agency | null;
  permissions: Record<string, boolean>;
  pdaPermissions: NormalizedPdaPermissions;
} {
  if (typeof window === "undefined") {
    const defaults: NormalizedPdaPermissions = {} as NormalizedPdaPermissions;
    for (const action of ALL_PDA_ACTIONS) {
      defaults[action] = false;
    }
    return { seller: null, agency: null, permissions: {}, pdaPermissions: defaults };
  }
  try {
    const rawStored =
      sessionStorage.getItem(SELLER_STORAGE_KEY) || localStorage.getItem(SELLER_STORAGE_KEY);

    if (rawStored) {
      const parsed = JSON.parse(rawStored);
      if (parsed && parsed.seller) {
        const basePerms = parsed.permissions ?? {};
        // Load cached PDA permissions for this seller
        let pdaPerms: NormalizedPdaPermissions;
        const cached = getCachedPdaPermissions(parsed.seller.id);
        if (cached) {
          pdaPerms = cached;
        } else {
          // Build from base permissions if no cache
          const defaults: NormalizedPdaPermissions = {} as NormalizedPdaPermissions;
          for (const action of ALL_PDA_ACTIONS) {
            defaults[action] = Boolean(basePerms[action]);
          }
          pdaPerms = defaults;
        }
        return {
          seller: parsed.seller,
          agency: parsed.agency ?? null,
          permissions: basePerms,
          pdaPermissions: pdaPerms,
        };
      }
    }
  } catch {
    // ignore
  }

  const defaults: NormalizedPdaPermissions = {} as NormalizedPdaPermissions;
  for (const action of ALL_PDA_ACTIONS) {
    defaults[action] = false;
  }
  return { seller: null, agency: null, permissions: {}, pdaPermissions: defaults };
}

export function SellerProvider({ children }: { children: React.ReactNode }) {
  const [{ seller, agency, permissions, pdaPermissions }, setSession] = useState(getInitialState);

  const persistSession = (session: { 
    seller: Seller | null; 
    agency: Agency | null; 
    permissions: Record<string, boolean>;
    pdaPermissions?: NormalizedPdaPermissions;
    sellerList?: Seller[] 
  }) => {
    const serialized = JSON.stringify({
      seller: session.seller,
      agency: session.agency,
      permissions: session.permissions,
      sellerList: session.sellerList,
    });
    try {
      if (session.seller && session.agency) {
        sessionStorage.setItem(SELLER_STORAGE_KEY, serialized);
        safeLocalStorageSetItem(SELLER_STORAGE_KEY, serialized);
        // Persist PDA permissions separately for this seller
        if (session.pdaPermissions && session.seller) {
          cachePdaPermissions(session.seller.id, session.pdaPermissions);
        }
      } else {
        sessionStorage.removeItem(SELLER_STORAGE_KEY);
        localStorage.removeItem(SELLER_STORAGE_KEY);
      }
    } catch {}
  };

  const hasPermission = useCallback(
    (key: string, defaultValue = true): boolean => {
      if (!permissions || Object.keys(permissions).length === 0) return defaultValue;
      if (key in permissions) return Boolean(permissions[key]);
      return defaultValue;
    },
    [permissions]
  );

  // Strict PDA permission check - deny if explicitly false or missing
  const canPerform = useCallback(
    (action: PdaAction): boolean => {
      return canSellerPerform(pdaPermissions, action);
    },
    [pdaPermissions]
  );

  // Reverse logic for cacherCA
  const shouldHideRevenue = useCallback(
    (): boolean => {
      return shouldHideSellerRevenue(pdaPermissions);
    },
    [pdaPermissions]
  );

  const login = useCallback(
    (newSeller: Seller, newAgency: Agency, newPermissions?: Record<string, boolean>) => {
      const basePerms = newPermissions || permissions || {};
      // Merge base permissions with any existing cached PDA permissions for this seller
      let mergedPdaPerms: NormalizedPdaPermissions;
      const cached = getCachedPdaPermissions(newSeller.id);
      if (cached) {
        // Start with cached, overlay with any new base permissions
        mergedPdaPerms = { ...cached };
        for (const action of ALL_PDA_ACTIONS) {
          if (action in basePerms) {
            mergedPdaPerms[action] = Boolean(basePerms[action]);
          }
        }
      } else {
        // Build fresh from base permissions
        mergedPdaPerms = {} as NormalizedPdaPermissions;
        for (const action of ALL_PDA_ACTIONS) {
          mergedPdaPerms[action] = Boolean(basePerms[action]);
        }
      }
      
      setSession({ seller: newSeller, agency: newAgency, permissions: basePerms, pdaPermissions: mergedPdaPerms });
      persistSession({ seller: newSeller, agency: newAgency, permissions: basePerms, pdaPermissions: mergedPdaPerms });
    },
    [permissions]
  );

  const logout = useCallback(() => {
    // Clear cached PDA permissions for current seller
    if (seller) {
      clearCachedPdaPermissions(seller.id);
    }
    setSession({ seller: null, agency: null, permissions: {}, pdaPermissions: getInitialState().pdaPermissions });
    try {
      sessionStorage.removeItem(SELLER_STORAGE_KEY);
      localStorage.removeItem(SELLER_STORAGE_KEY);
    } catch {}
    void logoutSellerSession();
  }, [seller]);

  const switchSeller = useCallback((sellerId: string) => {
    const stored =
      sessionStorage.getItem(SELLER_STORAGE_KEY) || localStorage.getItem(SELLER_STORAGE_KEY);
    if (!stored) return;
    try {
      const parsed = JSON.parse(stored);
      const sellerList = parsed.sellerList as Seller[] | undefined;
      const found = sellerList?.find((s) => s.id === sellerId);
      if (found) {
        let basePerms = parsed.permissions ?? {};
        // Load cached PDA permissions for the new seller
        let pdaPerms: NormalizedPdaPermissions;
        const cached = getCachedPdaPermissions(sellerId);
        if (cached) {
          pdaPerms = cached;
        } else {
          // Build from base permissions
          pdaPerms = {} as NormalizedPdaPermissions;
          for (const action of ALL_PDA_ACTIONS) {
            pdaPerms[action] = Boolean(basePerms[action]);
          }
        }
        
        const newSession = { seller: found, agency: parsed.agency, permissions: basePerms, pdaPermissions: pdaPerms, sellerList };
        setSession({ seller: found, agency: parsed.agency, permissions: basePerms, pdaPermissions: pdaPerms });
        persistSession(newSession);
      }
    } catch {
      // ignore
    }
  }, []);

  const value = useMemo(
    () => ({
      seller,
      agency,
      permissions,
      pdaPermissions,
      hasPermission,
      canPerform,
      shouldHideRevenue,
      isAuthenticated: !!seller,
      login,
      logout,
      switchSeller,
    }),
    [seller, agency, permissions, pdaPermissions, hasPermission, canPerform, shouldHideRevenue, login, logout, switchSeller]
  );

  return <SellerContext.Provider value={value}>{children}</SellerContext.Provider>;
}

export function useSeller() {
  const context = useContext(SellerContext);
  if (context === undefined) {
    throw new Error("useSeller must be used within a SellerProvider");
  }
  return context;
}