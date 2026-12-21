"use client";

import React from "react";
import {
  Search,
  MapPin,
  X,
  Navigation,
  Compass,
  Loader2,
  Lock,
  ScanBarcode,
} from "lucide-react";
import type { PosClientsController } from "@/hooks/usePosClientsController";
import type { PosClientsCounters, VisitFilterType } from "@/lib/clients/pos-clients-utils";

export function ClientsVisitTabsBar({
  activeFilter,
  setActiveFilter,
  counters,
  isAr,
}: {
  activeFilter: VisitFilterType;
  setActiveFilter: (filter: VisitFilterType) => void;
  counters: PosClientsCounters;
  isAr: boolean;
}) {
  return (
    <div className="max-w-lg mx-auto w-full grid grid-cols-5 text-[11px] font-medium">
      <button
        type="button"
        onClick={() => setActiveFilter("OVERDUE_WEEK")}
        title={isAr ? "تمت زيارته منذ أكثر من 3 أيام" : "Visité il y a plus de 3 jours"}
        className={`py-2 px-1 text-center transition flex flex-col items-center gap-0.5 cursor-pointer ${
          activeFilter === "OVERDUE_WEEK"
            ? "bg-white dark:bg-slate-900 text-rose-700 dark:text-rose-400 font-extrabold shadow-xs"
            : "text-white/85 hover:bg-white/10"
        }`}
      >
        <span className="flex items-center gap-1">
          <span>{isAr ? "متأخر" : "Retard"}</span>
          {counters.overdueWeek > 0 && <span className="w-1.5 h-1.5 rounded-full bg-rose-400" />}
        </span>
        <span className="text-[10px] font-mono font-bold">({counters.overdueWeek})</span>
      </button>

      <button
        type="button"
        onClick={() => setActiveFilter("TODAY")}
        title={
          isAr
            ? "زبناء مبرمج زيارتهم اليوم ولم تتم الزيارة بعد"
            : "Programmés aujourd'hui non encore visités"
        }
        className={`py-2 px-1 text-center transition flex flex-col items-center gap-0.5 relative cursor-pointer ${
          activeFilter === "TODAY"
            ? "bg-white dark:bg-slate-900 text-amber-700 dark:text-amber-400 font-extrabold shadow-xs"
            : "text-white/85 hover:bg-white/10"
        }`}
      >
        <span className="flex items-center gap-1">
          <span>{isAr ? "اليوم" : "Aujourd'hui"}</span>
          {counters.today > 0 && <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />}
        </span>
        <span className="text-[10px] font-mono font-bold">({counters.today})</span>
      </button>

      <button
        type="button"
        onClick={() => setActiveFilter("WEEK_UNSCHEDULED")}
        title={
          isAr
            ? "غير مبرمج اليوم وتمت زيارته خلال هذا الأسبوع"
            : "Non programmé aujourd'hui et visité cette semaine"
        }
        className={`py-2 px-1 text-center transition flex flex-col items-center gap-0.5 cursor-pointer ${
          activeFilter === "WEEK_UNSCHEDULED"
            ? "bg-white dark:bg-slate-900 text-[#0052ab] dark:text-sky-400 font-extrabold shadow-xs"
            : "text-white/85 hover:bg-white/10"
        }`}
      >
        <span className="truncate max-w-full">{isAr ? "خلال الأسبوع" : "Cette sem."}</span>
        <span className="text-[10px] font-mono font-bold">({counters.weekUnscheduled})</span>
      </button>

      <button
        type="button"
        onClick={() => setActiveFilter("VISITED")}
        className={`py-2 px-1 text-center transition flex flex-col items-center gap-0.5 cursor-pointer ${
          activeFilter === "VISITED"
            ? "bg-white dark:bg-slate-900 text-emerald-700 dark:text-emerald-400 font-extrabold shadow-xs"
            : "text-white/85 hover:bg-white/10"
        }`}
      >
        <span className="truncate max-w-full">{isAr ? "تمت زيارتهم" : "Visités"}</span>
        <span className="text-[10px] font-mono font-bold">({counters.visited})</span>
      </button>

      <button
        type="button"
        onClick={() => setActiveFilter("CLOSED")}
        title={
          isAr
            ? "محل مغلق أو عدم بيع رغم حضور البائع (العين الحمراء)"
            : "Magasin fermé ou non-vente signalée"
        }
        className={`py-2 px-1 text-center transition flex flex-col items-center gap-0.5 cursor-pointer ${
          activeFilter === "CLOSED"
            ? "bg-white dark:bg-slate-900 text-rose-700 dark:text-rose-400 font-extrabold shadow-xs"
            : "text-white/85 hover:bg-white/10"
        }`}
      >
        <span>{isAr ? "مغلق" : "Fermés"}</span>
        <span className="text-[10px] font-mono font-bold">({counters.closed})</span>
      </button>
    </div>
  );
}

export function ClientsSearchAndKpiBar({ c }: { c: PosClientsController }) {
  const { isAr, counters, filteredList } = c;
  const gpsCount = filteredList.filter((i) => i.client.latitude && i.client.longitude).length;

  return (
    <>
      {/* Ergonomic Search + QR + GPS Nearest Bar */}
      <div className="flex items-center gap-2">
        <div className="flex-1 h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 shadow-2xs flex items-center gap-2 focus-within:border-sky-500">
          <Search className="h-4 w-4 text-slate-400 shrink-0" />
          <input
            type="text"
            value={c.searchQuery}
            onChange={(e) => c.setSearchQuery(e.target.value)}
            placeholder={
              isAr ? "بحث بالاسم، الكود، الهاتف أو السكتور..." : "Rechercher client, code, secteur..."
            }
            className="w-full bg-transparent text-xs font-medium text-slate-900 dark:text-slate-100 placeholder:text-slate-400 outline-none"
          />
          {c.searchQuery && (
            <button
              type="button"
              onClick={() => c.setSearchQuery("")}
              className="text-slate-400 hover:text-slate-600 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={() => c.setShowQrScanner(true)}
          className="h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[#0052ab] dark:text-sky-400 hover:bg-sky-50 dark:hover:bg-slate-800 shadow-2xs flex items-center justify-center gap-1 text-xs font-bold cursor-pointer active:scale-95 transition shrink-0"
          title={isAr ? "مسح باركود / QR الزبون" : "Scanner QR Client"}
        >
          <ScanBarcode className="h-4 w-4" />
          <span>QR</span>
        </button>

        <button
          type="button"
          onClick={c.handleSortByGps}
          disabled={c.locatingGps}
          className={`h-10 px-3 rounded-xl border shadow-2xs flex items-center justify-center gap-1 text-xs font-bold cursor-pointer active:scale-95 transition shrink-0 ${
            c.sortByDistance
              ? "bg-sky-600 border-sky-600 text-white"
              : "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
          }`}
          title={isAr ? "ترتيب حسب الأقرب GPS" : "Trier par proximité GPS"}
        >
          {c.locatingGps ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <MapPin className="h-3.5 w-3.5" />
          )}
          <span>{isAr ? "الأقرب" : "GPS"}</span>
        </button>
      </div>

      {/* Closed Shops Info Banner */}
      {!c.loading && c.activeFilter === "CLOSED" && (
        <div className="rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 px-3 py-2 text-xs text-rose-900 dark:text-rose-200 flex items-center justify-between gap-2 shadow-2xs">
          <div className="flex items-center gap-2 font-bold">
            <Lock className="w-4 h-4 text-rose-600 shrink-0" />
            <span>
              {isAr
                ? "محلات مغلقة أو تم تسجيل عدم البيع عبر العين الحمراء في شاشة البيع المباشر"
                : "Magasins fermés ou non-ventes signalées via l'icône œil rouge"}
            </span>
          </div>
          <span className="font-mono font-bold bg-white dark:bg-slate-900 px-2 py-0.5 rounded border border-rose-200 dark:border-rose-800">
            {filteredList.length}
          </span>
        </div>
      )}

      {/* Tournée Progress, Coverage & Hit Rate KPI Banner */}
      {!c.loading && c.activeFilter !== "CLOSED" && filteredList.length > 0 && (
        <div className="rounded-2xl border border-sky-200/80 dark:border-sky-900/60 bg-white dark:bg-slate-900 p-3 shadow-2xs space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <Compass className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
                <span className="text-xs font-extrabold text-slate-900 dark:text-slate-100">
                  {isAr
                    ? `مسار الجولة اليومية (${counters.visited}/${counters.totalScheduledToday} منجز)`
                    : `Tournée du jour (${counters.visited}/${counters.totalScheduledToday} visités)`}
                </span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                {isAr
                  ? `${gpsCount} زبون بـ GPS • بيع: ${counters.salesVisits} | بدون بيع: ${counters.noSaleVisits}`
                  : `${gpsCount} GPS • Ventes: ${counters.salesVisits} | Non-Vente: ${counters.noSaleVisits}`}
              </p>
            </div>
            <button
              type="button"
              onClick={c.openMultiStopTourneeRoute}
              className="shrink-0 px-3 py-1.5 rounded-xl bg-[#0284c7] hover:bg-[#0369a1] text-white font-bold text-[11px] shadow-2xs flex items-center gap-1 cursor-pointer transition"
            >
              <Navigation className="w-3.5 h-3.5" />
              <span>{isAr ? "خريطة المسار" : "Itinéraire"}</span>
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
            <div className="rounded-xl bg-sky-50/70 dark:bg-sky-950/30 border border-sky-200/70 dark:border-sky-800/60 px-2.5 py-2 flex items-center justify-between">
              <div>
                <p className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                  {isAr ? "نسبة التغطية" : "Taux de Couverture"}
                </p>
                <p className="text-xs font-extrabold text-sky-800 dark:text-sky-300 font-mono">
                  {counters.coveragePct}%{" "}
                  <span className="text-[10px] font-normal text-slate-500 dark:text-slate-400">
                    ({counters.visited}/{counters.totalScheduledToday})
                  </span>
                </p>
              </div>
              <div className="w-8 h-8 rounded-full bg-sky-100 dark:bg-sky-900/60 text-sky-700 dark:text-sky-300 flex items-center justify-center text-[10px] font-extrabold">
                {counters.coveragePct}%
              </div>
            </div>

            <div className="rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/70 dark:border-emerald-800/60 px-2.5 py-2 flex items-center justify-between">
              <div>
                <p className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                  {isAr ? "نسبة النجاح" : "Hit Rate (Succès)"}
                </p>
                <p className="text-xs font-extrabold text-emerald-700 dark:text-emerald-300 font-mono">
                  {counters.hitRatePct}%{" "}
                  <span className="text-[10px] font-normal text-slate-500 dark:text-slate-400">
                    ({counters.salesVisits}/{counters.visited || 0})
                  </span>
                </p>
              </div>
              <div className="w-8 h-8 rounded-full bg-emerald-100 dark:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300 flex items-center justify-center text-[10px] font-extrabold">
                {counters.hitRatePct}%
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
