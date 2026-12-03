"use client";

import { Calendar, RotateCcw } from "lucide-react";
import { useLanguage } from "@/lib/context/LanguageContext";
import { getTodayLocalDate } from "@/lib/date-range";

interface DateRangeFilterProps {
  startDate: string;
  endDate: string;
  onStartDateChange: (value: string) => void;
  onEndDateChange: (value: string) => void;
  onResetToday?: () => void;
  className?: string;
}

export default function DateRangeFilter({
  startDate,
  endDate,
  onStartDateChange,
  onEndDateChange,
  onResetToday,
  className = "",
}: DateRangeFilterProps) {
  const { language, t } = useLanguage();
  const isAr = language === "ar";
  const today = getTodayLocalDate();
  const isTodaySelected = startDate === today && endDate === today;

  const handleFromChange = (nextFrom: string) => {
    onStartDateChange(nextFrom);
    if (nextFrom && endDate && nextFrom > endDate) {
      onEndDateChange(nextFrom);
    }
  };

  const handleToChange = (nextTo: string) => {
    onEndDateChange(nextTo);
    if (nextTo && startDate && nextTo < startDate) {
      onStartDateChange(nextTo);
    }
  };

  const handleReset = () => {
    if (onResetToday) {
      onResetToday();
      return;
    }
    const currentToday = getTodayLocalDate();
    onStartDateChange(currentToday);
    onEndDateChange(currentToday);
  };

  return (
    <div
      dir={isAr ? "rtl" : "ltr"}
      className={`rounded-2xl border border-zinc-200 bg-white p-3 shadow-2xs space-y-2 ${className}`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-bold text-zinc-700">
          <Calendar className="h-3.5 w-3.5 text-sky-600 shrink-0" />
          <span>{isAr ? "فترة المراجعة" : "Période de révision"}</span>
        </div>
        <button
          type="button"
          onClick={handleReset}
          className={`flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-bold transition cursor-pointer ${
            isTodaySelected
              ? "bg-sky-600 text-white"
              : "bg-zinc-100 text-zinc-700 hover:bg-zinc-200"
          }`}
        >
          <RotateCcw className="h-3 w-3" />
          <span>{t("today")}</span>
        </button>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <label className="space-y-1">
          <span className="block text-[11px] font-semibold text-zinc-500">
            {t("fromDate")}
          </span>
          <input
            type="date"
            value={startDate}
            onChange={(e) => handleFromChange(e.target.value)}
            className="w-full rounded-xl border border-zinc-200 bg-zinc-50 px-2.5 py-1.5 text-xs font-mono font-semibold text-zinc-800 outline-none focus:border-sky-500 focus:bg-white"
          />
        </label>

        <label className="space-y-1">
          <span className="block text-[11px] font-semibold text-zinc-500">
            {t("toDate")}
          </span>
          <input
            type="date"
            value={endDate}
            onChange={(e) => handleToChange(e.target.value)}
            className="w-full rounded-xl border border-zinc-200 bg-zinc-50 px-2.5 py-1.5 text-xs font-mono font-semibold text-zinc-800 outline-none focus:border-sky-500 focus:bg-white"
          />
        </label>
      </div>
    </div>
  );
}
