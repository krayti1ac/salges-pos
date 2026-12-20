"use client";

import {
  Store,
  ChevronRight,
  Users,
  Eye,
  Plus,
  ScanBarcode,
  Lock,
  Gift,
  Sparkles,
} from "lucide-react";
import VisitDelayBadge from "@/components/common/VisitDelayBadge";
import type { Client } from "@/lib/types/sales";

export { SaleClientsView, type SaleClientsViewProps } from "./SaleClientsView";
export {
  SaleClientVisitModal,
  type SaleClientVisitModalProps,
} from "./SaleClientVisitModal";

export interface SaleClientBarProps {
  client: Client;
  hasSelectedClient: boolean;
  isCreditBlocked: boolean;
  activePromotionsCount: number;
  isAr: boolean;
  onOpenClients: () => void;
  onOpenVisitModal: () => void;
  onNewClient: () => void;
  onOpenClientScanner: () => void;
  onOpenPromotions: () => void;
}

export function SaleClientBar({
  client,
  hasSelectedClient,
  isCreditBlocked,
  activePromotionsCount,
  isAr,
  onOpenClients,
  onOpenVisitModal,
  onNewClient,
  onOpenClientScanner,
  onOpenPromotions,
}: SaleClientBarProps) {
  return (
    <div className="space-y-2">
      {/* Row 1: Full-width Readable Client Selector Banner */}
      <div
        onClick={onOpenClients}
        className={`w-full rounded-2xl border px-3.5 py-2.5 shadow-2xs cursor-pointer transition flex items-center justify-between gap-2 ${
          !hasSelectedClient
            ? "border-amber-300 dark:border-amber-700 bg-amber-50/70 dark:bg-amber-950/30"
            : "border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-sky-300"
        }`}
      >
        <div className="min-w-0 flex-1 flex items-center gap-2 flex-wrap">
          <Store
            className={`h-4 w-4 shrink-0 ${
              hasSelectedClient
                ? "text-[#0052ab] dark:text-sky-400"
                : "text-amber-600"
            }`}
          />
          {hasSelectedClient ? (
            <span className="truncate text-sm font-extrabold text-slate-900 dark:text-slate-100">
              {client.name}
            </span>
          ) : (
            <span className="truncate text-xs font-bold text-amber-800 dark:text-amber-300">
              {isAr
                ? "اضغط هنا لاختيار الزبون أولاً..."
                : "Sélectionnez d'abord un client..."}
            </span>
          )}
          {hasSelectedClient && (
            <span className="rounded-md bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 text-[10px] font-mono font-bold text-slate-600 dark:text-slate-300 shrink-0">
              #{client.code}
            </span>
          )}
          {hasSelectedClient && (
            <VisitDelayBadge client={client} isAr={isAr} compact />
          )}
          {isCreditBlocked && (
            <span className="shrink-0 inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 dark:bg-rose-950/70 text-rose-800 dark:text-rose-300 border border-rose-300 dark:border-rose-700">
              <Lock className="h-2.5 w-2.5" />
              {isAr ? "محظور ائتمانياً" : "Crédit Bloqué"}
            </span>
          )}
        </div>
        <ChevronRight
          className={`h-4 w-4 text-slate-400 shrink-0 ${isAr ? "rotate-180" : ""}`}
        />
      </div>

      {/* Row 2: 4 Ergonomic Client Quick-Action Buttons */}
      <div className="grid grid-cols-4 gap-1.5">
        <button
          type="button"
          onClick={onOpenClients}
          className="flex items-center justify-center gap-1.5 min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 text-[11px] font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 active:scale-95 transition cursor-pointer shadow-2xs"
          title={isAr ? "اختيار الزبون" : "Sélectionner un client"}
        >
          <Users className="h-3.5 w-3.5 text-[#0052ab] dark:text-sky-400 shrink-0" />
          <span className="truncate">{isAr ? "الزبون" : "Client"}</span>
        </button>

        <button
          type="button"
          onClick={onOpenVisitModal}
          className="flex items-center justify-center gap-1.5 min-h-[38px] rounded-xl border border-rose-200 dark:border-rose-800/70 bg-rose-50/70 dark:bg-rose-950/30 px-2 text-[11px] font-bold text-rose-700 dark:text-rose-300 hover:bg-rose-100/70 active:scale-95 transition cursor-pointer shadow-2xs"
          title={isAr ? "تحديد ومتابعة الزيارة" : "Définir / Enregistrer la visite"}
        >
          <Eye className="h-3.5 w-3.5 shrink-0" />
          <span className="truncate">{isAr ? "زيارة" : "Visite"}</span>
        </button>

        <button
          type="button"
          onClick={onNewClient}
          className="flex items-center justify-center gap-1.5 min-h-[38px] rounded-xl border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/70 dark:bg-emerald-950/30 px-2 text-[11px] font-bold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100/70 active:scale-95 transition cursor-pointer shadow-2xs"
          title={isAr ? "إضافة زبون" : "Ajouter Client"}
        >
          <Plus className="h-3.5 w-3.5 shrink-0" />
          <span className="truncate">{isAr ? "جديد" : "Nouveau"}</span>
        </button>

        <button
          type="button"
          onClick={onOpenClientScanner}
          className="flex items-center justify-center gap-1.5 min-h-[38px] rounded-xl bg-[#0284c7] hover:bg-[#0369a1] px-2 text-[11px] font-bold text-white active:scale-95 transition cursor-pointer shadow-2xs"
          title={isAr ? "مسح باركود / QR الزبون" : "Scanner Code-barres / QR Client"}
        >
          <ScanBarcode className="h-3.5 w-3.5 shrink-0" />
          <span className="truncate">{isAr ? "مسح QR" : "Scan"}</span>
        </button>
      </div>

      {/* Row Danone Active Promotions Banner */}
      <button
        type="button"
        onClick={onOpenPromotions}
        className="w-full flex items-center justify-between px-3 py-2 rounded-xl bg-amber-50/90 dark:bg-amber-950/35 border border-amber-200 dark:border-amber-800/70 text-amber-900 dark:text-amber-200 text-xs font-bold transition hover:bg-amber-100/70 active:scale-[0.99] shadow-2xs cursor-pointer"
      >
        <span className="flex items-center gap-2 min-w-0">
          <span className="p-1 rounded-lg bg-amber-500 text-white shrink-0">
            <Gift className="h-3.5 w-3.5" />
          </span>
          <span className="truncate">
            {isAr
              ? "عروض ومجانيات دانون السارية اليوم"
              : "Promotions & Gratuités Danone du jour"}
          </span>
        </span>
        <span className="flex items-center gap-1 text-[11px] bg-amber-600 text-white px-2 py-0.5 rounded-full font-mono shrink-0">
          <Sparkles className="h-3 w-3" />
          <span>{activePromotionsCount}</span>
        </span>
      </button>
    </div>
  );
}

export default SaleClientBar;
