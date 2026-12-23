"use client";

import React, { useRef } from "react";
import {
  MapPin,
  CheckCircle2,
  AlertTriangle,
  Calendar,
  Clock,
  Store,
  ShoppingCart,
  FileCheck,
  ChevronDown,
  Navigation,
  Loader2,
  Phone,
  Edit,
  Snowflake,
  Lock,
  Unlock,
  AlertCircle,
} from "lucide-react";
import WhatsAppIcon from "@/components/common/WhatsAppIcon";
import { formatClosedSince } from "@/lib/client-list-filters";
import { formatWeeklyVisitRate } from "@/lib/client-visit-rate";
import { formatPhone } from "@/lib/utils";
import type { Client } from "@/lib/types/sales";
import type { ClientVisitEvaluation } from "@/lib/visit-scheduler";
import type { PdaAction } from "@/lib/auth/pda-permissions-utils";
import {
  calculateDistanceKm,
  formatDistanceLabel,
  hasValidClientGps,
  isClosedClient,
  type MdfAuditRecord,
} from "@/lib/clients/pos-clients-utils";

export interface ClientCardRowProps {
  client: Client;
  evaluation: ClientVisitEvaluation;
  isAr: boolean;
  todayDate: string;
  userLocation: { lat: number; lng: number } | null;
  isActionsOpen: boolean;
  isCalibratingGps: boolean;
  hasFrigoBreakdown: boolean;
  mdfAudit?: MdfAuditRecord;
  canPerform: (action: PdaAction) => boolean;
  onClientClick: (client: Client) => void;
  onToggleActions: (clientId: string) => void;
  onCloseActions: () => void;
  onCalibrateGps: (e: React.MouseEvent, client: Client) => void;
  onOpenNavigation: (e: React.MouseEvent, client: Client) => void;
  onOpenMdfModal: (e: React.MouseEvent, client: Client) => void;
  onEditClient: (e: React.MouseEvent, client: Client) => void;
  onOpenVisitModal: (e: React.MouseEvent, client: Client) => void;
  onToggleShopStatus: (e: React.MouseEvent, client: Client, nextStatus: "ACTIF" | "FERME") => void;
  onWhatsAppBalance: (e: React.MouseEvent, client: Client) => void;
}

export const ClientCardRow = React.memo(function ClientCardRow({
  client,
  evaluation: ev,
  isAr,
  todayDate,
  userLocation,
  isActionsOpen,
  isCalibratingGps,
  hasFrigoBreakdown,
  mdfAudit,
  canPerform,
  onClientClick,
  onToggleActions,
  onCloseActions,
  onCalibrateGps,
  onOpenNavigation,
  onOpenMdfModal,
  onEditClient,
  onOpenVisitModal,
  onToggleShopStatus,
  onWhatsAppBalance,
}: ClientCardRowProps) {
  const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPressTriggeredRef = useRef(false);

  let accentClass = "border-s-slate-400";
  let cardBorderClass =
    "border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900";
  let statusPill = {
    className:
      "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700",
    label: isAr ? "مجدول" : "Actif",
  };

  const clientIsClosed = isClosedClient(client);
  if (clientIsClosed) {
    accentClass = "border-s-rose-600";
    cardBorderClass =
      "border-rose-200 dark:border-rose-900 bg-rose-50/40 dark:bg-rose-950/20";
    statusPill = {
      className:
        "bg-rose-100 dark:bg-rose-950/70 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800",
      label: isAr ? "مغلق" : "Fermé",
    };
  } else if (ev.isVisitedToday) {
    accentClass = "border-s-emerald-600";
    cardBorderClass =
      "border-emerald-200 dark:border-emerald-900 bg-emerald-50/30 dark:bg-emerald-950/15";
    statusPill = {
      className:
        "bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800",
      label: isAr ? "تمت الزيارة ✓" : "Visité ✓",
    };
  } else if (ev.isOverdue) {
    accentClass = "border-s-red-500";
    cardBorderClass =
      "border-red-200 dark:border-red-900 bg-red-50/30 dark:bg-red-950/15";
    statusPill = {
      className:
        "bg-red-100 dark:bg-red-950/70 text-red-700 dark:text-red-300 border-red-200 dark:border-red-800",
      label: isAr ? "متأخر" : "Retard",
    };
  } else if (ev.isScheduledToday) {
    accentClass = "border-s-amber-500";
    cardBorderClass =
      "border-amber-200 dark:border-amber-900 bg-amber-50/25 dark:bg-amber-950/15";
    statusPill = {
      className:
        "bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800",
      label: isAr ? "اليوم" : "Aujourd'hui",
    };
  }

  const validGps = hasValidClientGps(client);
  const distance =
    userLocation && validGps
      ? calculateDistanceKm(userLocation.lat, userLocation.lng, client.latitude!, client.longitude!)
      : null;

  return (
    <div
      onClick={() => {
        if (longPressTriggeredRef.current) {
          longPressTriggeredRef.current = false;
          return;
        }
        if (isActionsOpen) {
          onCloseActions();
          return;
        }
        onClientClick(client);
      }}
      onPointerDown={() => {
        if (longPressTimerRef.current) clearTimeout(longPressTimerRef.current);
        longPressTriggeredRef.current = false;
        longPressTimerRef.current = setTimeout(() => {
          longPressTriggeredRef.current = true;
          onToggleActions(client.id);
        }, 450);
      }}
      onPointerUp={() => {
        if (longPressTimerRef.current) {
          clearTimeout(longPressTimerRef.current);
          longPressTimerRef.current = null;
        }
      }}
      onPointerLeave={() => {
        if (longPressTimerRef.current) {
          clearTimeout(longPressTimerRef.current);
          longPressTimerRef.current = null;
        }
      }}
      className={`rounded-2xl border border-s-4 ${accentClass} p-3 shadow-2xs flex flex-col gap-2 cursor-pointer active:scale-[0.99] transition ${cardBorderClass}`}
    >
      <div className="flex items-start gap-3">
        {/* Store Avatar Square */}
        <div className="h-12 w-12 shrink-0 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-600 dark:text-slate-300 relative">
          <Store className="h-5 w-5" />
          {ev.isVisitedToday && (
            <div className="absolute -top-1 -end-1 bg-emerald-600 text-white rounded-full p-0.5 shadow-xs">
              <CheckCircle2 className="w-3 h-3" />
            </div>
          )}
          {ev.isOverdue && (
            <div className="absolute -top-1 -end-1 bg-red-600 text-white rounded-full p-0.5 shadow-xs">
              <AlertTriangle className="w-3 h-3" />
            </div>
          )}
        </div>

        {/* Client Info */}
        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex items-center justify-between gap-1.5">
            <div className="flex items-center gap-1.5 min-w-0 flex-1">
              <p className="truncate text-sm font-extrabold text-slate-900 dark:text-slate-100 leading-tight">
                {client.name}
              </p>
              <span className="text-[10px] font-mono font-bold text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 rounded-md shrink-0">
                #{client.code}
              </span>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${statusPill.className}`}
              >
                {statusPill.label}
              </span>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleActions(client.id);
                }}
                className="h-7 w-7 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 flex items-center justify-center cursor-pointer transition"
                title={isAr ? "إجراءات الزبون" : "Actions client"}
                aria-label={isAr ? "إجراءات الزبون" : "Actions client"}
              >
                <ChevronDown
                  className={`w-3.5 h-3.5 transition-transform duration-150 ${
                    isActionsOpen ? "rotate-180" : ""
                  }`}
                />
              </button>
            </div>
          </div>

          {/* Tags below customer name */}
          <div className="flex items-center gap-1 flex-wrap min-w-0">
            {client.fridge_number && (
              <span
                className="inline-flex items-center px-1.5 py-0.5 rounded-md text-[10px] font-mono font-bold bg-sky-50 dark:bg-sky-950/60 text-sky-800 dark:text-sky-300 border border-sky-200 dark:border-sky-800 shrink-0"
                dir="ltr"
              >
                🧊 {client.fridge_number}
              </span>
            )}
            {(hasFrigoBreakdown ||
              (client.notes &&
                (client.notes.includes("ثلاجة") ||
                  client.notes.toLowerCase().includes("frigo")))) && (
              <span
                className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-cyan-50 dark:bg-cyan-950/60 text-cyan-800 dark:text-cyan-300 border border-cyan-200 dark:border-cyan-800 shrink-0"
                title={isAr ? "ثلاجة دانون معطلة في هذا المحل" : "Panne frigo Danone signalée"}
              >
                <Snowflake className="w-2.5 h-2.5 text-cyan-600 dark:text-cyan-400" />
                <span>{isAr ? "ثلاجة عاطلة" : "Frigo HS"}</span>
              </span>
            )}
            {client.weekly_visit_rate != null && client.weekly_visit_rate > 0 && (
              <span
                className="inline-flex items-center gap-1 rounded-full bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 px-2 py-0.5 text-[10px] font-bold text-indigo-700 dark:text-indigo-300"
                title={
                  isAr
                    ? "معدل الزيارات الحقيقية أسبوعياً (من الفواتير والزيارات)"
                    : "Fréquence réelle hebdomadaire (factures & visites)"
                }
              >
                <Calendar className="w-2.5 h-2.5 shrink-0" />
                <span>{formatWeeklyVisitRate(client.weekly_visit_rate, isAr)}</span>
              </span>
            )}
          </div>

          <div className="flex items-center justify-between gap-2 flex-wrap">
            {clientIsClosed ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 dark:bg-rose-950/70 border border-rose-300 dark:border-rose-800 px-2 py-0.5 text-[10px] font-extrabold text-rose-800 dark:text-rose-300">
                <Lock className="w-2.5 h-2.5 shrink-0" />
                <span>{formatClosedSince(client, isAr, todayDate)}</span>
              </span>
            ) : client.last_visit_at ? (
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {isAr ? "زرت منذ" : "Visité il y a"}{" "}
                {Math.max(
                  0,
                  Math.floor((Date.now() - new Date(client.last_visit_at).getTime()) / 86400000)
                )}{" "}
                {isAr ? "يوم" : "jours"}
              </p>
            ) : (
              <span />
            )}
            <div className="flex items-center gap-1 flex-wrap">
              {!validGps && (
                <button
                  type="button"
                  onClick={(e) => onCalibrateGps(e, client)}
                  disabled={isCalibratingGps}
                  className="inline-flex items-center gap-1 rounded-full bg-amber-100 dark:bg-amber-950/70 hover:bg-amber-200 border border-amber-300 dark:border-amber-700 px-2 py-0.5 text-[10px] font-extrabold text-amber-900 dark:text-amber-300 shadow-2xs cursor-pointer transition"
                  title={
                    isAr
                      ? "تنبيه: هذا الزبون بدون موقع GPS — اضغط لتثبيت موقعه الآن"
                      : "Alerte : client sans GPS — cliquez pour enregistrer sa position"
                  }
                >
                  {isCalibratingGps ? (
                    <Loader2 className="w-2.5 h-2.5 animate-spin text-amber-700 shrink-0" />
                  ) : (
                    <AlertTriangle className="w-2.5 h-2.5 text-amber-700 shrink-0" />
                  )}
                  <span>{isAr ? "بدون GPS" : "Sans GPS"}</span>
                </button>
              )}
            </div>
          </div>

          {/* Note Line */}
          {clientIsClosed ? (
            <p
              dir="auto"
              className="inline-flex items-center gap-1 rounded-md bg-rose-100 dark:bg-rose-950/70 border border-rose-200 dark:border-rose-800 px-2 py-0.5 text-[11px] font-bold text-rose-800 dark:text-rose-300 max-w-full truncate"
            >
              <span>👁️</span>
              <span className="truncate">
                {client.notes || (isAr ? "المحل مغلق" : "Magasin fermé")}
              </span>
            </p>
          ) : (
            <p dir="auto" className="truncate text-[13px] text-[#8c7a6b] px-0.5 leading-snug">
              {client.notes || `Code: ${client.code}`}
            </p>
          )}

          {/* Phone & Distance Line */}
          <div className="flex items-center justify-between gap-2 text-[12px] pt-0.5">
            <div className="flex items-center gap-1.5 shrink-0">
              <span className="font-medium text-zinc-800">{formatPhone(client.phone)}</span>
              {client.phone && client.phone !== "0000" && (
                <>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      window.location.href = `tel:${client.phone}`;
                    }}
                    className="text-blue-600 hover:text-blue-700 p-0.5 rounded hover:bg-blue-50 transition cursor-pointer"
                    title={isAr ? "اتصال بالزبون" : "Appeler le client"}
                  >
                    <Phone className="w-3.5 h-3.5 text-blue-600" />
                  </button>
                  <button
                    type="button"
                    onClick={(e) => onWhatsAppBalance(e, client)}
                    className="text-emerald-600 hover:text-emerald-700 p-0.5 rounded hover:bg-emerald-50 transition cursor-pointer"
                    title={
                      isAr
                        ? "مراسلة وتذكير بالرصيد عبر الواتساب"
                        : "Envoyer relevé / solde via WhatsApp"
                    }
                  >
                    <WhatsAppIcon className="w-4 h-4 text-[#25D366]" />
                  </button>
                </>
              )}
            </div>
            <div className="flex items-center gap-2">
              {distance != null && (
                <span className="text-[10px] font-mono font-bold bg-sky-100 text-sky-800 px-1.5 py-0.5 rounded flex items-center gap-0.5">
                  <Navigation className="w-2.5 h-2.5" />
                  <span>{formatDistanceLabel(distance)}</span>
                </span>
              )}
            </div>
          </div>
        </div>
      </div>

      {isActionsOpen && (
        <div className="pt-1.5 border-t border-zinc-200/70 flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <div className="flex items-center gap-1.5">
            {clientIsClosed ? (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded font-bold bg-rose-100 text-rose-800 border border-rose-300">
                <Lock className="w-3 h-3" />
                <span>{isAr ? "محل مغلق نهائياً" : "Magasin fermé"}</span>
              </span>
            ) : ev.isVisitedToday ? (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded font-bold bg-emerald-600 text-white shadow-2xs">
                <CheckCircle2 className="w-3 h-3" />
                <span>{isAr ? "تمت الزيارة اليوم ✓" : "Visité aujourd’hui ✓"}</span>
              </span>
            ) : ev.isOverdue ? (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded font-bold bg-red-600 text-white shadow-2xs animate-pulse">
                <AlertTriangle className="w-3 h-3" />
                <span>
                  {isAr
                    ? `متأخر (${ev.daysSinceLastVisit} يوم)`
                    : `En retard (${ev.daysSinceLastVisit}j)`}
                </span>
              </span>
            ) : ev.isScheduledToday ? (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded font-bold bg-amber-500 text-slate-950 shadow-2xs">
                <Calendar className="w-3 h-3" />
                <span>{isAr ? "مبرمج للزيارة اليوم 📅" : "Prévu aujourd’hui"}</span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded font-medium bg-slate-100 text-slate-600 border border-slate-200">
                <Clock className="w-3 h-3 text-slate-400" />
                <span>
                  {ev.scheduledDaysLabelsAr.length > 0
                    ? isAr
                      ? `الأيام: ${ev.scheduledDaysLabelsAr.join("، ")}`
                      : `Jours: ${ev.scheduledDaysLabelsFr.join(", ")}`
                    : isAr
                    ? "غير مبرمج اليوم"
                    : "Non prévu"}
                </span>
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={(e) => onCalibrateGps(e, client)}
              disabled={isCalibratingGps}
              className={`px-2 py-1 rounded-md text-[11px] font-bold shadow-2xs flex items-center gap-1 cursor-pointer transition ${
                client.latitude && client.longitude
                  ? "bg-emerald-50 text-emerald-800 border border-emerald-300 hover:bg-emerald-100"
                  : "bg-amber-50 text-amber-800 border border-amber-300 hover:bg-amber-100"
              }`}
              title={
                isAr
                  ? "تثبيت أو تصحيح إحداثيات المحل الحالية بـ GPS"
                  : "Calibrer la position GPS actuelle du magasin"
              }
            >
              {isCalibratingGps ? (
                <Loader2 className="w-3 h-3 animate-spin text-emerald-600" />
              ) : (
                <MapPin className="w-3 h-3 text-emerald-600" />
              )}
              <span>
                {client.latitude && client.longitude ? "GPS ✓" : isAr ? "تثبيت GPS" : "Pin GPS"}
              </span>
            </button>

            <button
              type="button"
              onClick={(e) => onOpenNavigation(e, client)}
              className={`px-2 py-1 rounded-md text-[11px] font-bold shadow-2xs flex items-center gap-1 cursor-pointer transition ${
                client.latitude && client.longitude
                  ? "bg-sky-50 text-sky-800 border border-sky-300 hover:bg-sky-100"
                  : "bg-slate-50 text-slate-500 border border-slate-200 hover:bg-slate-100"
              }`}
              title={isAr ? "فتح الخريطة والتوجيه للمحل" : "Itinéraire GPS vers le client"}
            >
              <Navigation className="w-3 h-3 text-sky-600" />
              <span>
                {client.latitude && client.longitude
                  ? isAr
                    ? "توجيه"
                    : "Route"
                  : isAr
                  ? "خريطة"
                  : "Carte"}
              </span>
            </button>

            <button
              type="button"
              onClick={(e) => onOpenMdfModal(e, client)}
              className={`px-2 py-1 rounded-md text-[11px] font-bold shadow-2xs flex items-center gap-1 cursor-pointer transition ${
                mdfAudit?.status === "PANNE"
                  ? "bg-red-100 text-red-800 border border-red-300"
                  : mdfAudit
                  ? "bg-cyan-100 text-cyan-900 border border-cyan-300"
                  : "bg-cyan-50 text-cyan-800 border border-cyan-200 hover:bg-cyan-100"
              }`}
              title={isAr ? "فحص ثلاجة دانون ودرجة الحرارة (MDF)" : "Contrôle Frigo MDF Danone"}
            >
              <Snowflake className="w-3 h-3 text-cyan-600" />
              <span>{mdfAudit ? `${mdfAudit.tempC}°C` : "MDF"}</span>
            </button>

            <button
              type="button"
              onClick={(e) => {
                if (canPerform("modifierClient")) {
                  onEditClient(e, client);
                }
              }}
              disabled={!canPerform("modifierClient")}
              className={`px-2.5 py-1 rounded-md bg-white border border-zinc-300 text-zinc-700 hover:bg-zinc-50 font-bold text-[11px] shadow-2xs flex items-center gap-1 cursor-pointer ${
                !canPerform("modifierClient") ? "opacity-50 cursor-not-allowed" : ""
              }`}
              title={isAr ? "تعديل بيانات الزبون" : "Modifier le client"}
            >
              <Edit className="w-3 h-3 text-[#0059b3]" />
              <span>{isAr ? "تعديل" : "Modifier"}</span>
              {!canPerform("modifierClient") && <AlertCircle className="h-3 w-3 text-rose-500" />}
            </button>

            <button
              type="button"
              onClick={(e) => onOpenVisitModal(e, client)}
              className="px-2.5 py-1 rounded-md bg-white border border-emerald-600 text-emerald-700 hover:bg-emerald-50 font-bold text-[11px] shadow-2xs flex items-center gap-1 cursor-pointer"
              title={isAr ? "تسجيل زيارة للزبون" : "Enregistrer une visite"}
            >
              <FileCheck className="w-3 h-3" />
              <span>{isAr ? "زيارة" : "Visite"}</span>
            </button>

            {clientIsClosed ? (
              <button
                type="button"
                onClick={(e) => onToggleShopStatus(e, client, "ACTIF")}
                className="px-2.5 py-1 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] shadow-2xs flex items-center gap-1 cursor-pointer"
                title={isAr ? "إعادة فتح المحل وإرجاعه للزبناء النشطين" : "Réactiver ce magasin"}
              >
                <Unlock className="w-3 h-3" />
                <span>{isAr ? "إعادة فتح" : "Réactiver"}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onClientClick(client)}
                className="px-4 py-1.5 rounded-md bg-[#0059b3] hover:bg-[#004a99] text-white font-bold text-xs shadow-md flex items-center gap-1 cursor-pointer"
                title={isAr ? "بدء البيع المباشر" : "Vente directe"}
              >
                <ShoppingCart className="w-3.5 h-3.5" />
                <span>{isAr ? "بيع BL" : "Vente"}</span>
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
});

export interface ClientTableRowProps {
  client: Client;
  evaluation: ClientVisitEvaluation;
  isAr: boolean;
  mdfAudit?: MdfAuditRecord;
  onClientClick: (client: Client) => void;
  onOpenMdfModal: (e: React.MouseEvent, client: Client) => void;
  onOpenNavigation: (e: React.MouseEvent, client: Client) => void;
}

export const ClientTableRow = React.memo(function ClientTableRow({
  client,
  evaluation: ev,
  isAr,
  mdfAudit,
  onClientClick,
  onOpenMdfModal,
  onOpenNavigation,
}: ClientTableRowProps) {
  const closed = isClosedClient(client);
  const hasGps = hasValidClientGps(client);

  return (
    <tr
      onClick={() => onClientClick(client)}
      className={`cursor-pointer hover:bg-sky-50/40 ${
        closed ? "bg-rose-50/40" : ev.isVisitedToday ? "bg-emerald-50/30" : ""
      }`}
    >
      <td className="px-2 py-2 max-w-[140px]">
        <p className="font-bold text-zinc-900 truncate">
          <span className="font-mono text-[#0059b3]">#{client.code}</span> {client.name}
        </p>
        <div className="flex items-center gap-1 flex-wrap">
          <span className="text-[10px] text-zinc-500 truncate">{client.sector?.name || "-"}</span>
          {!hasGps && (
            <span className="inline-flex items-center gap-0.5 rounded bg-amber-100 border border-amber-300 px-1 py-0 text-[9px] font-extrabold text-amber-900">
              <AlertTriangle className="h-2.5 w-2.5 text-amber-600" />
              {isAr ? "بدون GPS" : "Sans GPS"}
            </span>
          )}
        </div>
      </td>
      <td className="px-1.5 py-2 text-center whitespace-nowrap">
        {closed ? (
          <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-800">
            {isAr ? "مغلق" : "Fermé"}
          </span>
        ) : ev.isVisitedToday ? (
          <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
            {isAr ? "زار" : "Visité"}
          </span>
        ) : ev.isOverdue ? (
          <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-red-100 text-red-800">
            {isAr ? "متأخر" : "Retard"}
          </span>
        ) : (
          <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-zinc-100 text-zinc-600">
            {isAr ? "نشط" : "Actif"}
          </span>
        )}
      </td>
      <td className="px-1.5 py-2 text-end font-mono font-bold text-zinc-800 whitespace-nowrap">
        {Number(client.balance || 0).toFixed(0)} DH
      </td>
      <td className="px-1.5 py-2 text-center whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
        <div className="inline-flex items-center gap-1">
          <button
            type="button"
            onClick={(e) => onOpenMdfModal(e, client)}
            className={`p-1 rounded-lg border cursor-pointer ${
              mdfAudit?.status === "PANNE"
                ? "bg-red-50 text-red-700 border-red-300"
                : "bg-cyan-50 text-cyan-700 border-cyan-200 hover:bg-cyan-100"
            }`}
            title={isAr ? "فحص ومراقبة ثلاجة دانون" : "Contrôle Frigo MDF Danone"}
          >
            <Snowflake className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={(e) => onOpenNavigation(e, client)}
            className="p-1 rounded-lg bg-sky-50 text-sky-700 border border-sky-200 hover:bg-sky-100 cursor-pointer"
            title="GPS"
          >
            <Navigation className="h-3.5 w-3.5" />
          </button>
        </div>
      </td>
    </tr>
  );
});
