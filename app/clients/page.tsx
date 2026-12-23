"use client";

import { Suspense } from "react";
import { Clock, Landmark, Store, AlertCircle } from "lucide-react";
import PdaHeader, { POS_HEADER_PILL_BTN_CLASS } from "@/components/layout/PdaHeader";
import ViewModeToggle from "@/components/common/ViewModeToggle";
import QrScanner from "@/components/qr-scanner";
import { usePosClientsController } from "@/hooks/usePosClientsController";
import { useSeller } from "@/lib/context/SellerContext";
import { useLanguage } from "@/lib/context/LanguageContext";
import { OVERDUE_FRAME_STYLES } from "@/lib/clients/pos-clients-utils";
import { toast } from "sonner";
import {
  ClientsSearchAndKpiBar,
  ClientsVisitTabsBar,
} from "@/components/clients/ClientsSearchAndTabsBar";
import { ClientCardRow, ClientTableRow } from "@/components/clients/ClientCardRow";
import { ClientQuickVisitModal } from "@/components/clients/ClientQuickVisitModal";
import { ClientMdfAuditModal } from "@/components/clients/ClientMdfAuditModal";

function ClientsContent() {
  const c = usePosClientsController();
  const { isAr, counters, filteredList, displaySections } = c;
  const { canPerform } = useSeller();

  return (
    <div
      dir={isAr ? "rtl" : "ltr"}
      className="min-h-screen bg-[#f3f6fa] dark:bg-[#0b1120] text-slate-900 dark:text-slate-100 font-sans flex flex-col justify-between"
    >
      <div className="flex-1 flex flex-col">
        <PdaHeader
          title={isAr ? "قائمة الزبناء" : "Liste des Clients"}
          subtitle={
            isAr
              ? `${counters.activeTotal} زبون نشيط`
              : `${counters.activeTotal} clients actifs`
          }
          backHref="/"
          actions={
            <>
              <ViewModeToggle
                viewMode={c.viewMode}
                onToggle={() => c.toggleViewMode()}
                isAr={isAr}
              />
              {canPerform("ajClient") ? (
                <button
                  type="button"
                  onClick={() => c.router.push("/clients/new")}
                  className={POS_HEADER_PILL_BTN_CLASS}
                >
                  + {isAr ? "جديد" : "Nouveau"}
                </button>
              ) : (
                <button
                  type="button"
                  disabled
                  className={`${POS_HEADER_PILL_BTN_CLASS} opacity-50 cursor-not-allowed`}
                  title={isAr ? "ليس لديك صلاحية إضافة زبون" : "Pas de permission pour ajouter un client"}
                >
                  + {isAr ? "جديد" : "Nouveau"}
                  <AlertCircle className="h-3 w-3 ml-1" />
                </button>
              )}
            </>
          }
          bottomBar={
            <ClientsVisitTabsBar
              activeFilter={c.activeFilter}
              setActiveFilter={c.setActiveFilter}
              counters={counters}
              isAr={isAr}
            />
          }
        />

        {/* Client Cards / Table List */}
        <div className="flex-1 overflow-y-auto px-3 pt-2.5 pb-6 space-y-2.5 max-w-lg mx-auto w-full">
          <ClientsSearchAndKpiBar c={c} />

          {c.loading ? (
            <div className="py-12 text-center text-sm text-zinc-500 flex flex-col items-center gap-2">
              <Clock className="w-6 h-6 animate-spin text-sky-600" />
              <span>{isAr ? "جاري تحميل وتحديث الزيارات..." : "Chargement des clients..."}</span>
            </div>
          ) : filteredList.length === 0 ? (
            <div className="py-12 text-center text-sm text-zinc-500 bg-white rounded-xl p-6 border border-zinc-200">
              <Store className="w-8 h-8 text-zinc-300 mx-auto mb-2" />
              <p className="font-semibold text-zinc-700">
                {isAr ? "لا توجد نتائج مطابقة" : "Aucun client trouvé"}
              </p>
              <p className="text-xs text-zinc-400 mt-1">
                {c.activeFilter === "CLOSED"
                  ? isAr
                    ? "لا يوجد أي محل مغلق أو مسجل بدون بيع حالياً."
                    : "Aucun magasin fermé ou sans vente actuellement."
                  : c.activeFilter === "OVERDUE_WEEK"
                  ? isAr
                    ? "ممتاز! لا يوجد أي زبون متأخر منذ أكثر من 3 أيام."
                    : "Aucun client non visité depuis plus de 3 jours."
                  : c.activeFilter === "WEEK_UNSCHEDULED"
                  ? isAr
                    ? "لا يوجد زبناء غير مبرمجين اليوم وتمت زيارتهم خلال هذا الأسبوع."
                    : "Aucun client non programmé aujourd'hui visité cette semaine."
                  : c.activeFilter === "TODAY"
                  ? isAr
                    ? "لا توجد زيارات متبقية مبرمجة لليوم."
                    : "Toutes les visites du jour sont traitées."
                  : isAr
                  ? "لا يوجد زبناء تمت زيارتهم اليوم بعد."
                  : "Aucun client visité aujourd'hui."}
              </p>
            </div>
          ) : c.viewMode === "table" ? (
            <div className="bg-white rounded-2xl border border-zinc-200 shadow-2xs overflow-x-auto">
              <table className="w-full min-w-0 border-collapse text-xs">
                <thead>
                  <tr className="bg-zinc-50 border-b border-zinc-200">
                    <th className="px-2 py-2 text-start text-[10px] font-bold text-zinc-500 uppercase">
                      {isAr ? "الزبون / السكتور" : "Client / Secteur"}
                    </th>
                    <th className="px-1.5 py-2 text-center text-[10px] font-bold text-zinc-500 uppercase">
                      {isAr ? "الحالة" : "Statut"}
                    </th>
                    <th className="px-1.5 py-2 text-end text-[10px] font-bold text-zinc-500 uppercase">
                      {isAr ? "الرصيد" : "Solde"}
                    </th>
                    <th className="px-1.5 py-2 text-center text-[10px] font-bold text-zinc-500 uppercase">
                      {isAr ? "إجراء" : "Act."}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {filteredList.map(({ client, eval: ev }) => (
                    <ClientTableRow
                      key={client.id}
                      client={client}
                      evaluation={ev}
                      isAr={isAr}
                      mdfAudit={c.mdfAuditMap[client.id]}
                      onClientClick={c.handleClientClick}
                      onOpenMdfModal={c.handleOpenMdfModal}
                      onOpenNavigation={c.openGpsNavigation}
                    />
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="space-y-2">
              {displaySections.map(
                ({ key: groupKey, title: groupTitle, isDurationGroup, durationKey, items }) => {
                  const durStyle = durationKey ? OVERDUE_FRAME_STYLES[durationKey] : null;
                  return (
                    <section
                      key={groupKey}
                      className={`rounded-2xl border-2 p-2 space-y-2 shadow-2xs ${
                        durStyle ? durStyle.section : "border-zinc-300/85 bg-white/70"
                      }`}
                    >
                      <div className="px-1.5 pb-1 border-b border-zinc-200/80 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                          {isDurationGroup ? (
                            <Clock
                              className={`w-3.5 h-3.5 shrink-0 ${
                                durStyle ? durStyle.icon : "text-red-600"
                              }`}
                            />
                          ) : (
                            <Landmark className="w-3.5 h-3.5 text-[#e66712] shrink-0" />
                          )}
                          <span
                            className={`text-xs font-extrabold truncate ${
                              durStyle ? durStyle.title : "text-[#5b4a3b]"
                            }`}
                          >
                            {groupTitle}
                          </span>
                        </div>
                        <span
                          className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded-full border shrink-0 ${
                            durStyle
                              ? durStyle.badge
                              : "text-zinc-600 bg-zinc-100 border-zinc-200"
                          }`}
                        >
                          {items.length} {isAr ? "زبون" : "clients"}
                        </span>
                      </div>

                      <div className="space-y-1.5">
                        {items.map(({ client, eval: ev }) => (
                          <ClientCardRow
                            key={client.id}
                            client={client}
                            evaluation={ev}
                            isAr={isAr}
                            todayDate={c.todayDate}
                            userLocation={c.userLocation}
                            isActionsOpen={c.revealedActionsClientId === client.id}
                            isCalibratingGps={c.calibratingClientId === client.id}
                            hasFrigoBreakdown={c.frigoBreakdownCodes.has(String(client.code))}
                            mdfAudit={c.mdfAuditMap[client.id]}
                            canPerform={canPerform}
                            onClientClick={c.handleClientClick}
                            onToggleActions={c.handleToggleActions}
                            onCloseActions={c.handleCloseActions}
                            onCalibrateGps={c.handleCalibrateClientGps}
                            onOpenNavigation={c.openGpsNavigation}
                            onOpenMdfModal={c.handleOpenMdfModal}
                            onEditClient={c.handleEditClient}
                            onOpenVisitModal={c.handleOpenVisitModal}
                            onToggleShopStatus={c.handleToggleShopStatusFromPos}
                            onWhatsAppBalance={c.handleWhatsAppBalance}
                          />
                        ))}
                      </div>
                    </section>
                  );
                }
              )}
            </div>
          )}
        </div>
      </div>

      <ClientQuickVisitModal c={c} />
      <ClientMdfAuditModal c={c} />

      <QrScanner
        open={c.showQrScanner}
        onClose={() => c.setShowQrScanner(false)}
        onScan={c.handleScan}
      />
    </div>
  );
}

export default function ClientsPage() {
  return (
    <Suspense fallback={<div className="p-4 text-center text-xs text-zinc-500">...</div>}>
      <ClientsContent />
    </Suspense>
  );
}
