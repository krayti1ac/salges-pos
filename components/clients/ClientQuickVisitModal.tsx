"use client";

import React from "react";
import { CheckCircle2, Clock, X } from "lucide-react";
import type { PosClientsController } from "@/hooks/usePosClientsController";
import { NO_SALE_REASONS } from "@/lib/clients/pos-clients-utils";

export function ClientQuickVisitModal({ c }: { c: PosClientsController }) {
  const { isAr, selectedClientForVisit } = c;
  if (!selectedClientForVisit) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/60 flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in">
      <div
        className="w-full sm:max-w-md bg-white rounded-t-2xl sm:rounded-2xl p-4 space-y-3 shadow-2xl max-h-[85vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b pb-2">
          <div>
            <h3 className="text-sm font-bold text-slate-800">
              {isAr ? "تسجيل زيارة بدون شراء" : "Visite sans vente"}
            </h3>
            <p className="text-xs text-slate-500 font-semibold">{selectedClientForVisit.name}</p>
          </div>
          <button
            type="button"
            onClick={() => c.setSelectedClientForVisit(null)}
            className="text-slate-400 hover:text-slate-600 p-1"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="space-y-2">
          <label className="text-xs font-bold text-slate-700 block">
            {isAr ? "سبب عدم إتمام البيع:" : "Motif de non-vente :"}
          </label>
          <div className="grid grid-cols-1 gap-1.5">
            {NO_SALE_REASONS.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => c.setVisitReasonAr(r.labelAr)}
                className={`p-2 rounded-lg text-xs font-medium border text-start transition flex items-center justify-between ${
                  c.visitReasonAr === r.labelAr
                    ? "bg-emerald-50 border-emerald-500 text-emerald-800 font-bold"
                    : "bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100"
                }`}
              >
                <span>{isAr ? r.labelAr : r.labelFr}</span>
                {c.visitReasonAr === r.labelAr && (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                )}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-1">
          <label className="text-xs font-semibold text-slate-600 block">
            {isAr ? "ملاحظة إضافية (اختياري):" : "Note complémentaire (facultatif) :"}
          </label>
          <input
            type="text"
            value={c.customReasonNote}
            onChange={(e) => c.setCustomReasonNote(e.target.value)}
            placeholder={
              isAr ? "مثال: سيتواجد بعد العصر، طلب رجوع..." : "Ex: Revenir après 16h..."
            }
            className="w-full text-xs p-2 rounded-lg border border-slate-300 focus:outline-none focus:ring-1 focus:ring-emerald-500"
          />
        </div>

        {c.visitReasonAr === NO_SALE_REASONS[0].labelAr && (
          <label className="flex items-start gap-2 p-2.5 rounded-xl bg-rose-50 border border-rose-300 text-xs text-rose-950 cursor-pointer">
            <input
              type="checkbox"
              checked={c.markAsPermanentlyClosed}
              onChange={(e) => c.setMarkAsPermanentlyClosed(e.target.checked)}
              className="mt-0.5 accent-rose-600"
            />
            <span className="font-bold leading-snug">
              {isAr
                ? "🔒 المحل مغلق نهائياً (نقل الزبون لقائمة المحلات المغلقة وفصله عن الزبناء النشطين)"
                : "🔒 Magasin fermé définitivement (séparer des clients actifs)"}
            </span>
          </label>
        )}

        <div className="pt-2 flex items-center justify-end gap-2 border-t">
          <button
            type="button"
            disabled={c.submittingVisit}
            onClick={c.handleConfirmNoSaleVisit}
            className="flex-1 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-md flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer"
          >
            {c.submittingVisit ? (
              <Clock className="w-4 h-4 animate-spin" />
            ) : (
              <CheckCircle2 className="w-4 h-4" />
            )}
            <span>{isAr ? "تأكيد تسجيل الزيارة (أخضر)" : "Confirmer la visite (Vert)"}</span>
          </button>

          <button
            type="button"
            onClick={() => c.setSelectedClientForVisit(null)}
            className="px-4 py-2.5 rounded-xl bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 font-semibold text-xs cursor-pointer"
          >
            {isAr ? "إلغاء" : "Annuler"}
          </button>
        </div>
      </div>
    </div>
  );
}
