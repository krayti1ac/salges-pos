"use client";

import { useState, useEffect, useCallback } from "react";
import { LayoutGrid, Table2 } from "lucide-react";
import { POS_HEADER_ICON_BTN_CLASS } from "@/components/layout/PdaHeader";
import { safeLocalStorageSetItem } from "@/lib/safe-storage";

export type ViewMode = "table" | "cards";

/**
 * Shared persistent Table <-> Cards/List toggle state per POS screen.
 */
export function useViewMode(
  storageKey: string,
  defaultMode: ViewMode = "table"
): [ViewMode, (next?: ViewMode) => void] {
  const [viewMode, setViewModeState] = useState<ViewMode>(defaultMode);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(`salges_view_${storageKey}`);
      if (saved === "table" || saved === "cards") {
        setViewModeState(saved);
      }
    } catch {
      // ignore storage failures
    }
  }, [storageKey]);

  const toggleViewMode = useCallback(
    (explicit?: ViewMode) => {
      setViewModeState((prev) => {
        const next: ViewMode =
          explicit === "table" || explicit === "cards"
            ? explicit
            : prev === "table"
            ? "cards"
            : "table";
        try {
          safeLocalStorageSetItem(`salges_view_${storageKey}`, next);
        } catch {
          // ignore storage failures
        }
        return next;
      });
    },
    [storageKey]
  );

  return [viewMode, toggleViewMode];
}

interface ViewModeToggleProps {
  viewMode: ViewMode;
  onToggle: () => void;
  isAr: boolean;
  variant?: "header" | "inline";
  className?: string;
}

/**
 * Accessible icon toggle button switching between Table view and List/Cards view.
 */
export default function ViewModeToggle({
  viewMode,
  onToggle,
  isAr,
  variant = "header",
  className = "",
}: ViewModeToggleProps) {
  const title =
    viewMode === "table"
      ? isAr
        ? "تبديل إلى عرض البطاقات / القائمة"
        : "Passer en vue Cartes / Liste"
      : isAr
      ? "تبديل إلى عرض الجدول"
      : "Passer en vue Tableau";

  const icon =
    viewMode === "table" ? (
      <LayoutGrid className="h-4 w-4 shrink-0" />
    ) : (
      <Table2 className="h-4 w-4 shrink-0" />
    );

  if (variant === "inline") {
    return (
      <button
        type="button"
        onClick={onToggle}
        title={title}
        aria-label={title}
        className={`inline-flex items-center gap-1.5 rounded-xl border border-zinc-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-bold text-slate-700 dark:text-slate-200 shadow-2xs hover:bg-zinc-50 dark:hover:bg-slate-800 active:scale-95 transition cursor-pointer ${className}`}
      >
        {icon}
        <span>
          {viewMode === "table"
            ? isAr
              ? "بطاقات"
              : "Cartes"
            : isAr
            ? "جدول"
            : "Tableau"}
        </span>
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={onToggle}
      title={title}
      aria-label={title}
      className={`${POS_HEADER_ICON_BTN_CLASS} ${className}`}
    >
      {icon}
    </button>
  );
}
