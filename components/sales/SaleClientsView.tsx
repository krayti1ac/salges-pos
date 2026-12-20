"use client";

import { useMemo } from "react";
import {
  Search,
  MapPin,
  Landmark,
  Clock,
  CheckCircle2,
  Store,
  ScanBarcode,
  ShieldAlert,
  Lock,
  Ban,
} from "lucide-react";
import VisitDelayBadge from "@/components/common/VisitDelayBadge";
import { formatAmount, formatPhone } from "@/lib/utils";
import { normalizeSectorKey } from "@/lib/route-history-map";
import { formatWeeklyVisitRate } from "@/lib/client-visit-rate";
import type { Client } from "@/lib/types/sales";

const fmt = (n: number) => formatAmount(n);

export interface SaleClientsViewProps {
  filteredClients: Client[];
  availableSectors: string[];
  todayScheduledSectorKeys: Set<string>;
  loadingClients: boolean;
  clientSearchText: string;
  onClientSearchChange: (val: string) => void;
  selectedSectorFilter: string;
  onSectorFilterChange: (val: string) => void;
  openSectors: string[];
  onToggleSector: (sectorName: string) => void;
  sortingByGps: boolean;
  onSortByGps: () => void;
  clientViewMode: "cards" | "table";
  isAr: boolean;
  onOpenClientScanner: () => void;
  onSelectClient: (client: Client) => void;
}

export function SaleClientsView({
  filteredClients,
  availableSectors,
  todayScheduledSectorKeys,
  loadingClients,
  clientSearchText,
  onClientSearchChange,
  selectedSectorFilter,
  onSectorFilterChange,
  openSectors,
  onToggleSector,
  sortingByGps,
  onSortByGps,
  clientViewMode,
  isAr,
  onOpenClientScanner,
  onSelectClient,
}: SaleClientsViewProps) {
  const groupedBySector = useMemo(() => {
    const bySector = new Map<string, Client[]>();
    filteredClients.forEach((c) => {
      const sectorName = c.sector?.name || (isAr ? "بدون سكتور" : "Sans secteur");
      const bucket = bySector.get(sectorName) || [];
      bucket.push(c);
      bySector.set(sectorName, bucket);
    });
    return Array.from(bySector.entries()).sort(([secA], [secB]) => {
      const aToday = todayScheduledSectorKeys.has(normalizeSectorKey(secA)) ? 0 : 1;
      const bToday = todayScheduledSectorKeys.has(normalizeSectorKey(secB)) ? 0 : 1;
      if (aToday !== bToday) return aToday - bToday;
      return secA.localeCompare(secB);
    });
  }, [filteredClients, isAr, todayScheduledSectorKeys]);

  return (
    <div className="max-w-lg mx-auto w-full flex flex-1 flex-col min-h-0">
      {/* Search & Sector Filter Area */}
      <div className="p-3 space-y-2">
        {/* Row 1: SCAN Button + Search Input */}
        <div className="flex items-stretch gap-2">
          <button
            type="button"
            onClick={onOpenClientScanner}
            className="px-4 min-h-[44px] shrink-0 rounded-xl bg-[#0052ab] hover:bg-[#003d82] text-white font-bold text-xs shadow-xs flex items-center justify-center gap-1.5 cursor-pointer transition active:scale-95"
          >
            <ScanBarcode className="h-4 w-4 shrink-0" />
            <span>{isAr ? "مسح QR" : "SCAN"}</span>
          </button>

          <div className="flex-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 min-h-[44px] shadow-2xs flex items-center gap-2.5 focus-within:border-sky-500 focus-within:ring-2 focus-within:ring-sky-500/15">
            <Search className="h-4 w-4 text-slate-400 shrink-0" />
            <input
              type="text"
              value={clientSearchText}
              onChange={(e) => onClientSearchChange(e.target.value)}
              placeholder={
                isAr ? "بحث بالاسم، العنوان أو السكتور..." : "Nom, adresse, secteur..."
              }
              className="w-full text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 outline-none bg-transparent"
            />
          </div>
        </div>

        {/* Row 2: GPS Sort Button + Sector Selector */}
        <div className="flex items-stretch gap-2">
          <button
            type="button"
            onClick={onSortByGps}
            disabled={sortingByGps}
            title={isAr ? "ترتيب حسب الأقرب GPS" : "Trier par proximité GPS"}
            className="px-4 min-h-[42px] shrink-0 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow-2xs cursor-pointer disabled:opacity-60 transition active:scale-95"
          >
            <MapPin className="h-4 w-4 shrink-0" />
            <span>{isAr ? "الأقرب" : "GPS"}</span>
          </button>

          <div className="flex-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 min-h-[42px] shadow-2xs flex items-center">
            <select
              value={selectedSectorFilter}
              onChange={(e) => onSectorFilterChange(e.target.value)}
              className="w-full text-sm font-medium text-slate-800 dark:text-slate-100 bg-transparent outline-none cursor-pointer"
            >
              <option value="all">{isAr ? "جميع السكتورات" : "Tous les secteurs"}</option>
              {availableSectors.map((sec) => {
                const isScheduledToday = todayScheduledSectorKeys.has(normalizeSectorKey(sec));
                return (
                  <option key={sec} value={sec}>
                    {isScheduledToday
                      ? `⭐ ${sec} (${isAr ? "اليوم" : "Aujourd'hui"})`
                      : sec}
                  </option>
                );
              })}
            </select>
          </div>
        </div>
      </div>

      {/* Client Cards List grouped by Sector */}
      <div className="flex-1 overflow-y-auto px-3 pb-6 space-y-2.5">
        {loadingClients ? (
          <p className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
            {isAr ? "جاري تحميل الزبناء..." : "Chargement des clients..."}
          </p>
        ) : filteredClients.length === 0 ? (
          <p className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
            {isAr ? "لا يوجد زبناء" : "Aucun client trouvé"}
          </p>
        ) : clientViewMode === "table" ? (
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xs overflow-x-auto">
            <table className="w-full min-w-0 border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-700">
                  <th className="px-2.5 py-2.5 text-start text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase">
                    {isAr ? "الزبون" : "Client"}
                  </th>
                  <th className="px-2 py-2.5 text-start text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase">
                    {isAr ? "السكتور" : "Secteur"}
                  </th>
                  <th className="px-2.5 py-2.5 text-end text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase">
                    {isAr ? "الرصيد" : "Solde"}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredClients.map((c) => (
                  <tr
                    key={c.id}
                    onClick={() => onSelectClient(c)}
                    className="cursor-pointer hover:bg-sky-50/60 dark:hover:bg-slate-800/60"
                  >
                    <td className="px-2.5 py-2.5 max-w-[160px]">
                      <p className="font-bold text-slate-900 dark:text-slate-100 truncate">
                        <span className="font-mono text-[#0052ab] dark:text-sky-400">
                          #{c.code}
                        </span>{" "}
                        {c.name}
                      </p>
                      {c.phone && (
                        <p className="text-[10px] font-mono text-slate-400">{c.phone}</p>
                      )}
                    </td>
                    <td className="px-2 py-2.5 text-[11px] text-slate-600 dark:text-slate-400 truncate max-w-[100px]">
                      {c.sector?.name || "-"}
                    </td>
                    <td className="px-2.5 py-2.5 text-end font-mono font-bold text-slate-800 dark:text-slate-200 whitespace-nowrap">
                      {Number(c.balance || 0).toFixed(0)} DH
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <>
            {groupedBySector.map(([sectorName, items]) => {
              const isOpen = openSectors.includes(sectorName);
              const isScheduledToday = todayScheduledSectorKeys.has(
                normalizeSectorKey(sectorName)
              );
              return (
                <section key={sectorName} className="space-y-1.5">
                  {/* Sector Header Card - Clickable to expand/collapse */}
                  <div
                    onClick={() => onToggleSector(sectorName)}
                    className={`px-3 py-2.5 rounded-xl border shadow-2xs flex items-center justify-between gap-2 cursor-pointer transition ${
                      isScheduledToday
                        ? "border-emerald-300 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 hover:bg-emerald-100/60"
                        : "border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800/70"
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <Landmark
                        className={`w-4 h-4 shrink-0 ${
                          isScheduledToday
                            ? "text-emerald-600 dark:text-emerald-400"
                            : "text-amber-600 dark:text-amber-400"
                        }`}
                      />
                      <span
                        className={`text-xs font-extrabold truncate ${
                          isScheduledToday
                            ? "text-emerald-950 dark:text-emerald-200"
                            : "text-slate-800 dark:text-slate-100"
                        }`}
                      >
                        {sectorName}
                      </span>
                      <span className="text-[10px] font-mono font-bold text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded-full shrink-0">
                        {items.length}
                      </span>
                      {isScheduledToday && (
                        <span className="text-[10px] font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-100 dark:bg-emerald-900/60 px-2 py-0.5 rounded-full border border-emerald-200 dark:border-emerald-700 shrink-0">
                          {isAr ? "مبرمج اليوم" : "Aujourd'hui"}
                        </span>
                      )}
                    </div>
                    <span className="text-[10px] font-bold text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded-lg shrink-0">
                      {isOpen
                        ? isAr
                          ? "طيّ"
                          : "Réduire"
                        : isAr
                        ? "توسيع"
                        : "Développer"}
                    </span>
                  </div>

                  {/* Clients within this sector - only visible when expanded */}
                  {isOpen && (
                    <div className="space-y-2 ps-1">
                      {items.map((c) => (
                        <div
                          key={c.id}
                          onClick={() => onSelectClient(c)}
                          className="rounded-2xl border border-slate-200/90 dark:border-slate-800 border-s-4 border-s-emerald-500 bg-white dark:bg-slate-900 p-3 shadow-2xs flex items-start gap-3 cursor-pointer hover:border-sky-300 dark:hover:border-sky-700 active:scale-[0.99] transition"
                        >
                          {/* Client Avatar Icon */}
                          <div className="h-12 w-12 shrink-0 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-600 dark:text-slate-300">
                            <Store className="h-5 w-5" />
                          </div>

                          {/* Client Info */}
                          <div className="min-w-0 flex-1 space-y-1.5">
                            {/* Calm High-Contrast Name Row */}
                            <div className="flex items-center justify-between gap-2">
                              <p className="truncate text-sm font-extrabold text-slate-900 dark:text-slate-100 leading-tight">
                                {c.name}
                              </p>
                              <span className="shrink-0 rounded-md bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 text-[10px] font-mono font-bold text-slate-600 dark:text-slate-300">
                                #{c.code}
                              </span>
                            </div>

                            {/* Note / Address Line */}
                            <p
                              dir="auto"
                              className="truncate text-xs text-slate-500 dark:text-slate-400 leading-snug"
                            >
                              {c.notes || c.address || c.code}
                            </p>

                            {/* Credit Status, Visit Delay & Real Weekly Visit Rate Badges */}
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span
                                className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800"
                                title={
                                  isAr
                                    ? "معدل الزيارات الحقيقية أسبوعياً (من الفواتير والزيارات)"
                                    : "Fréquence réelle hebdomadaire (factures & visites)"
                                }
                              >
                                {formatWeeklyVisitRate(c.weekly_visit_rate, isAr)}
                              </span>
                              <VisitDelayBadge client={c} isAr={isAr} compact />
                              {c.is_cash_only && (
                                <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800">
                                  <Ban className="h-2.5 w-2.5" />
                                  {isAr ? "كاش فقط" : "Comptant"}
                                </span>
                              )}
                              {c.is_credit_blocked && (
                                <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800">
                                  <Lock className="h-2.5 w-2.5" />
                                  {isAr ? "كريدي محظور" : "Bloqué"}
                                </span>
                              )}
                              {c.balance > 0 ? (
                                <span
                                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono font-bold ${
                                    c.credit_limit && c.balance > c.credit_limit
                                      ? "bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800"
                                      : "bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800"
                                  }`}
                                >
                                  <ShieldAlert className="h-2.5 w-2.5" />
                                  {isAr
                                    ? `كريدي: ${fmt(c.balance)} DH`
                                    : `Solde: ${fmt(c.balance)} DH`}
                                </span>
                              ) : (
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                                  {isAr ? "خالص ✓" : "À jour ✓"}
                                </span>
                              )}
                              {c.credit_limit ? (
                                <span className="text-[10px] text-slate-500 dark:text-slate-400 font-mono">
                                  {isAr
                                    ? `سقف: ${c.credit_limit} DH`
                                    : `Plafond: ${c.credit_limit} DH`}
                                </span>
                              ) : null}
                            </div>

                            {/* Phone & Visit Status Row */}
                            <div className="flex items-center justify-between gap-2 pt-0.5">
                              <span className="text-xs font-medium font-mono text-slate-700 dark:text-slate-300 shrink-0">
                                {formatPhone(c.phone)}
                              </span>

                              {c.shop_status === "FERME" ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800">
                                  <Lock className="h-2.5 w-2.5" />
                                  <span>{isAr ? "مغلق" : "Fermé"}</span>
                                </span>
                              ) : c.last_visit_outcome ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                                  <CheckCircle2 className="h-2.5 w-2.5" />
                                  <span>{isAr ? "تمت الزيارة" : "Visité"}</span>
                                </span>
                              ) : c.last_visit_at ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
                                  <Clock className="h-2.5 w-2.5" />
                                  <span>{isAr ? "زار سابقًا" : "Déjà visité"}</span>
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-700">
                                  <Clock className="h-2.5 w-2.5" />
                                  <span>{isAr ? "غير مبرمج" : "Non prévu"}</span>
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              );
            })}
          </>
        )}
      </div>
    </div>
  );
}

export default SaleClientsView;
