"use client";

import { Suspense, useCallback } from "react";
import { RefreshCw } from "lucide-react";
import type { TruckInventoryItem } from "@/lib/types/inventory";
import {
  formatExpiryBadgeLabel,
  lookupNearestExpiry,
} from "@/lib/fefo-engine";
import PdaHeader, { POS_HEADER_ICON_BTN_CLASS } from "@/components/layout/PdaHeader";
import ViewModeToggle from "@/components/common/ViewModeToggle";
import FastBarcodeScanner from "@/components/common/FastBarcodeScanner";
import QrScanner from "@/components/qr-scanner";
import ActivePromotionsModal from "@/components/promotions/ActivePromotionsModal";
import {
  SaleClientBar,
  SaleClientsView,
  SaleClientVisitModal,
} from "@/components/sales/SaleClientBar";
import { SaleProductCatalog } from "@/components/sales/SaleProductCatalog";
import {
  SaleQuantityModal,
  ExchangeQuantityModal,
} from "@/components/sales/SaleQuantityModal";
import { SaleCheckoutPanel } from "@/components/sales/SaleCheckoutPanel";
import { SaleReceiptModal } from "@/components/sales/SaleReceiptModal";
import { useNewSaleController } from "@/hooks/useNewSaleController";

function VenteClientInner() {
  const c = useNewSaleController();
  const { isAr } = c;

  const renderExpiryBadge = useCallback(
    (item: TruckInventoryItem) => {
      const expiry = lookupNearestExpiry(
        c.nearestExpiryMap,
        item.product.code,
        item.product.ref
      );
      if (!expiry) return null;
      if (expiry.status === "OK" && !c.fefoSortActive) return null;

      const toneClass =
        expiry.status === "EXPIRED"
          ? "bg-rose-600 text-white border-rose-700"
          : expiry.status === "CRITICAL"
          ? "bg-red-100 dark:bg-red-950/70 text-red-800 dark:text-red-300 border-red-300 dark:border-red-700"
          : expiry.status === "WARNING"
          ? "bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300 border-amber-300 dark:border-amber-700"
          : "bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800";

      return (
        <span
          className={`inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[10px] font-bold font-mono leading-none ${toneClass}`}
          title={`DLC: ${expiry.nearestDlcDate}${expiry.lotNumber ? ` · Lot ${expiry.lotNumber}` : ""}`}
        >
          {formatExpiryBadgeLabel(expiry, isAr)}
        </span>
      );
    },
    [c.nearestExpiryMap, c.fefoSortActive, isAr]
  );

  /* Direct / Scan entry guards before rendering the CLI client picker */
  if (c.goCatalog && c.urlClientId && !c.hasSelectedClient) {
    return (
      <div
        dir={isAr ? "rtl" : "ltr"}
        className="flex min-h-screen flex-col bg-[#f3f6fa] dark:bg-[#0b1120]"
      >
        <PdaHeader
          title={isAr ? "بيع مباشر" : "Vente Directe"}
          code="BL"
          backHref="/"
          maxWidthClass="max-w-lg"
        />
        <main className="flex-1 flex flex-col items-center justify-center gap-3 p-4 max-w-lg mx-auto w-full">
          <div className="h-12 w-12 rounded-full border-4 border-sky-500 border-t-transparent animate-spin" />
          <p className="text-sm text-slate-600 dark:text-slate-300">
            {isAr ? "جاري فتح شاشة البيع..." : "Ouverture de l'écran de vente..."}
          </p>
        </main>
      </div>
    );
  }

  if (
    c.scanClient &&
    !c.hasSelectedClient &&
    (c.showClientBarcodeScanner || c.resolvingScan)
  ) {
    return (
      <div
        dir={isAr ? "rtl" : "ltr"}
        className="flex min-h-screen flex-col bg-[#f3f6fa] dark:bg-[#0b1120]"
      >
        <PdaHeader
          title={isAr ? "مسح كود الزبون" : "Scanner le code client"}
          code="BL"
          onBack={() => c.setShowClientBarcodeScanner(false)}
          maxWidthClass="max-w-lg"
        />
        {c.resolvingScan && (
          <div className="flex-1 flex flex-col items-center justify-center gap-3 p-4">
            <div className="h-12 w-12 rounded-full border-4 border-sky-500 border-t-transparent animate-spin" />
            <p className="text-sm text-slate-600 dark:text-slate-300">
              {isAr ? "جاري البحث عن الزبون..." : "Recherche du client..."}
            </p>
          </div>
        )}
        <QrScanner
          open={c.showClientBarcodeScanner}
          onClose={() => c.setShowClientBarcodeScanner(false)}
          onScan={c.handleClientScan}
        />
      </div>
    );
  }

  /* VIEW 1: FULL-SCREEN CLIENT PICKER */
  if (c.view === "clients") {
    return (
      <div
        dir={isAr ? "rtl" : "ltr"}
        className="flex min-h-screen flex-col bg-[#f3f6fa] dark:bg-[#0b1120]"
      >
        <PdaHeader
          title={isAr ? "اختيار الزبون" : "Sélection du Client"}
          subtitle={
            isAr
              ? `${c.clientsList.length} زبون نشط`
              : `${c.clientsList.length} clients actifs`
          }
          code="CLI"
          onBack={() =>
            c.hasSelectedClient ? c.setView("catalog") : c.router.push("/")
          }
          maxWidthClass="max-w-lg"
          actions={
            <div className="flex items-center gap-1.5">
              <ViewModeToggle
                viewMode={c.clientViewMode}
                onToggle={() => c.toggleClientViewMode()}
                isAr={isAr}
              />
              <button
                type="button"
                onClick={c.handleRefreshClients}
                disabled={c.loadingClients}
                className={POS_HEADER_ICON_BTN_CLASS}
                title={isAr ? "تحديث قائمة الزبائن" : "Actualiser liste clients"}
              >
                <RefreshCw
                  className={`h-4 w-4 ${c.loadingClients ? "animate-spin" : ""}`}
                />
              </button>
            </div>
          }
        />

        <SaleClientsView
          filteredClients={c.filteredClients}
          availableSectors={c.availableSectors}
          todayScheduledSectorKeys={c.todayScheduledSectorKeys}
          loadingClients={c.loadingClients}
          clientSearchText={c.clientSearchText}
          onClientSearchChange={c.setClientSearchText}
          selectedSectorFilter={c.selectedSectorFilter}
          onSectorFilterChange={c.setSelectedSectorFilter}
          openSectors={c.openSectors}
          onToggleSector={c.handleToggleSector}
          sortingByGps={c.sortingByGps}
          onSortByGps={c.handleSortByGps}
          clientViewMode={c.clientViewMode}
          isAr={isAr}
          onOpenClientScanner={() => c.setShowClientBarcodeScanner(true)}
          onSelectClient={c.handleSelectClient}
        />

        <QrScanner
          open={c.showClientBarcodeScanner}
          onClose={() => c.setShowClientBarcodeScanner(false)}
          onScan={c.handleClientScan}
        />
      </div>
    );
  }

  /* VIEW 2: CHECKOUT / PANIER */
  if (c.view === "checkout") {
    return (
      <div
        dir={isAr ? "rtl" : "ltr"}
        className="flex min-h-screen flex-col bg-[#f3f6fa] dark:bg-[#0b1120]"
      >
        <PdaHeader
          title={isAr ? "سلة المشتريات" : "Panier & Validation"}
          subtitle={c.hasSelectedClient ? c.client.name : undefined}
          code="BL"
          onBack={() => c.setView("catalog")}
          maxWidthClass="max-w-lg"
        />

        <SaleCheckoutPanel
          client={c.client}
          sellerId={c.seller?.id || ""}
          priceType={c.priceType}
          isAr={isAr}
          cart={c.cart}
          exchangeCart={c.exchangeCart}
          cartTotal={c.cartTotal}
          exchangeTotal={c.exchangeTotal}
          netInvoiceTotal={c.netInvoiceTotal}
          appliedPromos={c.appliedPromos}
          totalSavingsDH={c.totalSavingsDH}
          usedTodayExchangeDH={c.usedTodayExchangeDH}
          dailyExchangeQuotaDH={c.dailyExchangeQuotaDH}
          exchangeQuotaUnlockedBySupervisor={c.exchangeQuotaUnlockedBySupervisor}
          showExchangeQuotaModal={c.showExchangeQuotaModal}
          onShowExchangeQuotaModalChange={c.setShowExchangeQuotaModal}
          exchangeSupervisorPin={c.exchangeSupervisorPin}
          onExchangeSupervisorPinChange={c.setExchangeSupervisorPin}
          exchangeSupervisorPinError={c.exchangeSupervisorPinError}
          onExchangeSupervisorPinErrorChange={c.setExchangeSupervisorPinError}
          onUnlockExchangeQuota={c.handleUnlockExchangeQuota}
          showCheckoutExchangePicker={c.showCheckoutExchangePicker}
          onShowCheckoutExchangePickerChange={c.setShowCheckoutExchangePicker}
          exchangePickerSearch={c.exchangePickerSearch}
          onExchangePickerSearchChange={c.setExchangePickerSearch}
          filteredExchangePickerProducts={c.filteredExchangePickerProducts}
          onOpenExchangePicker={c.handleOpenCheckoutExchangePicker}
          onSelectExchangeItem={c.setSelectedExchangeItem}
          onUpdateCartQty={c.handleUpdateCartQty}
          onRemoveFromCart={c.handleRemoveFromCart}
          onUpdateExchangeQty={c.handleUpdateExchangeQty}
          onRemoveFromExchangeCart={c.handleRemoveFromExchangeCart}
          payment={c.payment}
          setPayment={c.setPayment}
          cashGiven={c.cashGiven}
          setCashGiven={c.setCashGiven}
          creditEvaluation={c.creditEvaluation}
          creditUnlockedBySupervisor={c.creditUnlockedBySupervisor}
          onCreditUnlockedChange={c.setCreditUnlockedBySupervisor}
          showSupervisorModal={c.showSupervisorModal}
          onShowSupervisorModalChange={c.setShowSupervisorModal}
          consigneEmballages={c.consigneEmballages}
          emballageCounts={c.emballageCounts}
          onSetEmballageCount={c.setEmballageCount}
          prevBoxBalance={c.prevBoxBalance}
          netBoxMvt={c.netBoxMvt}
          newCasierBalance={c.newCasierBalance}
          onSaveSignature={c.setClientSignature}
          onClearSignature={() => c.setClientSignature(null)}
          submitting={c.submitting}
          onValidateSale={c.handleValidateSale}
        />

        <ExchangeQuantityModal
          item={c.selectedExchangeItem}
          existingLine={
            c.selectedExchangeItem
              ? c.exchangeCart.find(
                  (l) => l.product.id === c.selectedExchangeItem?.product.id
                )
              : undefined
          }
          priceType={c.priceType}
          reasons={c.exchangeReasons}
          isAr={isAr}
          onClose={() => c.setSelectedExchangeItem(null)}
          onSave={c.handleAddToExchangeCart}
          onRemove={c.handleRemoveFromExchangeCart}
        />

        <SaleReceiptModal
          open={c.showReceipt}
          onOpenChange={c.setShowReceipt}
          invoice={c.lastInvoice}
          isAr={isAr}
        />
      </div>
    );
  }

  /* VIEW 3: VENTE CLIENT CATALOG */
  return (
    <div
      dir={isAr ? "rtl" : "ltr"}
      className="flex h-screen flex-col bg-[#f3f6fa] dark:bg-[#0b1120]"
    >
      <PdaHeader
        title={isAr ? "فاتورة جديدة" : "Nouvelle Facture"}
        subtitle={
          c.hasSelectedClient ? `${c.client.name} (#${c.client.code})` : undefined
        }
        backHref="/"
        maxWidthClass="max-w-lg"
      />
      <div className="max-w-lg mx-auto w-full flex flex-1 flex-col min-h-0 relative">
        <SaleProductCatalog
          clientHeaderSlot={
            <SaleClientBar
              client={c.client}
              hasSelectedClient={c.hasSelectedClient}
              isCreditBlocked={c.creditEvaluation.isBlocked}
              activePromotionsCount={
                c.promotionRules.filter((r) => r.isActive).length
              }
              isAr={isAr}
              onOpenClients={() => c.setView("clients")}
              onOpenVisitModal={() => c.setShowClientEyeModal(true)}
              onNewClient={() => c.router.push("/clients/new")}
              onOpenClientScanner={() => c.setShowClientBarcodeScanner(true)}
              onOpenPromotions={() => c.setShowPromotionsModal(true)}
            />
          }
          catalogMode={c.catalogMode}
          onCatalogModeChange={c.setCatalogMode}
          familyFilter={c.familyFilter}
          onFamilyFilterChange={c.setFamilyFilter}
          showFamDropdown={c.showFamDropdown}
          onToggleFamDropdown={() => c.setShowFamDropdown((v) => !v)}
          onCloseFamDropdown={() => c.setShowFamDropdown(false)}
          families={c.families}
          searchQuery={c.searchQuery}
          onSearchQueryChange={c.setSearchQuery}
          showPrice={c.showPrice}
          onToggleShowPrice={() => c.setShowPrice((v) => !v)}
          viewMode={c.viewMode}
          onCycleViewMode={c.handleCycleViewMode}
          loadingProducts={c.loadingProducts}
          filteredProducts={c.filteredProducts}
          priceType={c.priceType}
          cart={c.cart}
          exchangeCart={c.exchangeCart}
          cartArticles={c.cartArticles}
          exchangeTotal={c.exchangeTotal}
          netInvoiceTotal={c.netInvoiceTotal}
          hasSelectedClient={c.hasSelectedClient}
          isAr={isAr}
          requireSelectedClient={c.requireSelectedClient}
          onGoToClients={() => c.setView("clients")}
          onOpenBarcodeScanner={c.handleOpenBarcodeScanner}
          onSelectItem={c.handleSelectCatalogItem}
          onOpenCheckout={c.handleOpenCheckout}
          fefoSortActive={c.fefoSortActive}
          onToggleFefoSort={c.handleToggleFefoSort}
          fefoUrgentCount={c.fefoUrgentCount}
          renderExpiryBadge={renderExpiryBadge}
        />

        <SaleQuantityModal
          item={c.selectedTruckItem}
          priceType={c.priceType}
          isAr={isAr}
          clientId={c.hasSelectedClient ? c.client.id : null}
          clientCode={c.hasSelectedClient ? c.client.code : null}
          onClose={() => c.setSelectedTruckItem(null)}
          onAddToCart={c.handleAddToCart}
        />

        <ExchangeQuantityModal
          item={c.selectedExchangeItem}
          existingLine={
            c.selectedExchangeItem
              ? c.exchangeCart.find(
                  (l) => l.product.id === c.selectedExchangeItem?.product.id
                )
              : undefined
          }
          priceType={c.priceType}
          reasons={c.exchangeReasons}
          isAr={isAr}
          onClose={() => c.setSelectedExchangeItem(null)}
          onSave={c.handleAddToExchangeCart}
          onRemove={c.handleRemoveFromExchangeCart}
        />

        <SaleClientVisitModal
          open={c.showClientEyeModal}
          onClose={() => c.setShowClientEyeModal(false)}
          onGoToClients={() => c.setView("clients")}
          client={c.client}
          priceType={c.priceType}
          isAr={isAr}
          visitEvaluation={c.visitEvaluation}
          visitTab={c.visitTab}
          onVisitTabChange={c.setVisitTab}
          selectedVisitReason={c.selectedVisitReason}
          onSelectedVisitReasonChange={c.setSelectedVisitReason}
          visitCustomNote={c.visitCustomNote}
          onVisitCustomNoteChange={c.setVisitCustomNote}
          savingVisit={c.savingVisit}
          onConfirmNoSaleVisit={c.handleConfirmNoSaleVisit}
          editFrequency={c.editFrequency}
          onFrequencyChange={c.handleFrequencyChange}
          editVisitDays={c.editVisitDays}
          onToggleVisitDay={c.toggleVisitDay}
          savingSchedule={c.savingSchedule}
          onSaveVisitSchedule={c.handleSaveVisitSchedule}
        />

        <ActivePromotionsModal
          open={c.showPromotionsModal}
          onClose={() => c.setShowPromotionsModal(false)}
          promotions={c.promotionRules}
          isAr={isAr}
        />

        <FastBarcodeScanner
          open={c.showBarcodeScanner}
          onClose={() => c.setShowBarcodeScanner(false)}
          onScan={c.handleBarcodeScanned}
          isAr={isAr}
          recentScanLabel={c.recentScannedLabel}
        />

        <QrScanner
          open={c.showClientBarcodeScanner}
          onClose={() => c.setShowClientBarcodeScanner(false)}
          onScan={c.handleClientScan}
        />

        <SaleReceiptModal
          open={c.showReceipt}
          onOpenChange={c.setShowReceipt}
          invoice={c.lastInvoice}
          isAr={isAr}
        />
      </div>
    </div>
  );
}

export default function VenteClientPage() {
  return (
    <Suspense
      fallback={
        <div className="flex h-screen items-center justify-center bg-[#f3f6fa] dark:bg-[#0b1120]">
          <p className="text-sm text-slate-500 dark:text-slate-400">...</p>
        </div>
      }
    >
      <VenteClientInner />
    </Suspense>
  );
}
