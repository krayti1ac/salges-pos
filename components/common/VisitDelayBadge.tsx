"use client";

import { Clock } from "lucide-react";
import {
  evaluateClientVisitStatus,
  type DayOfWeek,
  type VisitFrequencyCode,
} from "@/lib/visit-scheduler";

export interface VisitDelayClientLike {
  last_visit_at?: string | null;
  dernierVisite?: string | null;
  visit_frequency?: string | null;
  visit_days?: number[] | null;
  notes?: string | null;
  address?: string | null;
  sector?: { name?: string | null } | string | null;
  sectorName?: string | null;
  shop_status?: string | null;
  is_active?: boolean | null;
}

interface VisitDelayBadgeProps {
  client: VisitDelayClientLike;
  isAr: boolean;
  compact?: boolean;
}

export default function VisitDelayBadge({
  client,
  isAr,
  compact = false,
}: VisitDelayBadgeProps) {
  if (client.shop_status === "FERME" || client.is_active === false) {
    return null;
  }

  const sectorName =
    typeof client.sector === "string"
      ? client.sector
      : client.sector?.name || client.sectorName || null;

  const evaluation = evaluateClientVisitStatus({
    lastVisitIso: client.last_visit_at ?? client.dernierVisite ?? null,
    sectorName,
    notesOrAddress: [client.notes, client.address].filter(Boolean).join(" "),
    schedule:
      client.visit_frequency || (Array.isArray(client.visit_days) && client.visit_days.length > 0)
        ? {
            frequency: (client.visit_frequency as VisitFrequencyCode) || undefined,
            customDays: Array.isArray(client.visit_days)
              ? (client.visit_days as DayOfWeek[])
              : undefined,
          }
        : undefined,
  });

  if (!evaluation.isOverdue) {
    return null;
  }

  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-rose-300 dark:border-rose-700/70 font-bold whitespace-nowrap ${
        compact ? "px-1.5 py-0.5 text-[9px]" : "px-2 py-0.5 text-[10px]"
      }`}
      title={isAr ? evaluation.statusLabelAr : evaluation.statusLabelFr}
    >
      <Clock className={compact ? "h-2.5 w-2.5 shrink-0" : "h-3 w-3 shrink-0"} />
      <span>{isAr ? evaluation.statusLabelAr : evaluation.statusLabelFr}</span>
    </span>
  );
}
