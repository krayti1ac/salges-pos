"use client";

import React from "react";
import {
  CheckCircle2,
  Compass,
  Loader2,
  MapPin,
  Snowflake,
  Wrench,
  X,
} from "lucide-react";
import WhatsAppIcon from "@/components/common/WhatsAppIcon";
import { MDF_COMMON_PROBLEM_TYPES } from "@/lib/mdf-whatsapp";
import type { PosClientsController } from "@/hooks/usePosClientsController";

export function ClientMdfAuditModal({ c }: { c: PosClientsController }) {
  const { isAr, selectedClientForMdf } = c;
  if (!selectedClientForMdf) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/60 flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in">
      <div
        className="w-full sm:max-w-lg bg-white rounded-t-2xl sm:rounded-2xl p-4 space-y-3 shadow-2xl max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b pb-2">
          <div className="flex items-center gap-2">
            <div className="p-2 rounded-xl bg-cyan-100 text-cyan-700">
              <Snowflake className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-800">
                {isAr ? "فحص ومراقبة ثلاجة دانون" : "Contrôle Frigo MDF Danone"}
              </h3>
              <p className="text-xs text-slate-500 font-semibold">
                ({selectedClientForMdf.code}) {selectedClientForMdf.name}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => c.setSelectedClientForMdf(null)}
            className="text-slate-400 hover:text-slate-600 p-1 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Fridge Code + Serial + Temperature */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <div>
            <label className="text-[11px] font-bold text-slate-700 block mb-1">
              {isAr ? "كود الثلاجة (EVR/UGUR)" : "Code Frigo (EVR/UGUR)"}
            </label>
            <input
              type="text"
              value={c.mdfCodeFrigo}
              onChange={(e) => c.setMdfCodeFrigo(e.target.value)}
              className="w-full text-xs p-2 rounded-lg border border-slate-300 font-mono"
              placeholder="EVR06501500352"
            />
          </div>

          <div>
            <label className="text-[11px] font-bold text-slate-700 block mb-1">
              {isAr ? "رقم الثلاجة التسلسلي" : "N° Série Frigo"}
            </label>
            <input
              type="text"
              value={c.mdfSerial}
              onChange={(e) => c.setMdfSerial(e.target.value)}
              className="w-full text-xs p-2 rounded-lg border border-slate-300 font-mono"
              placeholder="111504278"
            />
          </div>

          <div>
            <label className="text-[11px] font-bold text-slate-700 block mb-1">
              {isAr ? "درجة الحرارة (°C)" : "Température (°C)"}
            </label>
            <div className="flex items-center gap-1">
              {["2", "4", "6", "10"].map((tVal) => (
                <button
                  key={tVal}
                  type="button"
                  onClick={() => c.setMdfTempC(tVal)}
                  className={`flex-1 py-1.5 rounded-lg text-xs font-mono font-bold border transition cursor-pointer ${
                    c.mdfTempC === tVal
                      ? Number(tVal) >= 8
                        ? "bg-red-600 text-white border-red-600"
                        : "bg-cyan-600 text-white border-cyan-600"
                      : "bg-slate-50 text-slate-700 border-slate-200"
                  }`}
                >
                  {tVal}°
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Fridge State */}
        <div className="space-y-1.5">
          <label className="text-xs font-bold text-slate-700 block">
            {isAr ? "حالة الثلاجة وترتيب المنتجات:" : "État & Planogramme Danone :"}
          </label>
          <div className="grid grid-cols-1 gap-1.5">
            {[
              {
                id: "CONFORME" as const,
                ar: "✅ مطابقة للمعايير (100% منتجات دانون ومبردة)",
                fr: "✅ Conforme (100% Danone & Froid OK)",
              },
              {
                id: "PANNE" as const,
                ar: "🚨 عاطلة / مشكل تقني (طلب تدخل وإصلاح)",
                fr: "🚨 En panne / Problème technique (SAV Urgent)",
              },
              {
                id: "CONCURRENTS" as const,
                ar: "⚠️ وجود منتجات منافسة داخل ثلاجة دانون",
                fr: "⚠️ Présence produits concurrents",
              },
              {
                id: "NETTOYAGE" as const,
                ar: "🧹 تحتاج تنظيف أو إعادة ترتيب الواجهة",
                fr: "🧹 Besoin nettoyage / réorganisation",
              },
            ].map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  c.setMdfStatus(opt.id);
                  if (opt.id === "CONFORME") {
                    c.setMdfProblemType("");
                  }
                }}
                className={`p-2 rounded-lg text-xs font-medium border text-start transition flex items-center justify-between cursor-pointer ${
                  c.mdfStatus === opt.id
                    ? opt.id === "PANNE"
                      ? "bg-red-50 border-red-500 text-red-800 font-bold"
                      : "bg-cyan-50 border-cyan-500 text-cyan-900 font-bold"
                    : "bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100"
                }`}
              >
                <span>{isAr ? opt.ar : opt.fr}</span>
                {c.mdfStatus === opt.id && <CheckCircle2 className="w-4 h-4 shrink-0" />}
              </button>
            ))}
          </div>
        </div>

        {/* Problem Type Quick Selector */}
        <div className="space-y-1.5">
          <label className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
            <Wrench className="w-3.5 h-3.5 text-amber-600" />
            <span>
              {isAr ? "نوع المشكل التقني (اختيار سريع):" : "Type de problème / panne :"}
            </span>
          </label>
          <div className="flex flex-wrap gap-1.5">
            {MDF_COMMON_PROBLEM_TYPES.map((p) => {
              const selected = c.mdfProblemType === p.code;
              return (
                <button
                  key={p.code}
                  type="button"
                  onClick={() => {
                    if (selected) {
                      c.setMdfProblemType("");
                    } else {
                      c.setMdfProblemType(p.code);
                      if (c.mdfStatus === "CONFORME") {
                        c.setMdfStatus("PANNE");
                      }
                    }
                  }}
                  className={`px-2 py-1 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                    selected
                      ? "bg-amber-600 text-white border-amber-600 shadow-2xs"
                      : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-amber-50 hover:border-amber-300"
                  }`}
                >
                  🔧 {isAr ? p.labelAr : p.labelFr}
                </button>
              );
            })}
          </div>
        </div>

        {/* Additional Note & GPS Location Link */}
        <div className="grid grid-cols-1 gap-2">
          <div>
            <label className="text-xs font-semibold text-slate-600 block mb-1">
              {isAr ? "تفاصيل المشكل / ملاحظة إضافية:" : "Détail du problème / Observation :"}
            </label>
            <input
              type="text"
              value={c.mdfNote}
              onChange={(e) => c.setMdfNote(e.target.value)}
              placeholder={
                isAr
                  ? "مثال: RESSORT PORTE، صوت في المحرك، باب الثلاجة..."
                  : "Ex: RESSORT PORTE, Joint de porte usé..."
              }
              className="w-full text-xs p-2 rounded-lg border border-slate-300"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-semibold text-slate-600 flex items-center gap-1">
                <MapPin className="w-3.5 h-3.5 text-emerald-600" />
                <span>{isAr ? "رابط موقع الزبون (GPS Maps):" : "Lien localisation GPS :"}</span>
              </label>
              <button
                type="button"
                onClick={c.handleCaptureMdfGps}
                disabled={c.locatingMdfGps}
                className="px-2 py-0.5 rounded-md bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-300 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
              >
                {c.locatingMdfGps ? (
                  <Loader2 className="w-3 h-3 animate-spin" />
                ) : (
                  <Compass className="w-3 h-3" />
                )}
                <span>{isAr ? "التقاط موقعي الحالي" : "Capturer GPS actuel"}</span>
              </button>
            </div>
            <input
              type="text"
              value={c.mdfGpsLink}
              onChange={(e) => c.setMdfGpsLink(e.target.value)}
              placeholder="https://maps.app.goo.gl/... ou https://www.google.com/maps?q=..."
              className="w-full text-[11px] font-mono p-2 rounded-lg border border-slate-300 bg-slate-50"
              dir="ltr"
            />
          </div>
        </div>

        {/* Responsible WhatsApp Dispatch Banner */}
        <label className="flex items-center justify-between gap-2 p-2.5 rounded-xl border border-emerald-200 bg-emerald-50/70 cursor-pointer">
          <div className="flex items-center gap-2 min-w-0">
            <WhatsAppIcon className="w-4 h-4 text-[#25D366] shrink-0" />
            <div className="min-w-0">
              <div className="text-[11px] font-bold text-emerald-950 truncate">
                {isAr
                  ? "إرسال التقرير إلى واتساب المسؤول (المحدد من نسخة المكتب)"
                  : "Envoyer au WhatsApp du Responsable (configuré sur Desktop)"}
              </div>
              <div className="text-[10px] text-emerald-800 font-mono truncate">
                {c.mdfBootstrap?.responsablePhone
                  ? `${c.mdfBootstrap.responsableNom}: ${c.mdfBootstrap.responsablePhone}`
                  : isAr
                  ? "⚠️ يحدد رقم المسؤول من نسخة المكتب (Outils > Parc Frigos MDF)"
                  : "⚠️ Configurer le N° dans SALGES Desktop (Outils > Parc Frigos MDF)"}
              </div>
            </div>
          </div>
          <input
            type="checkbox"
            checked={c.mdfSendWa}
            onChange={(e) => c.setMdfSendWa(e.target.checked)}
            className="w-4 h-4 rounded text-emerald-600 shrink-0"
          />
        </label>

        <div className="pt-2 flex items-center justify-end gap-2 border-t">
          <button
            type="button"
            disabled={c.submittingMdf}
            onClick={c.handleConfirmMdfAudit}
            className="flex-1 py-2.5 rounded-xl bg-cyan-600 hover:bg-cyan-700 text-white font-bold text-xs shadow-md flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Snowflake className="w-4 h-4" />
            <span>{isAr ? "حفظ تقرير فحص الثلاجة" : "Enregistrer Audit MDF"}</span>
          </button>
          <button
            type="button"
            onClick={() => c.setSelectedClientForMdf(null)}
            className="px-4 py-2.5 rounded-xl bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 font-semibold text-xs cursor-pointer"
          >
            {isAr ? "إلغاء" : "Annuler"}
          </button>
        </div>
      </div>
    </div>
  );
}
