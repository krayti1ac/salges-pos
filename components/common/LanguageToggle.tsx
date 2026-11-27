"use client";

import { useLanguage } from "@/lib/context/LanguageContext";

export interface LanguageToggleProps {
  className?: string;
  variant?: "header" | "compact" | "pill" | string;
}

export function LanguageToggle({ className = "", variant }: LanguageToggleProps) {
  const { language, setLanguage } = useLanguage();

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
            ? "text-white/70 hover:text-white"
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
            ? "text-white/70 hover:text-white"
            : "text-slate-500 hover:text-slate-800"
        }`}
      >
        FR
      </button>
    </div>
  );
}

export default LanguageToggle;
