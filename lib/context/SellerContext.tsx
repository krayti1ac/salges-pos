"use client";

import { createContext, useCallback, useContext, useMemo, useState } from "react";
import { logoutSellerSession } from "@/lib/actions/auth-session";
import { safeLocalStorageSetItem } from '@/lib/safe-storage'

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
  hasPermission: (key: string, defaultValue?: boolean) => boolean;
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
} {
  if (typeof window === "undefined") return { seller: null, agency: null, permissions: {} };
  try {
    const rawStored =
      sessionStorage.getItem(SELLER_STORAGE_KEY) || localStorage.getItem(SELLER_STORAGE_KEY);

    if (rawStored) {
      const parsed = JSON.parse(rawStored);
      if (parsed && parsed.seller) {
        return {
          seller: parsed.seller,
          agency: parsed.agency ?? null,
          permissions: parsed.permissions ?? {},
        };
      }
    }
  } catch {
    // ignore
  }

  return { seller: null, agency: null, permissions: {} };
}

export function SellerProvider({ children }: { children: React.ReactNode }) {
  const [{ seller, agency, permissions }, setSession] = useState(getInitialState);

  const persistSession = (session: { seller: Seller | null; agency: Agency | null; permissions: Record<string, boolean>; sellerList?: Seller[] }) => {
    const serialized = JSON.stringify(session);
    try {
      if (session.seller && session.agency) {
        sessionStorage.setItem(SELLER_STORAGE_KEY, serialized);
        safeLocalStorageSetItem(SELLER_STORAGE_KEY, serialized);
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

  const login = useCallback(
    (newSeller: Seller, newAgency: Agency, newPermissions?: Record<string, boolean>) => {
      const perms = newPermissions || permissions || {};
      setSession({ seller: newSeller, agency: newAgency, permissions: perms });
      persistSession({ seller: newSeller, agency: newAgency, permissions: perms });
    },
    [permissions]
  );

  const logout = useCallback(() => {
    setSession({ seller: null, agency: null, permissions: {} });
    try {
      sessionStorage.removeItem(SELLER_STORAGE_KEY);
      localStorage.removeItem(SELLER_STORAGE_KEY);
    } catch {}
    void logoutSellerSession();
  }, []);

  const switchSeller = useCallback((sellerId: string) => {
    const stored =
      sessionStorage.getItem(SELLER_STORAGE_KEY) || localStorage.getItem(SELLER_STORAGE_KEY);
    if (!stored) return;
    try {
      const parsed = JSON.parse(stored);
      const sellerList = parsed.sellerList as Seller[] | undefined;
      const found = sellerList?.find((s) => s.id === sellerId);
      if (found) {
        let perms = parsed.permissions ?? {};
        const storedSellerPerms = localStorage.getItem(`salges_pda_permissions_${sellerId}`);
        if (storedSellerPerms) {
          try {
            perms = JSON.parse(storedSellerPerms);
          } catch {}
        }
        const newSession = { seller: found, agency: parsed.agency, permissions: perms, sellerList };
        setSession({ seller: found, agency: parsed.agency, permissions: perms });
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
      hasPermission,
      isAuthenticated: !!seller,
      login,
      logout,
      switchSeller,
    }),
    [seller, agency, permissions, hasPermission, login, logout, switchSeller]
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

