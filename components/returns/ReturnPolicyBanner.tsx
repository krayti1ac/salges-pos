"use client";

import { AlertTriangle, ShieldCheck, Unlock } from "lucide-react";
import { useLanguage } from "@/lib/context/LanguageContext";
import { formatAmount } from "@/lib/utils";
import type { ReturnEvaluationResult } from "@/lib/return-policy";

interface ReturnPolicyBannerProps {
  evaluation: ReturnEvaluationResult;
  compact?: boolean;
}

export default function ReturnPolicyBanner({
  evaluation,
  compact = false,
}: ReturnPolicyBannerProps) {
  const { language } = useLanguage();
  const isAr = language === "ar";
  const { metrics, allowed, violations } = evaluation;

  const ratioExceeded =
    metrics.clientMaxRatioPct > 0 &&
    metrics.clientProjectedRatioPct > metrics.clientMaxRatioPct;
  const monthlyExceeded =
    metrics.clientMonthlyCapDH > 0 &&
    metrics.clientProjectedMonthlyReturnsDH > metrics.clientMonthlyCapDH;
  const sellerExceeded =
    metrics.sellerDailyCapDH > 0 &&
    metrics.sellerProjectedDailyReturnsDH > metrics.sellerDailyCapDH;

  return (
    <div
      dir={isAr ? "rtl" : "ltr"}
      className={`rounded-2xl border p-3 text-xs space-y-2 shadow-2xs ${
        !allowed
          ? "border-rose-300 bg-rose-50/90 text-rose-900"
          : metrics.globalOverrideActive
          ? "border-amber-300 bg-amber-50/80 text-amber-900"
          : "border-sky-200 bg-white text-zinc-700"
      }`}
    >
      {/* Header / Global Derogation Badge */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-1.5 font-extrabold">
          {!allowed ? (
            <AlertTriangle className="h-4 w-4 text-rose-600 shrink-0" />
          ) : metrics.globalOverrideActive ? (
            <Unlock className="h-4 w-4 text-amber-600 shrink-0" />
          ) : (
            <ShieldCheck className="h-4 w-4 text-emerald-600 shrink-0" />
          )}
          <span>
            {isAr ? "ضوابط المرتجعات الفورية" : "Contrôle Politique Retours"}
          </span>
        </div>

        {metrics.globalOverrideActive && (
          <span className="rounded-full bg-amber-600 px-2 py-0.5 text-[10px] font-extrabold text-white">
            {isAr ? "🔓 استثناء عام مفعل" : "🔓 Dérogation globale active"}
          </span>
        )}
      </div>

      {/* 3 Key Metrics */}
      <div className={`grid ${compact ? "grid-cols-3 gap-1.5" : "grid-cols-3 gap-2"}`}>
        <div
          className={`rounded-xl border px-2 py-1.5 ${
            ratioExceeded
              ? "border-rose-300 bg-rose-100/70"
              : "border-zinc-200 bg-zinc-50"
          }`}
        >
          <p className="text-[10px] text-zinc-500 font-semibold truncate">
            {isAr ? "نسبة الزبون" : "Ratio Client"}
          </p>
          <p
            className={`font-mono text-[11px] font-extrabold ${
              ratioExceeded ? "text-rose-700" : "text-zinc-900"
            }`}
          >
            {metrics.clientProjectedRatioPct.toFixed(1)}% / {metrics.clientMaxRatioPct}%
          </p>
        </div>

        <div
          className={`rounded-xl border px-2 py-1.5 ${
            monthlyExceeded
              ? "border-rose-300 bg-rose-100/70"
              : "border-zinc-200 bg-zinc-50"
          }`}
        >
          <p className="text-[10px] text-zinc-500 font-semibold truncate">
            {isAr ? "سقف الشهر" : "Cumul Mois"}
          </p>
          <p
            className={`font-mono text-[11px] font-extrabold ${
              monthlyExceeded ? "text-rose-700" : "text-zinc-900"
            }`}
          >
            {formatAmount(metrics.clientProjectedMonthlyReturnsDH)} /{" "}
            {formatAmount(metrics.clientMonthlyCapDH)}
          </p>
        </div>

        <div
          className={`rounded-xl border px-2 py-1.5 ${
            sellerExceeded
              ? "border-rose-300 bg-rose-100/70"
              : "border-zinc-200 bg-zinc-50"
          }`}
        >
          <p className="text-[10px] text-zinc-500 font-semibold truncate">
            {isAr ? "سقف البائع/يوم" : "Plafond/Jour"}
          </p>
          <p
            className={`font-mono text-[11px] font-extrabold ${
              sellerExceeded ? "text-rose-700" : "text-zinc-900"
            }`}
          >
            {formatAmount(metrics.sellerProjectedDailyReturnsDH)} /{" "}
            {formatAmount(metrics.sellerDailyCapDH)}
          </p>
        </div>
      </div>

      {/* Violations */}
      {!allowed && violations.length > 0 && (
        <div className="space-y-1 border-t border-rose-200 pt-1.5">
          {violations.map((v, idx) => (
            <p key={idx} className="text-[11px] font-bold text-rose-700 leading-snug">
              • {isAr ? v.messageAr : v.messageFr}
            </p>
          ))}
        </div>
      )}
    </div>
  );
}
