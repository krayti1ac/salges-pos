"use client";

import { createContext, useCallback, useContext, useMemo, useState } from "react";
import { safeLocalStorageGetItem, safeLocalStorageSetItem } from "@/lib/safe-storage";

const KIOSK_STORAGE_KEY = "salges_kiosk_mode_enabled";

interface KioskContextValue {
  isKioskEnabled: boolean;
  toggleKiosk: () => void;
}

const KioskContext = createContext<KioskContextValue | undefined>(undefined);

export function KioskProvider({ children }: { children: React.ReactNode }) {
  const [isKioskEnabled, setIsKioskEnabled] = useState(() => {
    return safeLocalStorageGetItem(KIOSK_STORAGE_KEY) === "true";
  });

  const toggleKiosk = useCallback(() => {
    const next = !isKioskEnabled;
    setIsKioskEnabled(next);
    safeLocalStorageSetItem(KIOSK_STORAGE_KEY, String(next));
  }, [isKioskEnabled]);

  const value = useMemo(() => ({ isKioskEnabled, toggleKiosk }), [isKioskEnabled, toggleKiosk]);

  return <KioskContext.Provider value={value}>{children}</KioskContext.Provider>;
}

export function useKiosk() {
  const context = useContext(KioskContext);
  if (!context) throw new Error("useKiosk must be used within a KioskProvider");
  return context;
}
