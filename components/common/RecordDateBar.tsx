"use client";

import { Calendar, ChevronLeft, ChevronRight } from "lucide-react";
import { useLanguage } from "@/lib/context/LanguageContext";
import { getTodayLocalDate } from "@/lib/date-range";
import { shiftLocalDate } from "@/lib/route-history-map";

const STEP_BTN_CLASS =
  "h-8 w-8 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 flex items-center justify-center text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 cursor-pointer shrink-0";
const DATE_BOX_CLASS =
  "flex-1 flex items-center gap-2 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 px-2.5 h-8 min-w-0";
const DATE_INPUT_CLASS =
  "w-full bg-transparent text-xs font-extrabold text-zinc-800 dark:text-zinc-100 outline-none";
const TODAY_BTN_CLASS =
  "h-8 px-2.5 rounded-xl bg-[#1a73e8] text-white text-[11px] font-bold shrink-0 cursor-pointer";

interface RecordDateBarProps {
  value: string;
  onChange: (value: string) => void;
  className?: string;
}

/**
 * Single-day date place shared by every phone record screen, identical to the
 * date bar of the Journal des Trajets screen: previous-day button, calendar
 * date box, next-day button, and a "Today" shortcut when not on today.
 */
export default function RecordDateBar({ value, onChange, className = "" }: RecordDateBarProps) {
  const { language } = useLanguage();
  const isAr = language === "ar";
  const today = getTodayLocalDate();

  return (
    <div dir={isAr ? "rtl" : "ltr"} className={`flex items-center gap-1.5 ${className}`}>
      <button
        type="button"
        onClick={() => onChange(shiftLocalDate(value || today, -1))}
        className={STEP_BTN_CLASS}
        title={isAr ? "اليوم السابق" : "Jour précédent"}
      >
        {isAr ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
      </button>

      <div className={DATE_BOX_CLASS}>
        <Calendar className="h-4 w-4 text-[#1a73e8] shrink-0" />
        <input
          type="date"
          value={value}
          onChange={(e) => {
            if (e.target.value) onChange(e.target.value);
          }}
          aria-label={isAr ? "تحديد التاريخ" : "Choisir une date"}
          className={DATE_INPUT_CLASS}
        />
      </div>

      <button
        type="button"
        onClick={() => onChange(shiftLocalDate(value || today, 1))}
        className={STEP_BTN_CLASS}
        title={isAr ? "اليوم التالي" : "Jour suivant"}
      >
        {isAr ? <ChevronLeft className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
      </button>

      {value !== today && (
        <button type="button" onClick={() => onChange(today)} className={TODAY_BTN_CLASS}>
          {isAr ? "اليوم" : "Auj."}
        </button>
      )}
    </div>
  );
}

interface RecordDateRangeBarProps {
  startDate: string;
  endDate: string;
  onStartDateChange: (value: string) => void;
  onEndDateChange: (value: string) => void;
  className?: string;
}

/**
 * Range variant of RecordDateBar for record screens that filter by a period:
 * same Trajets-style boxes and day-step buttons (shifting both bounds), plus
 * a "Today" shortcut that resets the range to today only.
 */
export function RecordDateRangeBar({
  startDate,
  endDate,
  onStartDateChange,
  onEndDateChange,
  className = "",
}: RecordDateRangeBarProps) {
  const { language } = useLanguage();
  const isAr = language === "ar";
  const today = getTodayLocalDate();
  const isTodayRange = startDate === today && endDate === today;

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

  const shiftRange = (deltaDays: number) => {
    const baseStart = startDate || today;
    onStartDateChange(shiftLocalDate(baseStart, deltaDays));
    onEndDateChange(shiftLocalDate(endDate || baseStart, deltaDays));
  };

  const resetToToday = () => {
    onStartDateChange(today);
    onEndDateChange(today);
  };

  return (
    <div dir={isAr ? "rtl" : "ltr"} className={`space-y-1.5 ${className}`}>
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => shiftRange(-1)}
          className={STEP_BTN_CLASS}
          title={isAr ? "اليوم السابق" : "Jour précédent"}
        >
          {isAr ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
        </button>

        <div className={DATE_BOX_CLASS}>
          <span className="text-[10px] font-bold text-zinc-500 shrink-0">
            {isAr ? "من" : "Du"}
          </span>
          <Calendar className="h-4 w-4 text-[#1a73e8] shrink-0" />
          <input
            type="date"
            value={startDate}
            onChange={(e) => handleFromChange(e.target.value)}
            aria-label={isAr ? "من تاريخ" : "Date de début"}
            className={DATE_INPUT_CLASS}
          />
        </div>

        <button
          type="button"
          onClick={() => shiftRange(1)}
          className={STEP_BTN_CLASS}
          title={isAr ? "اليوم التالي" : "Jour suivant"}
        >
          {isAr ? <ChevronLeft className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
        </button>

        {!isTodayRange && (
          <button type="button" onClick={resetToToday} className={TODAY_BTN_CLASS}>
            {isAr ? "اليوم" : "Auj."}
          </button>
        )}
      </div>

      <div className="flex items-center gap-1.5">
        <div className={DATE_BOX_CLASS}>
          <span className="text-[10px] font-bold text-zinc-500 shrink-0">
            {isAr ? "إلى" : "Au"}
          </span>
          <Calendar className="h-4 w-4 text-[#1a73e8] shrink-0" />
          <input
            type="date"
            value={endDate}
            onChange={(e) => handleToChange(e.target.value)}
            aria-label={isAr ? "إلى تاريخ" : "Date de fin"}
            className={DATE_INPUT_CLASS}
          />
        </div>
      </div>
    </div>
  );
}
