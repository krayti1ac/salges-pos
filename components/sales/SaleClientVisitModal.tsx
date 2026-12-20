"use client";

import {
  Eye,
  X,
  Store,
  CheckCircle2,
  AlertTriangle,
  Clock,
  FileCheck,
  CalendarDays,
  ShoppingBag,
  ChevronRight,
  Calendar,
} from "lucide-react";
import { toast } from "sonner";
import { formatAmount } from "@/lib/utils";
import type { Client } from "@/lib/types/sales";
import {
  VISIT_FREQUENCY_OPTIONS,
  DAY_NAMES_AR,
  DAY_NAMES_FR,
  type VisitFrequencyCode,
  type DayOfWeek,
} from "@/lib/visit-scheduler";
import { NO_SALE_REASONS } from "./sale-types";

const fmt = (n: number) => formatAmount(n);

export interface VisitEvaluationSummary {
  status: string;
  daysSinceLastVisit?: number | null;
  statusLabelAr?: string;
}

export interface SaleClientVisitModalProps {
  open: boolean;
  onClose: () => void;
  onGoToClients: () => void;
  client: Client;
  priceType: string;
  isAr: boolean;
  visitEvaluation: VisitEvaluationSummary | null;
  visitTab: "record" | "schedule";
  onVisitTabChange: (tab: "record" | "schedule") => void;
  selectedVisitReason: string;
  onSelectedVisitReasonChange: (reason: string) => void;
  visitCustomNote: string;
  onVisitCustomNoteChange: (note: string) => void;
  savingVisit: boolean;
  onConfirmNoSaleVisit: () => void;
  editFrequency: VisitFrequencyCode;
  onFrequencyChange: (freq: VisitFrequencyCode) => void;
  editVisitDays: DayOfWeek[];
  onToggleVisitDay: (day: DayOfWeek) => void;
  savingSchedule: boolean;
  onSaveVisitSchedule: () => void;
}

export function SaleClientVisitModal({
  open,
  onClose,
  onGoToClients,
  client,
  priceType,
  isAr,
  visitEvaluation,
  visitTab,
  onVisitTabChange,
  selectedVisitReason,
  onSelectedVisitReasonChange,
  visitCustomNote,
  onVisitCustomNoteChange,
  savingVisit,
  onConfirmNoSaleVisit,
  editFrequency,
  onFrequencyChange,
  editVisitDays,
  onToggleVisitDay,
  savingSchedule,
  onSaveVisitSchedule,
}: SaleClientVisitModalProps) {
  if (!open) return null;

  return (
    <div
      dir={isAr ? "rtl" : "ltr"}
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 animate-in fade-in duration-200"
    >
      <div className="bg-white rounded-2xl w-full max-w-sm max-h-[92vh] overflow-hidden shadow-2xl border border-zinc-200 flex flex-col">
        {/* Header */}
        <div className="bg-gradient-to-r from-red-600 via-rose-600 to-red-700 text-white p-3.5 flex items-center justify-between shrink-0 shadow-xs">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-white/20 flex items-center justify-center shrink-0">
              <Eye className="w-5 h-5 text-white" />
            </div>
            <div>
              <h3 className="font-bold text-sm leading-tight flex items-center gap-1.5">
                <span>{isAr ? "تحديد ومتابعة الزيارة" : "Gestion de la Visite"}</span>
              </h3>
              <p className="text-[11px] text-rose-100 opacity-90 truncate max-w-[210px]">
                {client.name || (isAr ? "لم يتم تحديد زبون" : "Aucun client")}{" "}
                {client.code ? `(#${client.code})` : ""}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-7 h-7 rounded-full bg-white/20 hover:bg-white/30 text-white flex items-center justify-center cursor-pointer transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        {!client.name || client.id === "divers" ? (
          <div className="p-6 text-center space-y-4">
            <div className="w-14 h-14 mx-auto rounded-full bg-red-50 text-red-600 flex items-center justify-center shadow-inner">
              <Eye className="w-7 h-7" />
            </div>
            <div>
              <h4 className="font-bold text-zinc-800 text-sm">
                {isAr ? "لم يتم اختيار زبون بعد" : "Aucun client sélectionné"}
              </h4>
              <p className="text-xs text-zinc-500 mt-1 leading-relaxed">
                {isAr
                  ? "يرجى اختيار زبون أولاً من قائمة الزبائن لتسجيل زيارة ميدانية أو تحديد جدول ومواعيد الزيارات"
                  : "Veuillez d'abord sélectionner un client pour définir ou enregistrer sa visite"}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                onClose();
                onGoToClients();
              }}
              className="w-full py-2.5 px-4 rounded-xl bg-red-600 hover:bg-red-700 text-white font-semibold text-xs cursor-pointer shadow-xs transition active:scale-[0.98]"
            >
              {isAr ? "اختيار زبون الآن" : "Sélectionner un client"}
            </button>
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto p-3.5 space-y-3.5 text-xs text-zinc-800">
            {/* Client Summary & Current Visit Status Banner */}
            <div className="rounded-xl border border-zinc-200 bg-zinc-50/80 p-3 space-y-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5">
                  <Store className="w-4 h-4 text-zinc-600 shrink-0" />
                  <span className="font-bold text-zinc-900 text-xs truncate max-w-[190px]">
                    {client.name}
                  </span>
                </div>
                <span className="text-[11px] font-semibold text-zinc-600 bg-white border border-zinc-200 px-2 py-0.5 rounded-md">
                  #{client.code}
                </span>
              </div>

              {/* Status Badge */}
              <div className="pt-1 flex items-center gap-2">
                {visitEvaluation?.status === "VISITED_TODAY" ? (
                  <div className="flex-1 bg-emerald-100/80 border border-emerald-300 text-emerald-900 px-2.5 py-1.5 rounded-lg flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    <div>
                      <span className="font-bold block text-[11px]">
                        {isAr ? "تمت الزيارة اليوم (أخضر)" : "Visité aujourd'hui"}
                      </span>
                      <span className="text-[10px] text-emerald-700">
                        {client.last_visit_outcome === "SALE"
                          ? isAr
                            ? "مع عملية بيع BL"
                            : "Avec vente"
                          : client.notes || (isAr ? "زيارة موثقة" : "Visite enregistrée")}
                      </span>
                    </div>
                  </div>
                ) : visitEvaluation?.status === "OVERDUE" ? (
                  <div className="flex-1 bg-red-100/90 border border-red-300 text-red-900 px-2.5 py-1.5 rounded-lg flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
                    <div>
                      <span className="font-bold block text-[11px]">
                        {isAr
                          ? `متأخر عن الزيارة (منذ ${visitEvaluation.daysSinceLastVisit} يوم)`
                          : `Visite en retard (${visitEvaluation.daysSinceLastVisit} j)`}
                      </span>
                      <span className="text-[10px] text-red-700">
                        {isAr ? "يتطلب زيارة عاجلة" : "Visite requise"}
                      </span>
                    </div>
                  </div>
                ) : (
                  <div className="flex-1 bg-blue-50 border border-blue-200 text-blue-900 px-2.5 py-1.5 rounded-lg flex items-center gap-2">
                    <Clock className="w-4 h-4 text-blue-600 shrink-0" />
                    <div>
                      <span className="font-bold block text-[11px]">
                        {visitEvaluation?.statusLabelAr ||
                          (isAr ? "مبرمج للزيارة" : "Programmé")}
                      </span>
                      <span className="text-[10px] text-blue-700">
                        {client.sector?.name || (isAr ? "سكتور الزبون" : "Secteur")}
                      </span>
                    </div>
                  </div>
                )}
              </div>

              {/* Quick details row */}
              <div className="grid grid-cols-2 gap-2 text-[11px] text-zinc-600 pt-1">
                <div>
                  <span className="text-zinc-500">{isAr ? "الرصيد: " : "Solde: "}</span>
                  <strong
                    className={
                      client.balance > 0 ? "text-rose-600 font-bold" : "text-zinc-900"
                    }
                  >
                    {fmt(client.balance)} DH {client.balance > 0 && "⚠️"}
                  </strong>
                </div>
                <div>
                  <span className="text-zinc-500">{isAr ? "التسعيرة: " : "Tarif: "}</span>
                  <strong className="text-zinc-900">
                    {priceType === "gros"
                      ? isAr
                        ? "جملة"
                        : "Gros"
                      : isAr
                      ? "تقسيط"
                      : "Détail"}
                  </strong>
                </div>
              </div>
            </div>

            {/* Sub Tabs Selector */}
            <div className="flex rounded-xl bg-zinc-100 p-1 border border-zinc-200">
              <button
                type="button"
                onClick={() => onVisitTabChange("record")}
                className={`flex-1 py-1.5 text-xs font-semibold rounded-lg transition cursor-pointer flex items-center justify-center gap-1.5 ${
                  visitTab === "record"
                    ? "bg-white text-zinc-900 shadow-xs"
                    : "text-zinc-600 hover:text-zinc-900"
                }`}
              >
                <FileCheck className="w-3.5 h-3.5 text-emerald-600" />
                <span>{isAr ? "تسجيل زيارة" : "Enregistrer"}</span>
              </button>
              <button
                type="button"
                onClick={() => onVisitTabChange("schedule")}
                className={`flex-1 py-1.5 text-xs font-semibold rounded-lg transition cursor-pointer flex items-center justify-center gap-1.5 ${
                  visitTab === "schedule"
                    ? "bg-white text-zinc-900 shadow-xs"
                    : "text-zinc-600 hover:text-zinc-900"
                }`}
              >
                <CalendarDays className="w-3.5 h-3.5 text-blue-600" />
                <span>{isAr ? "تحديد المواعيد" : "Fréquence"}</span>
              </button>
            </div>

            {/* TAB 1: RECORD VISIT */}
            {visitTab === "record" && (
              <div className="space-y-3 animate-in fade-in duration-150">
                {/* Direct Sale Option */}
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    toast.info(
                      isAr
                        ? "متابعة البيع (سيتم توثيق الزيارة تلقائياً كـ بيع ناجح)"
                        : "Vente directe sélectionnée"
                    );
                  }}
                  className="w-full p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 text-emerald-950 flex items-center justify-between text-right cursor-pointer transition shadow-2xs"
                >
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-lg bg-emerald-600 text-white flex items-center justify-center shrink-0 shadow-xs">
                      <ShoppingBag className="w-4 h-4" />
                    </div>
                    <div>
                      <span className="font-bold block text-xs text-emerald-950">
                        {isAr ? "متابعة البيع الآن (فاتورة BL)" : "Visite avec Vente (BL)"}
                      </span>
                      <span className="text-[10px] text-emerald-700">
                        {isAr
                          ? "توثيق الزيارة كـ (بيع ناجح أخضر)"
                          : "Enregistrer comme vente réussie"}
                      </span>
                    </div>
                  </div>
                  <ChevronRight
                    className={`w-4 h-4 text-emerald-600 shrink-0 ${isAr ? "rotate-180" : ""}`}
                  />
                </button>

                <div className="flex items-center gap-2 text-zinc-400 py-0.5">
                  <div className="flex-1 h-px bg-zinc-200" />
                  <span className="text-[10px] font-medium text-zinc-500">
                    {isAr ? "أو تسجيل زيارة بدون بيع" : "Ou visite sans vente"}
                  </span>
                  <div className="flex-1 h-px bg-zinc-200" />
                </div>

                {/* Reasons Grid */}
                <div className="space-y-1.5">
                  <label className="font-bold text-zinc-700 block text-[11px]">
                    {isAr ? "سبب عدم الشراء / عدم البيع:" : "Motif de non-achat:"}
                  </label>
                  <div className="grid grid-cols-2 gap-1.5">
                    {NO_SALE_REASONS.map((r) => (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => onSelectedVisitReasonChange(r.labelAr)}
                        className={`p-2 rounded-lg border text-right transition flex items-center justify-between cursor-pointer text-[11px] leading-tight ${
                          selectedVisitReason === r.labelAr
                            ? "border-red-600 bg-red-50 text-red-950 font-bold shadow-2xs"
                            : "border-zinc-200 hover:bg-zinc-50 text-zinc-700"
                        }`}
                      >
                        <span className="truncate">{isAr ? r.labelAr : r.labelFr}</span>
                        {selectedVisitReason === r.labelAr && (
                          <CheckCircle2 className="w-3.5 h-3.5 text-red-600 shrink-0 ml-1" />
                        )}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Custom Note */}
                <div className="space-y-1">
                  <label className="text-[11px] text-zinc-600 block">
                    {isAr ? "ملاحظة إضافية (اختياري):" : "Note additionnelle:"}
                  </label>
                  <input
                    type="text"
                    value={visitCustomNote}
                    onChange={(e) => onVisitCustomNoteChange(e.target.value)}
                    placeholder={isAr ? "مثال: يطلب الزيارة غداً صباحاً..." : "Observation..."}
                    className="w-full px-2.5 py-1.5 border border-zinc-300 rounded-lg text-xs outline-none focus:border-red-500 bg-white"
                  />
                </div>

                <button
                  type="button"
                  disabled={savingVisit}
                  onClick={onConfirmNoSaleVisit}
                  className="w-full py-2.5 rounded-xl bg-zinc-900 hover:bg-black disabled:opacity-50 text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow-xs cursor-pointer transition active:scale-[0.99]"
                >
                  {savingVisit ? (
                    <Clock className="w-4 h-4 animate-spin" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                  )}
                  <span>{isAr ? "تأكيد تسجيل الزيارة (أخضر)" : "Valider la visite"}</span>
                </button>
              </div>
            )}

            {/* TAB 2: SCHEDULE & FREQUENCY */}
            {visitTab === "schedule" && (
              <div className="space-y-3 animate-in fade-in duration-150">
                {/* Frequency Dropdown */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-zinc-700 text-[11px] font-semibold">
                    <span>{isAr ? "نظام وتكرار الزيارة:" : "Fréquence de visite:"}</span>
                    <span className="text-blue-600 font-normal">
                      {editVisitDays.length} {isAr ? "أيام أسبوعياً" : "j/sem"}
                    </span>
                  </div>
                  <select
                    value={editFrequency}
                    onChange={(e) =>
                      onFrequencyChange(e.target.value as VisitFrequencyCode)
                    }
                    className="w-full rounded-lg border border-zinc-300 bg-white px-2.5 py-2 text-xs text-zinc-800 outline-none focus:border-blue-500 cursor-pointer"
                  >
                    {VISIT_FREQUENCY_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {isAr ? opt.labelAr : opt.labelFr}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Weekly Day Pills */}
                <div className="space-y-1.5">
                  <label className="text-[11px] text-zinc-700 font-semibold block">
                    {isAr ? "أيام الزيارة المحددة في الأسبوع:" : "Jours programmés:"}
                  </label>
                  <div className="grid grid-cols-3 gap-1.5">
                    {([1, 2, 3, 4, 5, 6] as DayOfWeek[]).map((day) => {
                      const isSelected = editVisitDays.includes(day);
                      return (
                        <button
                          key={day}
                          type="button"
                          onClick={() => onToggleVisitDay(day)}
                          className={`py-2 px-1.5 rounded-lg border text-center transition cursor-pointer text-xs flex items-center justify-center gap-1 ${
                            isSelected
                              ? "bg-blue-600 border-blue-600 text-white font-bold shadow-2xs"
                              : "bg-zinc-50 border-zinc-200 text-zinc-700 hover:bg-zinc-100"
                          }`}
                        >
                          {isSelected && <CheckCircle2 className="w-3 h-3 shrink-0" />}
                          <span>{isAr ? DAY_NAMES_AR[day] : DAY_NAMES_FR[day]}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <button
                  type="button"
                  disabled={savingSchedule}
                  onClick={onSaveVisitSchedule}
                  className="w-full py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow-xs cursor-pointer transition active:scale-[0.99]"
                >
                  {savingSchedule ? (
                    <Clock className="w-4 h-4 animate-spin" />
                  ) : (
                    <Calendar className="w-4 h-4" />
                  )}
                  <span>
                    {isAr ? "حفظ وتحديث نظام الزيارة" : "Enregistrer la fréquence"}
                  </span>
                </button>
              </div>
            )}
          </div>
        )}

        {/* Modal Footer */}
        <div className="p-3 bg-zinc-50 border-t border-zinc-200 flex justify-end shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-white border border-zinc-300 hover:bg-zinc-100 text-zinc-700 font-semibold text-xs cursor-pointer transition"
          >
            {isAr ? "إغلاق" : "Fermer"}
          </button>
        </div>
      </div>
    </div>
  );
}

export default SaleClientVisitModal;
