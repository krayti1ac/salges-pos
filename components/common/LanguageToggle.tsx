"use client";

import { useLanguage } from "@/lib/context/LanguageContext";
import { useTheme } from "@/lib/context/ThemeContext";
import { Moon, Sun } from "lucide-react";

export interface LanguageToggleProps {
  className?: string;
  variant?: "header" | "compact" | "pill" | string;
}

export function LanguageToggle({ className = "", variant }: LanguageToggleProps) {
  const { language, setLanguage } = useLanguage();
  const { theme, toggleTheme, isDark } = useTheme();

  const isHeader = variant === "header";

  return (
    <div
      data-no-translate="true"
      className={`flex items-center gap-1 rounded-md p-0.5 ${
        isHeader ? "bg-white/10 text-white" : "bg-slate-100 text-slate-700"
      } ${className}`}
    >
      <button
        type="button"
        onClick={() => setLanguage("ar")}
        aria-pressed={language === "ar"}
        className={`rounded px-2 py-0.5 text-xs font-bold transition ${
          language === "ar"
            ? isHeader
              ? "bg-white text-blue-900 shadow-sm"
              : "bg-blue-600 text-white shadow-sm"
            : isHeader
            ? isDark
              ? "text-zinc-300 hover:text-white"
              : "text-white/70 hover:text-white"
            : isDark
            ? "text-zinc-400 hover:text-zinc-200"
            : "text-slate-500 hover:text-slate-800"
        }`}
      >
        AR
      </button>
      <button
        type="button"
        onClick={() => setLanguage("fr")}
        aria-pressed={language === "fr"}
        className={`rounded px-2 py-0.5 text-xs font-bold transition ${
          language === "fr"
            ? isHeader
              ? "bg-white text-blue-900 shadow-sm"
              : "bg-blue-600 text-white shadow-sm"
            : isHeader
            ? isDark
              ? "text-zinc-300 hover:text-white"
              : "text-white/70 hover:text-white"
            : isDark
            ? "text-zinc-400 hover:text-zinc-200"
            : "text-slate-500 hover:text-slate-800"
        }`}
      >
        FR
      </button>
      <button
        type="button"
        onClick={toggleTheme}
        aria-pressed={isDark}
        aria-label={isDark ? "الوضع الفاتح" : "الوضع الداكن"}
        className={`rounded px-2 py-0.5 text-xs font-bold transition ${
          isHeader
            ? isDark
              ? "bg-white text-blue-900 shadow-sm"
              : "isDark ? text-zinc-300 : text-white/70 hover:text-white"
            : isDark
            ? "bg-blue-600 text-white shadow-sm"
            : "text-slate-500 hover:text-slate-800"
        }`}
      >
        {isDark ? <Sun className="h-3 w-3" /> : <Moon className="h-3 w-3" />}
      </button>
    </div>
  );
}

export default LanguageToggle;
