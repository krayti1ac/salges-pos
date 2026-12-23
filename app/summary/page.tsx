"use client"

import { useEffect, useState, useMemo, useCallback } from "react"
import { Printer, RefreshCw, DollarSign, AlertCircle, CheckCircle2, PackageCheck, Coins, Boxes, Trophy, Target, Calculator } from "lucide-react"
import PdaHeader, { POS_HEADER_ICON_BTN_CLASS } from "@/components/layout/PdaHeader"
import { useLanguage } from "@/lib/context/LanguageContext"
import { useSeller } from "@/lib/context/SellerContext"
import { getSalesHistory } from "@/lib/actions/sales"
import { getExpenses, submitPosDailyClosure } from "@/lib/actions/operations"
import { getAllSyncQueueItems, getAllCollections } from "@/lib/offline/db"
import { formatAmount } from "@/lib/utils"
import {
  computeSellerClotureSummary,
  type ClotureSnapshotOutput,
} from "@/lib/summary/cloture-summary-utils"
import {
  saveClotureSnapshotLocally,
  syncClotureSnapshotToServer,
  markClotureSynced,
} from "@/lib/summary/cloture-storage"
import {
  generateClotureZTicketText,
  printClotureZTicketViaBluetooth,
  openClotureZTicketPrintWindow,
  type ClotureZTicketData,
} from "@/lib/print/thermalPrinter"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog"
import ThermalReceipt from "@/components/print/ThermalReceipt"
import RecordDateBar from "@/components/common/RecordDateBar"
import BilletageModal from "@/components/summary/BilletageModal"
import type { Sale, Expense } from "@/lib/types/sales"
import type { ThermalReceiptItem } from "@/lib/print/thermalPrinter"

interface ItemSummary {
  code: string
  designation: string
  quantity: number
  total: number
}

interface SummaryData {
  date: string
  directSalesTotal: number
  cashCollected: number
  cheques: number
  creditsGranted: number
  dailyExpenses: number
  netCashToDeliver: number
  totalArticles: number
  saleCount: number
  totalBoxesDelivered: number
  totalBoxesReturned: number
  netCasiersMvt: number
  recouvrementsTotal: number
  exchangesTotalDH: number
  noSaleVisitsCount: number
  hitRatePct: number
  ecartStockDH: number
  dechargementValidated: boolean
  distanceKm: number
  consumptionPer100Km: number
  itemsSummary: ItemSummary[]
}

const StatCard = ({
  label,
  value,
  color = "default",
  subtext,
}: {
  label: string
  value: string
  color?: "default" | "green" | "blue" | "purple" | "red" | "amber"
  subtext?: string
}) => {
  const colorClasses = {
    default: "bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100",
    green: "bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300",
    blue: "bg-blue-50 dark:bg-blue-950/40 border-blue-200 dark:border-blue-800 text-blue-800 dark:text-blue-300",
    purple: "bg-purple-50 dark:bg-purple-950/40 border-purple-200 dark:border-purple-800 text-purple-800 dark:text-purple-300",
    red: "bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-300",
    amber: "bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300",
  }

  return (
    <div className={`rounded-xl border p-3.5 shadow-sm transition-all ${colorClasses[color]}`}>
      <p className="text-xs font-medium text-zinc-500">{label}</p>
      <p className="mt-1 text-lg font-bold font-mono tracking-tight">{value}</p>
      {subtext && <p className="mt-0.5 text-[11px] text-zinc-400">{subtext}</p>}
    </div>
  )
}

export default function SummaryPage() {
  const { language } = useLanguage()
  const isAr = language === "ar"
  const { seller, agency, isAuthenticated, shouldHideRevenue } = useSeller()

  const [date, setDate] = useState(() => new Date().toISOString().split("T")[0])
  const [loading, setLoading] = useState(true)
  const [sales, setSales] = useState<Sale[]>([])
  const [offlineItems, setOfflineItems] = useState<any[]>([])
  const [expenses, setExpenses] = useState<Expense[]>([])
  const [showReceipt, setShowReceipt] = useState(false)
  const [cashInHand, setCashInHand] = useState<string>("")
  const [showBilletageModal, setShowBilletageModal] = useState(false)
  const [dailyTargetDH, setDailyTargetDH] = useState<number>(12000)
  const [mounted, setMounted] = useState(false)
  const [cloture, setCloture] = useState<ClotureSnapshotOutput | null>(null)
  const [clotureCalculating, setClotureCalculating] = useState(false)
  const [showCloseDialog, setShowCloseDialog] = useState(false)
  const [printZTicketOnClose, setPrintZTicketOnClose] = useState(false)
  const [closing, setClosing] = useState(false)

  useEffect(() => {
    setMounted(true)
    try {
      const savedTarget = localStorage.getItem("salges_seller_daily_target_dh")
      if (savedTarget && Number(savedTarget) > 0) {
        setDailyTargetDH(Number(savedTarget))
      }
    } catch {}
  }, [])

  const fetchData = useCallback(async () => {
    setLoading(true)
    try {
      const [salesData, expensesData, offlineQueue] = await Promise.all([
        getSalesHistory(date, date).catch(() => []),
        getExpenses().catch(() => []),
        getAllSyncQueueItems().catch(() => []),
      ])

      setSales((salesData as unknown as Sale[]) || [])
      setExpenses((expensesData as Expense[]) || [])
      setOfflineItems(offlineQueue || [])
    } catch {
      console.error("Failed to load summary data")
    } finally {
      setLoading(false)
    }
  }, [date])

  useEffect(() => {
    void fetchData()
  }, [fetchData])

  const summary = useMemo<SummaryData>(() => {
    const dayStart = `${date}T00:00:00`
    const dayEnd = `${date}T23:59:59`

    // 1. Online sales for this day
    const dayOnlineSales = sales.filter(
      (s) => s.createdAt >= dayStart && s.createdAt <= dayEnd
    )

    // 2. Offline sales for this day (deduplicating if invoice number matches)
    const onlineInvoiceNums = new Set(dayOnlineSales.map((s) => s.invoiceNumber))
    const dayOfflineSales = offlineItems.filter((item) => {
      const itemDate = (item.created_at || "").slice(0, 10)
      if (itemDate !== date) return false
      if (item.temporary_invoice_number && onlineInvoiceNums.has(item.temporary_invoice_number)) {
        return false
      }
      return true
    })

    // Combine totals
    const onlineTotal = dayOnlineSales.reduce((sum, s) => sum + (s.total || 0), 0)
    const offlineTotal = dayOfflineSales.reduce((sum, s) => sum + (s.total || 0), 0)
    const directSalesTotal = onlineTotal + offlineTotal
    const saleCount = dayOnlineSales.length + dayOfflineSales.length

    // Recouvrements (Quittances Caisse), Exchanges, Visits, Déchargement & Odometer for this day
    let recouvrementsCash = 0
    let recouvrementsCheques = 0
    let exchangesTotalDH = 0
    let noSaleVisitsCount = 0
    let ecartStockDH = 0
    let dechargementValidated = false
    let distanceKm = 0
    let consumptionPer100Km = 0
    let localExpensesTotal = 0
    if (typeof window !== "undefined") {
      try {
        const rawQuit = localStorage.getItem("salges_caisse_quittances_v1")
        if (rawQuit) {
          const parsedQuit = JSON.parse(rawQuit)
          if (Array.isArray(parsedQuit)) {
            for (const q of parsedQuit) {
              if (String(q.createdAt || "").slice(0, 10) === date) {
                if (q.paymentMethod === "CHEQ/EFF") {
                  recouvrementsCheques += Number(q.paidAmount) || 0
                } else {
                  recouvrementsCash += Number(q.paidAmount) || 0
                }
              }
            }
          }
        }
        const rawExch = localStorage.getItem("salges_daily_exchanges_v1")
        if (rawExch) {
          const parsedExch = JSON.parse(rawExch)
          if (Array.isArray(parsedExch)) {
            for (const ex of parsedExch) {
              if (ex.dateKey === date) {
                exchangesTotalDH += Number(ex.valueDH) || 0
              }
            }
          }
        }
        const rawVisits = localStorage.getItem("salges_daily_visits_log_v1")
        if (rawVisits) {
          const parsedVisits = JSON.parse(rawVisits)
          if (Array.isArray(parsedVisits)) {
            noSaleVisitsCount = parsedVisits.filter((v) => v.date === date).length
          }
        }
        const rawDech = localStorage.getItem("salges_inventory_dechargement_v1")
        if (rawDech) {
          const parsedDech = JSON.parse(rawDech)
          if (parsedDech && parsedDech.date === date) {
            ecartStockDH = Number(parsedDech.ecartValueDH) || 0
            dechargementValidated = Boolean(parsedDech.validated)
          }
        }
        const rawOdo = localStorage.getItem("salges_truck_odometer_v1")
        if (rawOdo) {
          const parsedOdo = JSON.parse(rawOdo)
          if (parsedOdo && parsedOdo.date === date) {
            distanceKm = Number(parsedOdo.distanceKm) || 0
            consumptionPer100Km = Number(parsedOdo.consumptionPer100Km) || 0
          }
        }
        const rawLocalExp = localStorage.getItem("salges_daily_expenses_v1")
        if (rawLocalExp) {
          const parsedLocalExp = JSON.parse(rawLocalExp)
          if (Array.isArray(parsedLocalExp)) {
            const remoteIds = new Set(expenses.map((e) => e.id))
            for (const le of parsedLocalExp) {
              if ((le.date || "").slice(0, 10) === date && !remoteIds.has(le.id)) {
                localExpensesTotal += Number(le.amount) || 0
              }
            }
          }
        }
      } catch {}
    }
    const totalVisitsToday = saleCount + noSaleVisitsCount
    const hitRatePct = totalVisitsToday > 0 ? Math.min(100, Math.round((saleCount / totalVisitsToday) * 100)) : 0

    // Cash (Direct Sales + Debt Collections)
    const onlineCash = dayOnlineSales
      .filter((s) => s.paymentMethod === "ESPECE" || s.paymentMethod === "cash")
      .reduce((sum, s) => sum + (s.regAmount || 0), 0)
    const offlineCash = dayOfflineSales
      .filter((s) => s.payment_method === "ESPECE" || s.payment_method === "cash")
      .reduce((sum, s) => sum + (s.reg_amount || 0), 0)
    const cashCollected = onlineCash + offlineCash + recouvrementsCash

    // Cheques (Direct Sales + Debt Collections)
    const onlineCheques = dayOnlineSales
      .filter((s) => s.paymentMethod === "CHEQ/EFF" || s.paymentMethod === "cheque")
      .reduce((sum, s) => sum + (s.regAmount || 0), 0)
    const offlineCheques = dayOfflineSales
      .filter((s) => s.payment_method === "CHEQ/EFF" || s.payment_method === "cheque")
      .reduce((sum, s) => sum + (s.reg_amount || 0), 0)
    const cheques = onlineCheques + offlineCheques + recouvrementsCheques
    const recouvrementsTotal = recouvrementsCash + recouvrementsCheques

    // Credits
    const onlineCredits = dayOnlineSales
      .filter((s) => s.paymentMethod === "CREDIT" || s.paymentMethod === "credit")
      .reduce((sum, s) => sum + (s.total || 0), 0)
    const offlineCredits = dayOfflineSales
      .filter((s) => s.payment_method === "CREDIT" || s.payment_method === "credit")
      .reduce((sum, s) => sum + (s.total || 0), 0)
    const creditsGranted = onlineCredits + offlineCredits

    // Expenses (Remote + Offline Local Expenses)
    const dailyExpenses =
      expenses
        .filter((e) => (e.date || "").slice(0, 10) === date)
        .reduce((sum, e) => sum + (Number(e.amount) || 0), 0) + localExpensesTotal

    const netCashToDeliver = cashCollected - dailyExpenses

    // Aggregate items sold from offline sales
    const itemMap = new Map<string, ItemSummary>()
    for (const sale of dayOfflineSales) {
      if (Array.isArray(sale.items)) {
        for (const it of sale.items) {
          const code = it.productCode || it.productId || "ART"
          const des = it.designation || `Article ${code}`
          const prev = itemMap.get(code) || { code, designation: des, quantity: 0, total: 0 }
          prev.quantity += Number(it.quantity) || 0
          prev.total += Number(it.totalLine) || 0
          itemMap.set(code, prev)
        }
      }
    }

    const itemsSummary = Array.from(itemMap.values())
    const totalArticles = itemsSummary.reduce((sum, it) => sum + it.quantity, 0) || saleCount

    // Casiers (Emballages) calculation
    const onlineBoxesDelivered = dayOnlineSales.reduce((sum, s) => sum + (Number((s as any).casiers_delivered || (s as any).casiersDelivered || 0)), 0)
    const offlineBoxesDelivered = dayOfflineSales.reduce((sum, s) => sum + (Number((s as any).casiers_delivered || (s as any).casiersDelivered || 0)), 0)
    const totalBoxesDelivered = onlineBoxesDelivered + offlineBoxesDelivered

    const onlineBoxesReturned = dayOnlineSales.reduce((sum, s) => sum + (Number((s as any).casiers_returned || (s as any).casiersReturned || 0)), 0)
    const offlineBoxesReturned = dayOfflineSales.reduce((sum, s) => sum + (Number((s as any).casiers_returned || (s as any).casiersReturned || 0)), 0)
    const totalBoxesReturned = onlineBoxesReturned + offlineBoxesReturned
    const netCasiersMvt = totalBoxesDelivered - totalBoxesReturned

    return {
      date,
      directSalesTotal,
      cashCollected,
      cheques,
      creditsGranted,
      recouvrementsTotal,
      exchangesTotalDH,
      noSaleVisitsCount,
      hitRatePct,
      ecartStockDH,
      dechargementValidated,
      distanceKm,
      consumptionPer100Km,
      dailyExpenses,
      netCashToDeliver,
      totalArticles,
      saleCount,
      totalBoxesDelivered,
      totalBoxesReturned,
      netCasiersMvt,
      itemsSummary,
    }
  }, [sales, offlineItems, expenses, date])

  if (!isAuthenticated) {
    return <div className="flex h-screen items-center justify-center" />;
  }

  // Discrepancy calculation (الفارق بين السيولة الفعلية والصافي المطلوب)
  const actualCash = parseFloat(cashInHand)
  const hasCashInput = !isNaN(actualCash)
  const discrepancy = hasCashInput ? actualCash - summary.netCashToDeliver : 0

  // Clôture base input (8 unified lines) rebuilt from current sales/expenses/offline state
  const clotureBaseInput = useMemo(() => {
    const dayStart = `${date}T00:00:00`
    const dayEnd = `${date}T23:59:59`

    const dayOnlineSales = sales.filter(
      (s) => s.createdAt >= dayStart && s.createdAt <= dayEnd
    )
    const onlineInvoiceNums = new Set(dayOnlineSales.map((s) => s.invoiceNumber))
    const dayOfflineSales = offlineItems.filter((item) => {
      const itemDate = (item.created_at || "").slice(0, 10)
      if (itemDate !== date) return false
      if (item.temporary_invoice_number && onlineInvoiceNums.has(item.temporary_invoice_number)) {
        return false
      }
      return true
    })

    const salesLines = [...dayOnlineSales, ...dayOfflineSales].map((s) => ({
      id: String(s.id || s.sale_id || s.invoiceNumber),
      total: Number(s.total || 0),
      grossTotal: Number((s as any).gross_total ?? (s.total || 0)),
      discount: Number((s as any).discount ?? 0),
      exchangeTotal: Number((s as any).exchange_total ?? 0),
      paymentMethod: (s.paymentMethod || s.payment_method || "ESPECE") as
        | "ESPECE"
        | "CHEQ/EFF"
        | "CREDIT",
      regAmount: Number(s.regAmount || s.reg_amount || 0),
    }))

    let recouvrementsCash = 0
    let recouvrementsCheques = 0
    if (typeof window !== "undefined") {
      try {
        const rawQuit = localStorage.getItem("salges_caisse_quittances_v1")
        if (rawQuit) {
          const parsedQuit = JSON.parse(rawQuit)
          if (Array.isArray(parsedQuit)) {
            for (const q of parsedQuit) {
              if (String(q.createdAt || "").slice(0, 10) === date) {
                if (q.paymentMethod === "CHEQ/EFF") {
                  recouvrementsCheques += Number(q.paidAmount) || 0
                } else {
                  recouvrementsCash += Number(q.paidAmount) || 0
                }
              }
            }
          }
        }
      } catch {}
    }
    const collections = [] as { amount: number; paymentMethod: "ESPECE" | "CHEQ/EFF" }[]
    if (recouvrementsCash > 0) {
      collections.push({ amount: recouvrementsCash, paymentMethod: "ESPECE" })
    }
    if (recouvrementsCheques > 0) {
      collections.push({ amount: recouvrementsCheques, paymentMethod: "CHEQ/EFF" })
    }

    const expenseLines = expenses
      .filter((e) => (e.date || "").slice(0, 10) === date)
      .map((e) => ({ amount: Number(e.amount || 0) }))
    let localExpensesTotal = 0
    if (typeof window !== "undefined") {
      try {
        const rawLocalExp = localStorage.getItem("salges_daily_expenses_v1")
        if (rawLocalExp) {
          const parsedLocalExp = JSON.parse(rawLocalExp)
          if (Array.isArray(parsedLocalExp)) {
            const remoteIds = new Set(expenses.map((e) => e.id))
            for (const le of parsedLocalExp) {
              if ((le.date || "").slice(0, 10) === date && !remoteIds.has(le.id)) {
                localExpensesTotal += Number(le.amount) || 0
              }
            }
          }
        }
      } catch {}
    }
    if (localExpensesTotal > 0) {
      expenseLines.push({ amount: localExpensesTotal })
    }

    return {
      date,
      sales: salesLines,
      collections,
      expenses: expenseLines,
      offlineSalesCount: dayOfflineSales.length,
      offlineCollectionsCount: 0,
      hideRevenue: shouldHideRevenue(),
    }
  }, [sales, offlineItems, expenses, date, shouldHideRevenue])

  const handleCalculateCloture = async () => {
    setClotureCalculating(true)
    try {
      const [queueItems, allCollections] = await Promise.all([
        getAllSyncQueueItems().catch(() => [] as any[]),
        getAllCollections().catch(() => [] as any[]),
      ])
      const todayOfflineSales = queueItems.filter(
        (item) => (item.created_at || "").slice(0, 10) === date && item.status !== "completed"
      )
      const todayOfflineCollections = allCollections.filter(
        (item) => (item.created_at || "").slice(0, 10) === date && item.status !== "completed"
      )

      const input = {
        ...clotureBaseInput,
        offlineSalesCount: todayOfflineSales.length,
        offlineCollectionsCount: todayOfflineCollections.length,
        resultat: parseFloat(cashInHand) || 0,
      }
      setCloture(computeSellerClotureSummary(input))
    } catch {
      console.error("Échec du calcul de clôture")
    } finally {
      setClotureCalculating(false)
    }
  }

  const handleFinalizeCloture = async () => {
    if (!cloture) return
    setClosing(true)
    try {
      const snapshot: ClotureZTicketData = {
        sellerCode: seller?.seller_code || "-",
        sellerName: seller?.full_name || "Inconnu",
        agencyName: agency?.name || agency?.code || undefined,
        date: new Date().toLocaleDateString("fr-FR", {
          day: "2-digit",
          month: "2-digit",
          year: "numeric",
        }),
        time: new Date().toLocaleTimeString("fr-FR", {
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
          hour12: false,
        }),
        ticketNumber: `CLZ-${date.replace(/-/g, "")}`,
        venteBrute: cloture.venteBrute,
        reductions: cloture.reductions,
        venteNet: cloture.venteNet,
        especes: cloture.especes,
        collectionsEspeces: cloture.collectionsEspeces,
        cheques: cloture.cheques,
        credits: cloture.credits,
        depenses: cloture.depenses,
        recette: cloture.recette,
        resultat: cloture.resultat,
        difference: cloture.difference,
        balanceStatus: cloture.balanceStatus,
        billetageCounts: cloture.billetageCounts,
        pendingOfflineCount: cloture.pendingOfflineCount,
      }

      saveClotureSnapshotLocally(cloture)
      const serverResult = await syncClotureSnapshotToServer(cloture)
      if (serverResult.ok) {
        void markClotureSynced(cloture.date)
      }

      await submitPosDailyClosure({
        date,
        directSalesTotal: cloture.venteNet,
        cashCollected: cloture.especes + cloture.collectionsEspeces,
        cheques: cloture.cheques,
        creditsGranted: cloture.credits,
        dailyExpenses: cloture.depenses,
        netCashToDeliver: cloture.recette,
        actualCash: cloture.resultat,
        discrepancy: cloture.difference,
      }).catch(() => {})

      // Dispatch instant Telegram notification to management (CLOTURE_VENDEUR)
      try {
        fetch("/api/telegram/alert", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: `📊 Clôture Journalière ${date} — ${seller?.full_name || seller?.seller_code}`,
            type: "CLOTURE_VENDEUR",
            severity: cloture.difference < -10 ? "warning" : "info",
            agency: agency?.name || agency?.code || "-",
            user: seller?.full_name || seller?.seller_code || "-",
            message: [
              `💰 Vente Brute : ${cloture.venteBrute.toFixed(2)} DH`,
              `💵 Vente Nette : ${cloture.venteNet.toFixed(2)} DH`,
              `💵 Espèces : ${cloture.especes.toFixed(2)} DH`,
              `🧾 Collectes : ${cloture.collectionsEspeces.toFixed(2)} DH`,
              `🏦 Chèques/Effets : ${cloture.cheques.toFixed(2)} DH`,
              `📋 Crédits : ${cloture.credits.toFixed(2)} DH`,
              `📦 Dépenses : ${cloture.depenses.toFixed(2)} DH`,
              `🎯 Recette à Livrer : ${cloture.recette.toFixed(2)} DH`,
              `💼 Espèces Réelles : ${cloture.resultat.toFixed(2)} DH`,
              `⚠️ Écart : ${cloture.difference > 0 ? "+" : ""}${cloture.difference.toFixed(2)} DH (${
                cloture.balanceStatus
              })`,
            ].join("\n"),
          }),
        }).catch(() => {})
      } catch {}

      if (printZTicketOnClose) {
        try {
          await printClotureZTicketViaBluetooth(snapshot).catch(() => {
            openClotureZTicketPrintWindow(snapshot)
          })
        } catch {
          openClotureZTicketPrintWindow(snapshot)
        }
      }

      setShowCloseDialog(false)
    } catch {
      console.error("Échec de la clôture journalière")
    } finally {
      setClosing(false)
    }
  }

  const maskAmount = (value: number): string => {
    if (cloture?.hideRevenue) return "**,** DH"
    return formatAmount(value)
  }

  const handlePrintClosure = () => {
    setShowReceipt(true)

    void submitPosDailyClosure({
      date,
      directSalesTotal: summary.directSalesTotal,
      cashCollected: summary.cashCollected,
      cheques: summary.cheques,
      creditsGranted: summary.creditsGranted,
      dailyExpenses: summary.dailyExpenses,
      netCashToDeliver: summary.netCashToDeliver,
      actualCash: hasCashInput ? actualCash : null,
      discrepancy,
    }).catch(() => {})

    // Dispatch instant Telegram notification to management
    try {
      fetch('/api/telegram/alert', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: `📊 Clôture Journalière ${date} — ${seller?.full_name || seller?.seller_code}`,
          type: 'CLOTURE_VENDEUR',
          severity: discrepancy < -10 ? 'warning' : 'info',
          agency: agency?.name || agency?.code || '-',
          user: seller?.full_name || seller?.seller_code || '-',
          message: [
            `💰 Ventes Totales : ${summary.directSalesTotal.toFixed(2)} DH`,
            `💵 Espèces Reçues : ${summary.cashCollected.toFixed(2)} DH`,
            `🧾 Ventes Crédit : ${summary.creditsGranted.toFixed(2)} DH`,
            `📦 Dépenses : ${summary.dailyExpenses.toFixed(2)} DH`,
            `🎯 Net à Verser : ${summary.netCashToDeliver.toFixed(2)} DH`,
            hasCashInput ? `💼 Espèces en Trésorerie : ${actualCash.toFixed(2)} DH` : '',
            hasCashInput
              ? `⚠️ Écart Constaté : ${discrepancy > 0 ? '+' : ''}${discrepancy.toFixed(2)} DH (${
                  Math.abs(discrepancy) < 0.01
                    ? 'Équilibré ✓'
                    : discrepancy > 0
                    ? 'Excédent'
                    : 'MANQUANT / عجز ⚠️'
                })`
              : '',
          ]
            .filter(Boolean)
            .join('\n'),
        }),
      }).catch(() => {})
    } catch {}
  }

  const receiptItems: ThermalReceiptItem[] = summary.itemsSummary.map((it) => ({
    code: it.code,
    designation: it.designation,
    quantity: it.quantity,
    unitPrice: it.quantity > 0 ? Math.round((it.total / it.quantity) * 100) / 100 : 0,
    total: it.total,
  }))

  if (!mounted || !seller) {
    return (
      <div className="flex min-h-screen flex-col bg-zinc-100">
        <div className="flex flex-1 items-center justify-center">
          <p className="text-sm text-zinc-500">{isAr ? "جاري التحميل..." : "Chargement..."}</p>
        </div>
      </div>
    )
  }

  return (
    <div className="flex min-h-screen flex-col bg-[#f3f6fa] dark:bg-[#0b1120]" dir={isAr ? "rtl" : "ltr"}>
      <PdaHeader
        actions={
          <button
            type="button"
            onClick={fetchData}
            disabled={loading}
            className={POS_HEADER_ICON_BTN_CLASS}
            title={isAr ? "تحديث" : "Actualiser"}
          >
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
          </button>
        }
      />
      <main className="flex-1 p-3">
        <div className="mx-auto max-w-lg space-y-4 pb-12">

          {/* Date Selector */}
          <RecordDateBar value={date} onChange={setDate} />

          {loading ? (
            <div className="py-16 text-center text-sm text-zinc-500 flex flex-col items-center gap-2">
              <RefreshCw className="h-6 w-6 animate-spin text-blue-600" />
              <span>{isAr ? "جاري تحميل بيانات اليومية..." : "Chargement des données..."}</span>
            </div>
          ) : (
            <>
              {/* Sales Overview */}
              <div className="grid grid-cols-2 gap-2.5">
                <StatCard
                  label={isAr ? "إجمالي المبيعات" : "Total Ventes Directes"}
                  value={formatAmount(summary.directSalesTotal)}
                  color="blue"
                  subtext={isAr ? "المبيعات المحققة" : "Chiffre d'affaires"}
                />
                <StatCard
                  label={isAr ? "عدد الفواتير" : "Nombre de Factures"}
                  value={summary.saleCount.toString()}
                  color="default"
                  subtext={isAr ? "بما فيها الأوفلاين" : "Total transactions"}
                />
              </div>

              {/* Objectif du Jour & Prime Vendeur Live Card */}
              {(() => {
                const targetPct = dailyTargetDH > 0 ? Math.round((summary.directSalesTotal / dailyTargetDH) * 100) : 0
                const clampedPct = Math.min(100, targetPct)
                const rate = targetPct >= 100 ? 0.02 : targetPct >= 70 ? 0.015 : 0.01
                const bonusObjectif = targetPct >= 100 ? 50 : 0
                const estimatedPrimeDH = summary.directSalesTotal * rate + bonusObjectif
                const remainingForTarget = Math.max(0, dailyTargetDH - summary.directSalesTotal)

                return (
                  <div className="rounded-2xl border border-amber-200 dark:border-amber-800/70 bg-amber-50/70 dark:bg-amber-950/25 p-4 shadow-xs space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <div className="p-1.5 rounded-lg bg-amber-500 text-white shadow-xs">
                          <Trophy className="h-4 w-4" />
                        </div>
                        <div>
                          <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                            {isAr ? "مؤشر الهدف اليومي والعمولة" : "Objectif du Jour & Prime Live"}
                          </h2>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            {isAr
                              ? `الهدف اليومي: ${formatAmount(dailyTargetDH)} DH (${summary.totalArticles} وحدة مباعة)`
                              : `Objectif CA: ${formatAmount(dailyTargetDH)} DH (${summary.totalArticles} art.)`}
                          </p>
                        </div>
                      </div>
                      <span
                        className={`text-xs font-mono font-black px-2.5 py-0.5 rounded-full ${
                          targetPct >= 100
                            ? "bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300"
                            : targetPct >= 70
                            ? "bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300"
                            : "bg-blue-100 dark:bg-blue-950 text-blue-800 dark:text-blue-300"
                        }`}
                      >
                        {targetPct}%
                      </span>
                    </div>

                    <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-200/80 dark:bg-slate-800">
                      <div
                        className={`h-full transition-all duration-300 ${
                          targetPct >= 100
                            ? "bg-emerald-500"
                            : targetPct >= 70
                            ? "bg-amber-500"
                            : "bg-blue-600"
                        }`}
                        style={{ width: `${clampedPct}%` }}
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-2 pt-0.5">
                      <div className="rounded-xl bg-white dark:bg-slate-900 border border-amber-200/70 dark:border-amber-800/50 p-2.5 shadow-2xs">
                        <span className="text-[10px] font-bold text-slate-400 uppercase block">
                          {isAr ? "العمولة التقديرية اليوم" : "Prime Estimée du Jour"}
                        </span>
                        <span className="text-base font-mono font-black text-emerald-700 dark:text-emerald-400">
                          +{formatAmount(estimatedPrimeDH)} DH
                        </span>
                        <span className="text-[10px] text-slate-500 dark:text-slate-400 block">
                          {isAr
                            ? `نسبة ${(rate * 100).toFixed(1)}% ${bonusObjectif > 0 ? "+ مكافأة 50 DH" : ""}`
                            : `Taux ${(rate * 100).toFixed(1)}% ${bonusObjectif > 0 ? "+ Bonus 50 DH" : ""}`}
                        </span>
                      </div>

                      <div className="rounded-xl bg-white dark:bg-slate-900 border border-amber-200/70 dark:border-amber-800/50 p-2.5 shadow-2xs">
                        <span className="text-[10px] font-bold text-slate-400 uppercase block">
                          {isAr ? "المتبقي لتحقيق 100%" : "Reste pour Objectif 100%"}
                        </span>
                        <span className="text-base font-mono font-black text-amber-700 dark:text-amber-400">
                          {remainingForTarget > 0 ? `${formatAmount(remainingForTarget)} DH` : isAr ? "مكتمل! 🎉" : "Atteint ! 🎉"}
                        </span>
                        <span className="text-[10px] text-slate-500 dark:text-slate-400 block flex items-center gap-1">
                          <Target className="h-3 w-3 text-amber-500 inline" />
                          <span>
                            {isAr ? "مكافأة +50 DH عند 100%" : "Bonus +50 DH à 100%"}
                          </span>
                        </span>
                      </div>
                    </div>
                  </div>
                )
              })()}

              {/* Encaissements Breakdown */}
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-2xs space-y-3">
                <h2 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                  {isAr ? "تفصيل المقابيض والتحصيلات" : "Détail des Encaissements"}
                </h2>
                <div className="grid grid-cols-2 gap-2.5">
                  <StatCard
                    label={isAr ? "السيولة النقدية" : "Espèces Encaissées"}
                    value={formatAmount(summary.cashCollected)}
                    color="green"
                  />
                  <StatCard
                    label={isAr ? "الشيكات والكمبيالات" : "Chèques / Effets"}
                    value={formatAmount(summary.cheques)}
                    color="blue"
                  />
                  <StatCard
                    label={isAr ? "الآجل والكريدي" : "Crédits Accordés"}
                    value={formatAmount(summary.creditsGranted)}
                    color="purple"
                  />
                  <StatCard
                    label={isAr ? "المصاريف المخصومة" : "Dépenses Déduites"}
                    value={formatAmount(summary.dailyExpenses)}
                    color="red"
                  />
                  <StatCard
                    label={isAr ? "تحصيل كريدي قديم" : "Recouvrement Crédits"}
                    value={formatAmount(summary.recouvrementsTotal)}
                    color="green"
                  />
                  <StatCard
                    label={isAr ? "إجمالي التبديل والتوالف" : "Change & Avaries"}
                    value={formatAmount(summary.exchangesTotalDH)}
                    color="red"
                  />
                </div>
              </div>

              {/* Net Cash to Deliver Card */}
              <div className="rounded-2xl border-2 border-blue-500/70 dark:border-blue-600/60 bg-blue-50/70 dark:bg-blue-950/30 p-4 shadow-xs">
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="text-xs font-bold text-blue-900 dark:text-blue-200 uppercase tracking-wider">
                      {isAr ? "صافي السيولة المطلوب توريدها للمستودع" : "Net Trésorerie à Verser au Dépôt"}
                    </h2>
                    <p className="mt-2 text-3xl font-extrabold font-mono text-blue-700 dark:text-blue-300 tracking-tight">
                      {formatAmount(summary.netCashToDeliver)}
                    </p>
                    <p className="mt-1 text-xs text-blue-700 dark:text-blue-300/80 font-medium">
                      {summary.netCashToDeliver >= 0
                        ? (isAr ? "المبلغ المستحق تسليمه لأمين الخزينة" : "Montant exigible à la trésorerie centrale")
                        : (isAr ? "يوجد عجز يستوجب التبرير" : "Décaissement à justifier")}
                    </p>
                  </div>
                  <DollarSign className="h-10 w-10 text-blue-400 opacity-60" />
                </div>
              </div>

              {/* Cash Reconciliation (جرد الصندوق الفعلي ومطابقة الفارق) */}
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-2xs space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <DollarSign className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                    <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                      {isAr ? "جرد الخزينة ومطابقة الفارق" : "Comptage Trésorerie & Écart"}
                    </h2>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setShowBilletageModal(true)}
                    className="h-8 gap-1.5 text-xs font-semibold border-emerald-300 dark:border-emerald-700 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/40"
                  >
                    <Coins className="h-3.5 w-3.5" />
                    <span>{isAr ? "فئات النقدية" : "Billetage Trésorerie"}</span>
                  </Button>
                </div>
                <div className="flex items-center gap-3">
                  <div className="flex-1">
                    <label className="text-xs text-slate-500 dark:text-slate-400 block mb-1">
                      {isAr ? "المبلغ الفعلي في جيبك:" : "Espèces réelles comptées:"}
                    </label>
                    <Input
                      type="number"
                      step="0.01"
                      placeholder="0.00"
                      value={cashInHand}
                      onChange={(e) => setCashInHand(e.target.value)}
                      className="font-mono text-base font-bold h-10"
                    />
                  </div>
                </div>

                {hasCashInput && (
                  <div
                    className={`rounded-xl p-3 border flex items-center justify-between ${
                      Math.abs(discrepancy) < 0.01
                        ? "bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300"
                        : discrepancy > 0
                        ? "bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300"
                        : "bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-300"
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      {Math.abs(discrepancy) < 0.01 ? (
                        <CheckCircle2 className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
                      ) : (
                        <AlertCircle className="h-5 w-5 text-rose-600 dark:text-rose-400" />
                      )}
                      <div>
                        <p className="text-xs font-bold">
                          {Math.abs(discrepancy) < 0.01
                            ? (isAr ? "الخزينة مطابقة تماماً ✓" : "Trésorerie parfaitement équilibrée")
                            : discrepancy > 0
                            ? (isAr ? "فائض في الخزينة" : "Excédent de trésorerie")
                            : (isAr ? "عجز في الخزينة" : "Manquant de trésorerie")}
                        </p>
                        <p className="text-[11px] opacity-80">
                          {isAr ? "الفارق المحسوب" : "Écart constaté"}
                        </p>
                      </div>
                    </div>
                    <span className="text-base font-mono font-bold">
                      {discrepancy > 0 ? `+${formatAmount(discrepancy)}` : formatAmount(discrepancy)}
                    </span>
                  </div>
                )}
              </div>

              {/* Emballages & Casiers Danone Summary Card */}
              <div className="rounded-2xl border border-blue-200 dark:border-blue-900/60 bg-blue-50/50 dark:bg-blue-950/20 p-4 shadow-2xs space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <div className="p-1.5 rounded-lg bg-blue-600 text-white shadow-sm">
                      <Boxes className="h-4 w-4" />
                    </div>
                    <div>
                      <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                        {isAr ? "حركة الصناديق الفارغة" : "Mouvement Casiers & Emballages"}
                      </h2>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {isAr ? "تتبع الصناديق البلاستيكية المسلّمة والمسترجعة" : "Suivi des emballages consignés du jour"}
                      </p>
                    </div>
                  </div>
                  <span className={`text-xs font-mono font-bold px-2 py-0.5 rounded-full ${
                    summary.netCasiersMvt > 0
                      ? "bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300"
                      : summary.netCasiersMvt < 0
                      ? "bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300"
                      : "bg-blue-100 dark:bg-blue-950 text-blue-800 dark:text-blue-300"
                  }`}>
                    {summary.netCasiersMvt > 0 ? `+${summary.netCasiersMvt}` : summary.netCasiersMvt} {isAr ? "الصندوق" : "Casiers"}
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-2 pt-1 text-center font-mono">
                  <div className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-blue-100 dark:border-slate-800 shadow-2xs">
                    <span className="text-[10px] uppercase font-bold text-slate-400 block tracking-wider">
                      {isAr ? "مخرجة" : "Livrés"}
                    </span>
                    <span className="text-base font-black text-blue-700 dark:text-blue-400">
                      {summary.totalBoxesDelivered}
                    </span>
                  </div>
                  <div className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-emerald-100 dark:border-slate-800 shadow-2xs">
                    <span className="text-[10px] uppercase font-bold text-slate-400 block tracking-wider">
                      {isAr ? "مسترجعة" : "Rendus"}
                    </span>
                    <span className="text-base font-black text-emerald-700 dark:text-emerald-400">
                      {summary.totalBoxesReturned}
                    </span>
                  </div>
                  <div className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-purple-100 dark:border-slate-800 shadow-2xs">
                    <span className="text-[10px] uppercase font-bold text-slate-400 block tracking-wider">
                      {isAr ? "الصافي" : "Solde Net"}
                    </span>
                    <span className={`text-base font-black ${
                      summary.netCasiersMvt > 0
                        ? "text-amber-600 dark:text-amber-400"
                        : summary.netCasiersMvt < 0
                        ? "text-emerald-600 dark:text-emerald-400"
                        : "text-slate-700 dark:text-slate-200"
                    }`}>
                      {summary.netCasiersMvt > 0 ? `+${summary.netCasiersMvt}` : summary.netCasiersMvt}
                    </span>
                  </div>
                </div>

                {summary.netCasiersMvt > 0 && (
                  <p className="text-[11px] text-amber-700 dark:text-amber-300 bg-amber-50/80 dark:bg-amber-950/40 border border-amber-200/60 dark:border-amber-800/60 rounded-lg p-2 leading-relaxed">
                    ⚠️ {isAr
                      ? `لديك فارق إيجابي (+${summary.netCasiersMvt}) صناديق في ذمة الزبائن اليوم لم يتم إرجاعها بعد.`
                      : `Écart de +${summary.netCasiersMvt} Casiers restés chez les clients non restitués.`}
                  </p>
                )}
              </div>

              {/* Phase 11, 12 & 13: Synthèse Tournée, Stock Déchargement & Kilométrage Camion */}
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-2xs space-y-3">
                <h2 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                  {isAr
                    ? "مؤشرات الجولة وجرد التفريغ وعداد الشاحنة"
                    : "KPIs Tournée, Déchargement & Camion"}
                </h2>
                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-xl bg-emerald-50/60 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/60 p-2.5">
                    <p className="text-[10px] font-bold text-emerald-800 dark:text-emerald-300">
                      {isAr ? "نسبة النجاح" : "Hit Rate"}
                    </p>
                    <p className="text-sm font-extrabold font-mono text-emerald-700 dark:text-emerald-400 mt-0.5">
                      {summary.hitRatePct}%
                    </p>
                    <p className="text-[10px] text-slate-500 dark:text-slate-400">
                      {summary.saleCount} {isAr ? "بيع" : "Ventes"} / {summary.noSaleVisitsCount}{" "}
                      {isAr ? "بدون بيع" : "Non-V."}
                    </p>
                  </div>

                  <div
                    className={`rounded-xl border p-2.5 ${
                      !summary.dechargementValidated
                        ? "bg-slate-50 dark:bg-slate-800/70 border-slate-200 dark:border-slate-700"
                        : summary.ecartStockDH === 0
                        ? "bg-emerald-50/60 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800"
                        : "bg-red-50/60 dark:bg-red-950/30 border-red-200 dark:border-red-800"
                    }`}
                  >
                    <p className="text-[10px] font-bold text-slate-700 dark:text-slate-300">
                      {isAr ? "فارق جرد الشاحنة" : "Écart Stock"}
                    </p>
                    <p
                      className={`text-sm font-extrabold font-mono mt-0.5 ${
                        summary.ecartStockDH < 0
                          ? "text-red-600 dark:text-red-400"
                          : summary.ecartStockDH > 0
                          ? "text-amber-600 dark:text-amber-400"
                          : "text-emerald-700 dark:text-emerald-400"
                      }`}
                    >
                      {summary.dechargementValidated
                        ? `${summary.ecartStockDH > 0 ? "+" : ""}${formatAmount(summary.ecartStockDH)}`
                        : isAr
                        ? "لم يجرد بعد"
                        : "Non validé"}
                    </p>
                    <p className="text-[10px] text-slate-500 dark:text-slate-400">
                      {summary.dechargementValidated
                        ? isAr
                          ? "معتمد ✓"
                          : "Validé ✓"
                        : isAr
                        ? "شاشة الستوك"
                        : "Voir Stock"}
                    </p>
                  </div>

                  <div className="rounded-xl bg-sky-50/60 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-800/60 p-2.5">
                    <p className="text-[10px] font-bold text-sky-900 dark:text-sky-300">
                      {isAr ? "المسافة والوقود" : "Kilométrage"}
                    </p>
                    <p className="text-sm font-extrabold font-mono text-sky-800 dark:text-sky-400 mt-0.5">
                      {summary.distanceKm > 0 ? `${summary.distanceKm} Km` : "— Km"}
                    </p>
                    <p className="text-[10px] text-slate-500 dark:text-slate-400 font-mono">
                      {summary.consumptionPer100Km > 0
                        ? `${summary.consumptionPer100Km} L/100km`
                        : isAr
                        ? "شاشة المصاريف"
                        : "Voir Dépenses"}
                    </p>
                  </div>
                </div>
              </div>

              {/* Items Sold Breakdown */}
              {summary.itemsSummary.length > 0 && (
                <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-2xs space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <PackageCheck className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                      <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                        {isAr ? "المواد المباعة اليوم" : "Articles Vendus"}
                      </h2>
                    </div>
                    <span className="text-xs font-mono font-bold text-slate-500 dark:text-slate-400">
                      {summary.itemsSummary.length} {isAr ? "منتج" : "réf"}
                    </span>
                  </div>
                  <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-56 overflow-y-auto">
                    {summary.itemsSummary.map((item) => (
                      <div key={item.code} className="py-2 flex items-center justify-between text-xs">
                        <div>
                          <p className="font-semibold text-slate-800 dark:text-slate-200">{item.designation}</p>
                          <p className="text-slate-400 font-mono text-[11px]">{item.code}</p>
                        </div>
                        <div className="text-end">
                          <p className="font-bold text-blue-600 dark:text-blue-400 font-mono">x{item.quantity}</p>
                          <p className="text-slate-500 dark:text-slate-400 font-mono">{formatAmount(item.total)}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Print Button */}
              <div className="pt-2">
                <Button
                  type="button"
                  onClick={handlePrintClosure}
                  className="w-full h-12 rounded-xl bg-[#0052ab] text-sm font-bold text-white shadow-sm hover:bg-[#003d82] flex items-center justify-center gap-2"
                >
                  <Printer className="h-5 w-5" />
                  <span>{isAr ? "طباعة وصل الإغلاق" : "Imprimer Bon de Clôture (Ticket Z)"}</span>
                </Button>
              </div>

              {/* Clôture Journalière / Ticket Z card */}
              <div className="pt-2">
                {!cloture ? (
                  <Button
                    type="button"
                    onClick={handleCalculateCloture}
                    disabled={clotureCalculating}
                    className="w-full h-11 rounded-xl border-2 border-[#0052ab] text-sm font-bold text-[#0052ab] shadow-sm hover:bg-[#0052ab]/10 flex items-center justify-center gap-2"
                  >
                    <Calculator className="h-5 w-5" />
                    {clotureCalculating
                      ? isAr ? "جاري الحساب..." : "Calcul en cours..."
                      : isAr ? "حساب الإغلاق" : "CALCULER / Clôturer"}
                  </Button>
                ) : (
                  <>
                    <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-2xs space-y-3">
                      <div className="flex items-center justify-between">
                        <h2 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                          {isAr ? "إغلاق الحساب اليومي (Ticket Z)" : "Clôture Journalière / Ticket Z"}
                        </h2>
                        <Button
                          type="button"
                          size="sm"
                          onClick={handleCalculateCloture}
                          disabled={clotureCalculating}
                          className="h-8 text-xs font-bold border-blue-300 dark:border-blue-700 text-blue-700 dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-950/40"
                        >
                          {clotureCalculating
                            ? isAr ? "إعادة الحساب..." : "Recalculer..."
                            : isAr ? "إعادة الحساب" : "Recalculer"}
                        </Button>
                      </div>

                      {cloture.hasPendingOffline && (
                        <div className="rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/50 p-3">
                          <div className="flex items-center gap-1.5 mb-1">
                            <AlertCircle className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                            <span className="font-bold text-amber-800 dark:text-amber-300 text-xs">
                              {isAr ? "عمليات غير مزامنة في الطابور" : "Operations non synchronisées en attente"}
                            </span>
                          </div>
                          <p className="text-amber-700 dark:text-amber-400 text-[11px] leading-relaxed">
                            {isAr
                              ? `يوجد ${cloture.pendingOfflineCount} عملية غير مزامنة في الطابور. الإغلاق قد لا يعكس جميع المبيعات الأوفلاين.`
                              : `${cloture.pendingOfflineCount} opération(s) non synchronisée(s). La clôture peut ne pas refléter toutes les ventes hors ligne.`}
                          </p>
                        </div>
                      )}

                      <table className="w-full text-sm divide-y divide-slate-100 dark:divide-slate-800">
                        <thead>
                          <tr>
                            <th className="text-left pb-2 text-[10px] font-bold text-slate-500 uppercase">
                              {isAr ? "البند" : "Libellé"}
                            </th>
                            <th className="text-right pb-2 text-[10px] font-bold text-slate-500 uppercase">
                              {isAr ? "المبلغ" : "Montant"}
                            </th>
                          </tr>
                        </thead>
                        <tbody>
                          <tr>
                            <td className="py-2 text-slate-700 dark:text-slate-300">{isAr ? "مبيعات إجمالية" : "Vente Brute"}</td>
                            <td className="py-2 text-right font-mono">{maskAmount(cloture.venteBrute)}</td>
                          </tr>
                          <tr>
                            <td className="py-2 text-slate-700 dark:text-slate-300">{isAr ? "تخفيضات" : "Réductions"}</td>
                            <td className="py-2 text-right font-mono text-slate-500">{maskAmount(cloture.reductions)}</td>
                          </tr>
                          <tr className="font-bold border-t border-slate-200 dark:border-slate-800">
                            <td className="py-2 text-slate-900 dark:text-slate-100">{isAr ? "صافي المبيعات" : "Vente Nette"}</td>
                            <td className="py-2 text-right font-mono font-bold text-blue-700 dark:text-blue-400">
                              {maskAmount(cloture.venteNet)}
                            </td>
                          </tr>
                          <tr>
                            <td className="py-2 text-slate-700 dark:text-slate-300">{isAr ? "مبيعات نقدية" : "Espèces"}</td>
                            <td className="py-2 text-right font-mono">{maskAmount(cloture.especes)}</td>
                          </tr>
                          <tr>
                            <td className="py-2 text-slate-700 dark:text-slate-300">{isAr ? "تحصيلات نقدية" : "Collectes Espèces"}</td>
                            <td className="py-2 text-right font-mono">{maskAmount(cloture.collectionsEspeces)}</td>
                          </tr>
                          <tr>
                            <td className="py-2 text-slate-700 dark:text-slate-300">{isAr ? "شيكات / كمبيالات" : "Chèques / Effets"}</td>
                            <td className="py-2 text-right font-mono">{maskAmount(cloture.cheques)}</td>
                          </tr>
                          <tr>
                            <td className="py-2 text-slate-700 dark:text-slate-300">{isAr ? "مبيعات آجل" : "Crédits"}</td>
                            <td className="py-2 text-right font-mono text-purple-700 dark:text-purple-400">
                              {maskAmount(cloture.credits)}
                            </td>
                          </tr>
                          <tr>
                            <td className="py-2 text-slate-700 dark:text-slate-300">{isAr ? "مصاريف اليوم" : "Dépenses"}</td>
                            <td className="py-2 text-right font-mono text-red-700 dark:text-red-400">
                              {maskAmount(cloture.depenses)}
                            </td>
                          </tr>
                          <tr className="font-bold border-t-2 border-t-blue-500 dark:border-t-blue-600">
                            <td className="py-2 text-slate-900 dark:text-slate-100">
                              {isAr ? "صافي السيولة للتسليم" : "Recette à Livrer"}
                            </td>
                            <td className="py-2 text-right font-mono font-bold text-blue-700 dark:text-blue-400">
                              {maskAmount(cloture.recette)}
                            </td>
                          </tr>
                        </tbody>
                      </table>

                      <div
                        className={`rounded-xl p-3 border flex items-center justify-between gap-3 ${
                          cloture.balanceStatus === "BALANCED"
                            ? "bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300"
                            : cloture.balanceStatus === "SHORTAGE"
                            ? "bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-300"
                            : "bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300"
                        }`}
                      >
                        <div>
                          <p className="text-xs font-bold text-slate-700 dark:text-slate-300">
                            {isAr ? "المبلغ الفعلي (بعد العَد)" : "Résultat Réel"}
                          </p>
                          <p className="text-[10px] text-slate-500 dark:text-slate-500/80">
                            {isAr ? "من جدول جرد النقدية" : "Depuis le billetage"}
                          </p>
                        </div>
                        <div className="text-right">
                          <p className="text-base font-mono font-bold">
                            {cloture.difference >= 0 ? `+${maskAmount(cloture.difference)}` : maskAmount(cloture.difference)}
                          </p>
                          <p className="text-[10px] uppercase font-bold">
                            {isAr
                              ? cloture.balanceStatus === "BALANCED"
                                ? "متطابق"
                                : cloture.balanceStatus === "SHORTAGE"
                                ? "عجز"
                                : "فائض"
                              : cloture.balanceStatus === "BALANCED"
                              ? "ÉQUILIBRÉ"
                              : cloture.balanceStatus === "SHORTAGE"
                              ? "MANQUANT"
                              : "EXCÉDENT"}
                          </p>
                        </div>
                      </div>

                      <div className="pt-2">
                        <Button
                          type="button"
                          onClick={() => setShowBilletageModal(true)}
                          className="w-full h-10 text-xs font-bold border-emerald-300 dark:border-emerald-700 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 flex items-center justify-center gap-2"
                        >
                          <Coins className="h-4 w-4" />
                          {isAr ? "فتح جدول جرد النقدية" : "Ouvrir le Billetage"}
                        </Button>
                      </div>

                      <div className="pt-2 flex gap-2">
                        <Button
                          type="button"
                          onClick={() => {
                            setPrintZTicketOnClose(false)
                            setShowCloseDialog(true)
                          }}
                          disabled={!hasCashInput || closing}
                          className="flex-1 h-10 rounded-xl bg-[#0052ab] text-sm font-bold text-white shadow-sm hover:bg-[#003d82] flex items-center justify-center gap-2"
                        >
                          <Printer className="h-4 w-4" />
                          <span>{isAr ? "إغلاق اليومية" : "Clôturer la Journée"}</span>
                        </Button>
                        <Button
                          type="button"
                          onClick={() => {
                            setPrintZTicketOnClose(true)
                            setShowCloseDialog(true)
                          }}
                          disabled={!hasCashInput || closing}
                          className="flex-1 h-10 rounded-xl text-sm font-bold border-green-300 dark:border-green-700 text-green-700 dark:text-green-300 hover:bg-green-50 dark:hover:bg-green-950/40 flex items-center justify-center gap-2"
                        >
                          <Printer className="h-4 w-4" />
                          <span>{isAr ? "إغلاق مع طباعة التذكرة" : "Clôturer + Imprimer Ticket Z"}</span>
                        </Button>
                      </div>
                    </div>

                    {/* Confirmation dialog */}
                    <Dialog open={showCloseDialog} onOpenChange={setShowCloseDialog}>
                      <DialogContent className="p-4 sm:p-5">
                        <DialogHeader>
                          <DialogTitle className="text-base font-bold">
                            {isAr ? "تأكيد إغلاق اليومية" : "Confirmer la Clôture Journalière"}
                          </DialogTitle>
                          <DialogDescription className="text-sm text-slate-600 dark:text-slate-400 mt-1">
                            {isAr
                              ? `سيتم قفل اليومية للسوق ${date} وإرسال لقطة الإغلاق للمكتب.`
                              : `Ceci clôturera la journée du ${date} et enverra la capture de clôture au bureau.`}
                          </DialogDescription>
                        </DialogHeader>

                        <div className="mb-3 p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/50">
                          <div className="flex items-center justify-between mb-2">
                            <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                              {isAr ? "التاريخ" : "Date"}
                            </span>
                            <span className="text-xs font-mono text-slate-900 dark:text-slate-100">{date}</span>
                          </div>
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                              {isAr ? "صافي التسليم" : "Recette à Livrer"}
                            </span>
                            <span className="text-xs font-mono font-bold text-blue-700 dark:text-blue-400">
                              {maskAmount(cloture.recette)}
                            </span>
                          </div>
                          <div className="flex items-center justify-between mt-1">
                            <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                              {isAr ? "الإ'écart الفعلي" : "Écart Constaté"}
                            </span>
                            <span className="text-xs font-mono font-bold">
                              {cloture.difference >= 0 ? `+${maskAmount(cloture.difference)}` : maskAmount(cloture.difference)}
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 mb-3">
                          <input
                            id="print-z-ticket-confirm"
                            type="checkbox"
                            checked={printZTicketOnClose}
                            onChange={(e) => setPrintZTicketOnClose(e.target.checked)}
                            className="w-4 h-4 rounded border-slate-300 text-[#0052ab] focus:ring-[#0052ab]"
                          />
                          <label htmlFor="print-z-ticket-confirm" className="text-sm text-slate-700 dark:text-slate-300 cursor-pointer select-none">
                            {isAr ? "طباعة تذكرة الإغلاق الحرارية (Ticket Z)" : "Imprimer le Ticket de Clôture (Ticket Z)"}
                          </label>
                        </div>

                        <DialogFooter className="grid grid-cols-2 gap-2 sm:flex">
                          <Button
                            type="button"
                            variant="outline"
                            onClick={() => setShowCloseDialog(false)}
                            className="flex-1 text-xs"
                          >
                            {isAr ? "إلغاء" : "Annuler"}
                          </Button>
                          <Button
                            type="button"
                            onClick={handleFinalizeCloture}
                            disabled={closing}
                            className="flex-1 bg-[#0052ab] hover:bg-[#003d82] text-white font-bold text-xs shadow-sm"
                          >
                            {closing ? (isAr ? "جاري الإغلاق..." : "Clôture en cours...") : isAr ? "تأكيد الإغلاق" : "Confirmer la Clôture"}
                          </Button>
                        </DialogFooter>
                      </DialogContent>
                    </Dialog>
                  </>
                )}
              </div>
            </>
          )}
        </div>
      </main>

      {/* Thermal Receipt Modal */}
      <ThermalReceipt
        open={showReceipt}
        onOpenChange={setShowReceipt}
        data={{
          invoiceNumber: `CLOTURE-${date.replace(/-/g, "")}`,
          header: "Central Danone *Depositaire Rif *",
          clientCode: "",
          clientName: isAr ? "إغلاق اليومية" : "CLOTURE JOURNALIERE - RAPPORT Z",
          items: receiptItems,
          totalArticles: summary.totalArticles,
          total: summary.directSalesTotal,
          discount: 0,
          paymentMethod: `CLOTURE (Net: ${formatAmount(summary.netCashToDeliver)})`,
          paymentAmount: hasCashInput ? actualCash : summary.netCashToDeliver,
          balanceDue: discrepancy,
          boxesDelivered: summary.totalBoxesDelivered,
          boxesReturned: summary.totalBoxesReturned,
          boxesBalance: summary.netCasiersMvt,
          sellerCode: seller.seller_code,
          sellerName: seller.full_name,
          date: new Date().toLocaleDateString("fr-FR", {
            day: "2-digit",
            month: "2-digit",
            year: "numeric",
          }),
          time: new Date().toLocaleTimeString("fr-FR", {
            hour: "2-digit",
            minute: "2-digit",
            second: "2-digit",
            hour12: false,
          }),
          footer: "Quartier olad mimoun rue 8 n24 nador / Tel : 0536 60 00 45 / 0668 80 64 00",
        }}
      />

      {/* Billetage Modal */}
      <BilletageModal
        open={showBilletageModal}
        onClose={() => setShowBilletageModal(false)}
        expectedCash={summary.netCashToDeliver}
        onApplyTotal={(total, counts) => {
          setCashInHand(total.toFixed(2))
          setCloture(
            computeSellerClotureSummary({
              ...clotureBaseInput,
              resultat: total,
              billetageCounts: counts as unknown as Record<string, number>,
            })
          )
        }}
        date={date}
        isAr={isAr}
      />
    </div>
  )
}









