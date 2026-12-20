"use client";

import { Fragment, useState, useEffect, useCallback, useMemo } from "react";
import { RefreshCw, Search, ChevronDown, ChevronUp } from "lucide-react";
import { toast } from "sonner";
import PdaHeader, { POS_HEADER_ICON_BTN_CLASS } from "@/components/layout/PdaHeader";
import ViewModeToggle, { useViewMode } from "@/components/common/ViewModeToggle";
import { getSalesHistory } from "@/lib/actions/sales";
import { useSeller } from "@/lib/context/SellerContext";
import { useLanguage } from "@/lib/context/LanguageContext";
import { formatAmount } from "@/lib/utils";
import { RecordDateRangeBar } from "@/components/common/RecordDateBar";
import { getTodayLocalDate, isDateInRange } from "@/lib/date-range";

interface SaleItem {
  code?: string;
  designation?: string;
  quantity: number;
  unitPrice: number;
  total: number;
}

interface Sale {
  id: string;
  created_at: string;
  items?: SaleItem[];
  client: { name: string; code: string } | null;
}

export default function SalesByProductPage() {
  const { isAuthenticated } = useSeller();
  const { language } = useLanguage();
  const isAr = language === "ar";
  const [sales, setSales] = useState<Sale[]>([]);
  const [loading, setLoading] = useState(true);
  const [startDate, setStartDate] = useState(() => getTodayLocalDate());
  const [endDate, setEndDate] = useState(() => getTodayLocalDate());
  const [searchQuery, setSearchQuery] = useState("");
  const [expanded, setExpanded] = useState<string | null>(null);
  const [viewMode, toggleViewMode] = useViewMode("sales_by_product", "cards");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await getSalesHistory(startDate || undefined, endDate || undefined).catch(() => []);
      setSales((data as unknown as Sale[]) || []);
    } catch {
      setSales([]);
    } finally {
      setLoading(false);
    }
  }, [startDate, endDate]);

  useEffect(() => {
    void load();
  }, [load]);

  const productMap = useMemo(() => {
    const map = new Map<string, { code: string; designation: string; qty: number; total: number; customers: Map<string, { name: string; qty: number; total: number }> }>();
    sales.forEach((s) => {
      (s.items || []).forEach((it) => {
        const code = it.code || "ART";
        const des = it.designation || code;
        if (!map.has(code)) map.set(code, { code, designation: des, qty: 0, total: 0, customers: new Map() });
        const p = map.get(code)!;
        p.qty += it.quantity || 0;
        p.total += it.total || 0;
        const cname = s.client?.name || "---";
        const ckey = s.client?.code || cname;
        if (!p.customers.has(ckey)) p.customers.set(ckey, { name: cname, qty: 0, total: 0 });
        const c = p.customers.get(ckey)!;
        c.qty += it.quantity || 0;
        c.total += it.total || 0;
      });
    });
    return Array.from(map.values()).sort((a, b) => b.total - a.total);
  }, [sales]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return productMap;
    return productMap.filter(
      (p) => p.code.toLowerCase().includes(q) || p.designation.toLowerCase().includes(q)
    );
  }, [productMap, searchQuery]);

  if (!isAuthenticated) return <div className="flex h-screen items-center justify-center" />;

  return (
    <div dir={isAr ? "rtl" : "ltr"} className="flex min-h-screen flex-col bg-[#f3f6fa] dark:bg-[#0b1120]">
      <PdaHeader
        title={isAr ? "مبيعات حسب المنتوج" : "Ventes par Produit"}
        subtitle={`${filtered.length} ${isAr ? "منتج" : "produits"}`}
        actions={
          <>
            <ViewModeToggle viewMode={viewMode} onToggle={() => toggleViewMode()} isAr={isAr} />
            <button type="button" onClick={load} className={POS_HEADER_ICON_BTN_CLASS} title={isAr ? "تحديث" : "Actualiser"}>
              <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            </button>
          </>
        }
      />
      <main className="flex-1 p-3.5 pb-16">
        <div className="mx-auto max-w-lg space-y-3">
          <RecordDateRangeBar startDate={startDate} endDate={endDate} onStartDateChange={setStartDate} onEndDateChange={setEndDate} />
          <div className="flex items-center gap-2 rounded-xl border border-zinc-200 bg-white px-3 py-2">
            <Search className="w-4 h-4 text-zinc-400 shrink-0" />
            <input value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} placeholder={isAr ? "بحث..." : "Rechercher..."} className="w-full text-xs bg-transparent outline-none" />
          </div>
          {loading ? (
            <div className="py-12 text-center text-sm text-zinc-500">{isAr ? "جاري التحميل..." : "Chargement..."}</div>
          ) : filtered.length === 0 ? (
            <div className="py-12 text-center text-sm text-zinc-500 bg-white rounded-2xl border border-zinc-200">{isAr ? "لا توجد بيانات" : "Aucune donnée"}</div>
          ) : viewMode === "table" ? (
            <div className="bg-white rounded-2xl border border-zinc-200 shadow-2xs overflow-x-auto">
              <table className="w-full min-w-0 border-collapse text-xs">
                <thead>
                  <tr className="bg-zinc-50 border-b border-zinc-200">
                    <th className="px-2 py-2 text-start text-[10px] font-bold text-zinc-500 uppercase">{isAr ? "المنتج" : "Produit"}</th>
                    <th className="px-1.5 py-2 text-center text-[10px] font-bold text-zinc-500 uppercase">{isAr ? "الكمية" : "Qté"}</th>
                    <th className="px-1.5 py-2 text-center text-[10px] font-bold text-zinc-500 uppercase">{isAr ? "زبناء" : "Cli."}</th>
                    <th className="px-2 py-2 text-end text-[10px] font-bold text-zinc-500 uppercase">{isAr ? "الإجمالي" : "Total"}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {filtered.map((p) => (
                    <Fragment key={p.code}>
                      <tr
                        onClick={() => setExpanded(expanded === p.code ? null : p.code)}
                        className="cursor-pointer hover:bg-zinc-50/70"
                      >
                        <td className="px-2 py-2 max-w-[160px]">
                          <p className="font-bold text-zinc-900 truncate">
                            <span className="font-mono text-[#0059b3]">{p.code}</span> {p.designation}
                          </p>
                        </td>
                        <td className="px-1.5 py-2 text-center font-mono font-bold text-zinc-800 whitespace-nowrap">{p.qty}</td>
                        <td className="px-1.5 py-2 text-center font-mono text-zinc-600 whitespace-nowrap">{p.customers.size}</td>
                        <td className="px-2 py-2 text-end font-mono font-extrabold text-emerald-700 whitespace-nowrap">
                          {formatAmount(p.total)}
                        </td>
                      </tr>
                      {expanded === p.code && (
                        <tr className="bg-zinc-50/70">
                          <td colSpan={4} className="px-3 py-2 space-y-1">
                            {Array.from(p.customers.values()).map((c, idx) => (
                              <div key={idx} className="flex items-center justify-between text-[11px]">
                                <span className="text-zinc-700 truncate">{c.name}</span>
                                <span className="font-mono font-bold text-zinc-800 shrink-0">{c.qty} U · {formatAmount(c.total)}</span>
                              </div>
                            ))}
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="space-y-2">
              {filtered.map((p) => (
                <div key={p.code} className="rounded-2xl border border-zinc-200 bg-white shadow-2xs overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setExpanded(expanded === p.code ? null : p.code)}
                    className="w-full flex items-center justify-between gap-2 p-3.5 cursor-pointer hover:bg-zinc-50"
                  >
                    <div className="min-w-0 text-left">
                      <p className="text-sm font-bold text-zinc-900 truncate">
                        <span className="font-mono text-[#0059b3]">{p.code}</span> {p.designation}
                      </p>
                      <p className="text-[10px] text-zinc-500">{p.qty} {isAr ? "وحدة" : "U"} · {p.customers.size} {isAr ? "زبون" : "clients"}</p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-sm font-extrabold font-mono text-emerald-700">{formatAmount(p.total)}</p>
                      {expanded === p.code ? <ChevronUp className="h-4 w-4 ml-auto text-zinc-400" /> : <ChevronDown className="h-4 w-4 ml-auto text-zinc-400" />}
                    </div>
                  </button>
                  {expanded === p.code && (
                    <div className="border-t border-zinc-100 p-3 space-y-1.5 bg-zinc-50/50">
                      {Array.from(p.customers.values()).map((c, idx) => (
                        <div key={idx} className="flex items-center justify-between text-xs">
                          <span className="text-zinc-700 truncate">{c.name}</span>
                          <span className="font-mono font-bold text-zinc-800 shrink-0">{c.qty} U · {formatAmount(c.total)}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}