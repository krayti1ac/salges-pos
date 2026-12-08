"use client";

import { useEffect, useState, useMemo } from "react";
import Link from "next/link";
import {
  RefreshCw,
  Printer,
  Search,
  Calendar,
  Filter,
  Download,
} from "lucide-react";
import { toast } from "sonner";
import PdaHeader, { POS_HEADER_ICON_BTN_CLASS } from "@/components/layout/PdaHeader";
import ViewModeToggle, { useViewMode } from "@/components/common/ViewModeToggle";
import { useSeller } from "@/lib/context/SellerContext";
import { useLanguage } from "@/lib/context/LanguageContext";
import { getExpenses } from "@/lib/actions/operations";
import { formatAmount } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { safeLocalStorageSetItem } from '@/lib/safe-storage'
import { getTodayLocalDate } from "@/lib/date-range";

interface Expense {
  id: string;
  category: string;
  amount: number;
  date: string;
  description: string | null;
  created_at: string;
  litres?: number;
  stationBon?: string;
}

const EXPENSE_CATEGORIES = [
  { ar: "⛽ وقود (Gasoil)", fr: "⛽ Gasoil", value: "Gasoil" },
  { ar: "🛣️ طريق سيار / Péage", fr: "🛣️ Péage / Parking", value: "Peage" },
  { ar: "🔧 صيانة وعجلات", fr: "🔧 Entretien / Pneus", value: "Entretien" },
  { ar: "🍽️ وجبة غداء", fr: "🍽️ Repas", value: "Repas" },
  { ar: "🚿 غسيل الشاحنة", fr: "🚿 Lavage Camion", value: "Lavage" },
  { ar: "📋 مصاريف أخرى", fr: "📋 Autre", value: "Autre" },
];

const LOCAL_EXPENSES_KEY = "salges_daily_expenses_v1";

export default function ExpensesHistoryPage() {
  const { t, language } = useLanguage();
  const { seller, agency, isAuthenticated } = useSeller();
  const isAr = language === "ar";

  const today = getTodayLocalDate();

  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [dynamicCategories, setDynamicCategories] = useState(EXPENSE_CATEGORIES);
  const [loading, setLoading] = useState(true);
  const [viewMode, toggleViewMode] = useViewMode("expenses_history", "cards");
  const [searchQuery, setSearchQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<string>("ALL");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  useEffect(() => {
    loadExpenses();
    const POS_CHARGES_CACHE_KEY = "salges_pos_charges_cache";
    try {
      const cachedCharges = localStorage.getItem(POS_CHARGES_CACHE_KEY);
      if (cachedCharges) {
        const parsed = JSON.parse(cachedCharges);
        if (Array.isArray(parsed)) {
          const opts = [...EXPENSE_CATEGORIES];
          const existing = new Set(opts.map((o) => o.value.toLowerCase()));
          for (const ch of parsed) {
            if (!ch || ch.active === false) continue;
            const label = String(ch.nom || ch.name || '').trim();
            if (!label) continue;
            const lower = label.toLowerCase();
            if (lower.includes('gasoil') || lower.includes('carburant') || existing.has(lower)) continue;
            existing.add(lower);
            opts.push({ value: label, fr: `💼 ${label}`, ar: `💼 ${label}` });
          }
          if (opts.length > 0) setDynamicCategories(opts);
        }
      }
    } catch {
      // ignore
    }
  }, []);

  async function loadExpenses() {
    setLoading(true);
    try {
      let localList: Expense[] = [];
      try {
        const raw = localStorage.getItem(LOCAL_EXPENSES_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) localList = parsed;
        }
      } catch {
        // ignore
      }

      const remoteData = await getExpenses().catch(() => []);
      const mergedMap = new Map<string, Expense>();
      [...localList, ...remoteData].forEach((item) => {
        mergedMap.set(item.id, item);
      });
      setExpenses(Array.from(mergedMap.values()));
    } catch {
      toast.error(isAr ? "فشل تحميل المصروفات" : "Échec du chargement des dépenses");
    } finally {
      setLoading(false);
    }
  }

  const getCategoryLabel = (cat: string) => {
    const found = dynamicCategories.find((c) => c.value === cat);
    return found ? (isAr ? found.ar : found.fr) : cat;
  };

  const filteredExpenses = useMemo(() => {
    return expenses
      .filter((e) => {
        if (searchQuery) {
          const desc = e.description?.toLowerCase() || "";
          const cat = getCategoryLabel(e.category).toLowerCase();
          const q = searchQuery.toLowerCase();
          if (!desc.includes(q) && !cat.includes(q) && !e.date.includes(q)) {
            return false;
          }
        }
        if (categoryFilter !== "ALL" && e.category !== categoryFilter) {
          return false;
        }
        if (dateFrom && e.date < dateFrom) return false;
        if (dateTo && e.date > dateTo) return false;
        return true;
      })
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  }, [expenses, searchQuery, categoryFilter, dateFrom, dateTo]);

  const totalAmount = useMemo(() =>
    filteredExpenses.reduce((sum, e) => sum + e.amount, 0),
    [filteredExpenses]
  );

  const categories = useMemo(() => {
    const map = new Map<string, { total: number; count: number }>();
    filteredExpenses.forEach((e) => {
      const existing = map.get(e.category) || { total: 0, count: 0 };
      map.set(e.category, { total: existing.total + e.amount, count: existing.count + 1 });
    });
    return Array.from(map.entries())
      .map(([cat, data]) => ({ category: cat, ...data }))
      .sort((a, b) => b.total - a.total);
  }, [filteredExpenses]);

  if (!isAuthenticated) {
    return <div className="flex h-screen items-center justify-center" />;
  }

  const handleExportCsv = () => {
    if (filteredExpenses.length === 0) {
      toast.warning(isAr ? "لا توجد بيانات للتصدير" : "Aucune donnée à exporter");
      return;
    }
    const headers = isAr
      ? ["التاريخ", "الفئة", "الوصف", "المبلغ (DH)", "اللترات", "رقم البون"]
      : ["Date", "Catégorie", "Description", "Montant (DH)", "Litres", "N° Bon"];
    const rows = filteredExpenses.map((e) => [
      e.date,
      getCategoryLabel(e.category),
      e.description || "-",
      formatAmount(e.amount),
      e.litres ? e.litres.toString() : "-",
      e.stationBon || "-",
    ]);
    const csv = [headers.join(","), ...rows.map((r) => r.map((v) => `"${v}"`).join(","))].join("\n");
    const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `expenses_history_${today}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success(isAr ? "تم تصدير السجل بنجاح" : "Historique exporté avec succès");
  };

  return (
    <div dir={isAr ? "rtl" : "ltr"} className="flex min-h-screen flex-col bg-zinc-100">
      <PdaHeader
        subtitle={`${filteredExpenses.length} ${isAr ? "عملية" : "opérations"} • ${formatAmount(totalAmount)} DH`}
        actions={
          <>
            <ViewModeToggle viewMode={viewMode} onToggle={() => toggleViewMode()} isAr={isAr} />
            <button
              type="button"
              onClick={loadExpenses}
              className={POS_HEADER_ICON_BTN_CLASS}
              title={isAr ? "تحديث" : "Actualiser"}
            >
              <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              className={POS_HEADER_ICON_BTN_CLASS}
              title={isAr ? "تصدير CSV" : "Exporter CSV"}
            >
              <Download className="h-4 w-4" />
            </button>
          </>
        }
      />
      <main className="flex-1 p-3.5 pb-16">
        <div className="mx-auto max-w-lg space-y-3">
          {/* Summary KPI Card */}
          <div className="rounded-2xl border border-zinc-200 bg-white p-3 shadow-xs flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-xl bg-rose-100 text-rose-700">
                <Calendar className="w-4 h-4" />
              </div>
              <span className="text-xs font-bold text-zinc-700">
                {filteredExpenses.length} {isAr ? "عملية" : "opérations"}
              </span>
            </div>
            <div className="text-right">
              <span className="text-[10px] text-zinc-400 font-bold block">
                {isAr ? "إجمالي المبلغ" : "Montant Total"}
              </span>
              <span className="text-base font-extrabold font-mono text-red-600">
                {formatAmount(totalAmount)} DH
              </span>
            </div>
          </div>

          {/* Filters */}
          <div className="rounded-2xl border border-zinc-200 bg-white p-3 shadow-2xs space-y-2.5">
            <div className="flex items-center gap-2 rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2">
              <Search className="w-4 h-4 text-zinc-400 shrink-0" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={
                  isAr
                    ? "بحث بالوصف، الفئة، أو التاريخ..."
                    : "Rechercher description, catégorie, date..."
                }
                className="w-full text-xs bg-transparent outline-none text-zinc-800"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label className="block text-[11px] font-bold text-zinc-600">{isAr ? "من تاريخ" : "Du"}</label>
                <Input
                  type="date"
                  value={dateFrom}
                  onChange={(e) => setDateFrom(e.target.value)}
                  className="w-full text-xs"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-[11px] font-bold text-zinc-600">{isAr ? "إلى تاريخ" : "Au"}</label>
                <Input
                  type="date"
                  value={dateTo}
                  onChange={(e) => setDateTo(e.target.value)}
                  className="w-full text-xs"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="block text-[11px] font-bold text-zinc-600">
                <Filter className="w-3 h-3 inline mr-1" />
                {isAr ? "فلترة حسب الفئة" : "Filtrer par catégorie"}
              </label>
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-xs"
              >
                <option value="ALL">{isAr ? "جميع الفئات" : "Toutes les catégories"}</option>
                {dynamicCategories.map((cat) => (
                  <option key={cat.value} value={cat.value}>
                    {isAr ? cat.ar : cat.fr}
                  </option>
                ))}
              </select>
            </div>

            {(dateFrom || dateTo || categoryFilter !== "ALL") && (
              <button
                type="button"
                onClick={() => {
                  setDateFrom("");
                  setDateTo("");
                  setCategoryFilter("ALL");
                }}
                className="w-full text-[11px] text-zinc-500 hover:text-zinc-700 font-medium"
              >
                {isAr ? "مسح الفلاتر" : "Effacer les filtres"}
              </button>
            )}
          </div>

          {/* Category Breakdown */}
          {categories.length > 0 && (
            <div className="rounded-2xl border border-zinc-200 bg-white p-3 shadow-2xs">
              <h3 className="text-xs font-bold text-zinc-700 mb-2 flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-rose-600" />
                {isAr ? "التفصيل حسب الفئة" : "Détail par catégorie"}
              </h3>
              <div className="grid grid-cols-2 gap-2">
                {categories.map((cat) => (
                  <div
                    key={cat.category}
                    className="rounded-xl bg-zinc-50 border border-zinc-200 p-2.5"
                  >
                    <p className="text-[11px] font-bold text-zinc-800 truncate">
                      {getCategoryLabel(cat.category)}
                    </p>
                    <div className="flex items-center justify-between mt-1">
                      <span className="text-[10px] text-zinc-500">
                        {cat.count} {isAr ? "عملية" : "op."}
                      </span>
                      <span className="font-mono font-extrabold text-red-600 text-sm">
                        {formatAmount(cat.total)} DH
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Expenses List */}
          {loading ? (
            <div className="py-12 text-center text-sm text-zinc-500">
              {isAr ? "جاري تحميل المصروفات..." : "Chargement..."}
            </div>
          ) : filteredExpenses.length === 0 ? (
            <div className="py-12 text-center text-sm text-zinc-500 bg-white rounded-2xl border border-zinc-200">
              {searchQuery || dateFrom || dateTo || categoryFilter !== "ALL"
                ? (isAr ? "لا توجد مصروفات مطابقة" : "Aucune dépense trouvée")
                : (isAr ? "لا توجد مصروفات مسجلة" : "Aucune dépense enregistrée")}
            </div>
          ) : viewMode === "table" ? (
            <div className="bg-white rounded-2xl border border-zinc-200 shadow-2xs overflow-x-auto">
              <table className="w-full min-w-0 border-collapse text-xs">
                <thead>
                  <tr className="bg-zinc-50 border-b border-zinc-200">
                    <th className="px-2.5 py-2 text-start text-[10px] font-bold text-zinc-500 uppercase">
                      {isAr ? "الفئة" : "Catégorie"}
                    </th>
                    <th className="px-2 py-2 text-center text-[10px] font-bold text-zinc-500 uppercase">
                      {isAr ? "التاريخ" : "Date"}
                    </th>
                    <th className="px-2 py-2 text-start text-[10px] font-bold text-zinc-500 uppercase">
                      {isAr ? "الوصف" : "Détails"}
                    </th>
                    <th className="px-2.5 py-2 text-end text-[10px] font-bold text-zinc-500 uppercase">
                      {isAr ? "المبلغ" : "Montant"}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {filteredExpenses.map((expense) => (
                    <tr key={expense.id} className="hover:bg-zinc-50/70">
                      <td className="px-2.5 py-2 font-bold text-zinc-800 whitespace-nowrap">
                        {getCategoryLabel(expense.category)}
                      </td>
                      <td className="px-2 py-2 text-center font-mono text-[11px] text-zinc-500 whitespace-nowrap">
                        {expense.date}
                      </td>
                      <td className="px-2 py-2 text-[11px] text-zinc-600 truncate max-w-[130px]">
                        {expense.description || "-"}
                      </td>
                      <td className="px-2.5 py-2 text-end font-mono font-extrabold text-red-600 whitespace-nowrap">
                        -{formatAmount(expense.amount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredExpenses.map((expense) => (
                <div
                  key={expense.id}
                  className="w-full rounded-2xl border border-zinc-200 bg-white p-3.5 shadow-2xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="rounded-full bg-zinc-100 px-2.5 py-0.5 text-[11px] font-bold text-zinc-800">
                          {getCategoryLabel(expense.category)}
                        </span>
                        <span className="text-[11px] text-zinc-400 font-mono">{expense.date}</span>
                      </div>
                      {expense.description && (
                        <p className="mt-1 text-xs text-zinc-600 truncate">{expense.description}</p>
                      )}
                      {(expense.litres || expense.stationBon) && (
                        <p className="mt-1 text-[10px] text-zinc-500 flex items-center gap-2">
                          {expense.litres && (
                            <span className="flex items-center gap-1">
                              <span>⛽</span>
                              {expense.litres} L
                            </span>
                          )}
                          {expense.stationBon && (
                            <span className="flex items-center gap-1">
                              <span>🏪</span>
                              {expense.stationBon}
                            </span>
                          )}
                        </p>
                      )}
                    </div>
                    <span className="font-mono text-sm font-extrabold text-red-600 shrink-0">
                      -{formatAmount(expense.amount)}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}