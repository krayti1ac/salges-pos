"use client";

import { useEffect, useState, useMemo } from "react";
import {
  Fuel,
  Gauge,
  CheckCircle2,
  AlertTriangle,
  Truck,
} from "lucide-react";
import PdaHeader from "@/components/layout/PdaHeader";
import ViewModeToggle, { useViewMode } from "@/components/common/ViewModeToggle";
import { useLanguage } from "@/lib/context/LanguageContext";
import { useSeller } from "@/lib/context/SellerContext";
import { createExpense, getExpenses, savePosOdometerLog } from "@/lib/actions/operations";
import { toast } from "sonner";
import { formatAmount } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { safeLocalStorageSetItem } from '@/lib/safe-storage'

interface Expense {
  id: string;
  category: string;
  amount: number;
  date: string;
  description: string | null;
  created_at: string;
  litres?: number;
  stationBon?: string;
}

const EXPENSE_CATEGORIES = [
  { ar: "⛽ وقود (Gasoil)", fr: "⛽ Gasoil", value: "Gasoil" },
  { ar: "🛣️ طريق سيار / Péage", fr: "🛣️ Péage / Parking", value: "Peage" },
  { ar: "🔧 صيانة وعجلات", fr: "🔧 Entretien / Pneus", value: "Entretien" },
  { ar: "🍽️ وجبة غداء", fr: "🍽️ Repas", value: "Repas" },
  { ar: "🚿 غسيل الشاحنة", fr: "🚿 Lavage Camion", value: "Lavage" },
  { ar: "📋 مصاريف أخرى", fr: "📋 Autre", value: "Autre" },
];

const LOCAL_EXPENSES_KEY = "salges_daily_expenses_v1";
const ODOMETER_STORAGE_KEY = "salges_truck_odometer_v1";
const POS_CHARGES_CACHE_KEY = "salges_pos_charges_cache";

interface ChargeCategoryOption {
  ar: string;
  fr: string;
  value: string;
}

export default function ExpensesPage() {
  const { t, language } = useLanguage();
  const { seller, agency, isAuthenticated } = useSeller();
  const isAr = language === "ar";

  const today = new Date().toISOString().split("T")[0];

  const [category, setCategory] = useState("Gasoil");
  const [amount, setAmount] = useState("");
  const [litres, setLitres] = useState("");
  const [stationBon, setStationBon] = useState("");
  const [date, setDate] = useState(today);
  const [description, setDescription] = useState("");
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [dynamicCategories, setDynamicCategories] = useState<ChargeCategoryOption[]>(EXPENSE_CATEGORIES);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [viewMode, toggleViewMode] = useViewMode("expenses", "cards");

  // Phase 13: Truck Odometer & Mileage State
  const [kmDepart, setKmDepart] = useState<string>("142500");
  const [kmRetour, setKmRetour] = useState<string>("142620");
  const [truckMatricule, setTruckMatricule] = useState<string>("45821-A-50");

  useEffect(() => {
    loadExpenses();
    const mapChargesToOptions = (rawList: any[]) => {
      const opts: ChargeCategoryOption[] = [...EXPENSE_CATEGORIES];
      const existing = new Set(opts.map((o) => o.value.toLowerCase()));
      for (const ch of rawList) {
        if (!ch || ch.active === false) continue;
        const label = String(ch.nom || ch.name || '').trim();
        if (!label) continue;
        const lower = label.toLowerCase();
        if (lower.includes('gasoil') || lower.includes('carburant') || existing.has(lower)) continue;
        existing.add(lower);
        opts.push({ value: label, fr: `💼 ${label}`, ar: `💼 ${label}` });
      }
      if (opts.length > 0) setDynamicCategories(opts);
    };

    try {
      const cachedCharges = localStorage.getItem(POS_CHARGES_CACHE_KEY);
      if (cachedCharges) {
        const parsed = JSON.parse(cachedCharges);
        if (Array.isArray(parsed)) mapChargesToOptions(parsed);
      }
      const rawOdo = localStorage.getItem(ODOMETER_STORAGE_KEY);
      if (rawOdo) {
        const parsed = JSON.parse(rawOdo);
        if (parsed.kmDepart) setKmDepart(String(parsed.kmDepart));
        if (parsed.kmRetour) setKmRetour(String(parsed.kmRetour));
        if (parsed.truckMatricule) setTruckMatricule(String(parsed.truckMatricule));
      }
    } catch {
      // ignore
    }

    fetch('/api/sync-charges')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.success && Array.isArray(data.charges)) {
          safeLocalStorageSetItem(POS_CHARGES_CACHE_KEY, JSON.stringify(data.charges));
          mapChargesToOptions(data.charges);
        }
      })
      .catch(() => {});
  }, []);

  async function loadExpenses() {
    setLoading(true);
    try {
      let localList: Expense[] = [];
      try {
        const raw = localStorage.getItem(LOCAL_EXPENSES_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) localList = parsed;
        }
      } catch {
        // ignore
      }

      const remoteData = await getExpenses().catch(() => []);
      const mergedMap = new Map<string, Expense>();
      [...localList, ...remoteData].forEach((item) => {
        mergedMap.set(item.id, item);
      });
      setExpenses(Array.from(mergedMap.values()));
    } catch {
      toast.error(isAr ? "فشل تحميل المصروفات" : "Échec du chargement des dépenses");
    } finally {
      setLoading(false);
    }
  }

  // Auto-estimate litres when amount changes for Gasoil (~12.50 DH/L)
  const handleAmountChange = (val: string) => {
    setAmount(val);
    if (category === "Gasoil") {
      const num = parseFloat(val);
      if (!isNaN(num) && num > 0) {
        setLitres((num / 12.5).toFixed(1));
      } else {
        setLitres("");
      }
    }
  };

  const distanceKm = useMemo(() => {
    const dep = parseFloat(kmDepart);
    const ret = parseFloat(kmRetour);
    if (isNaN(dep) || isNaN(ret) || ret < dep) return 0;
    return Math.round(ret - dep);
  }, [kmDepart, kmRetour]);

  const todayGasoilLitres = useMemo(() => {
    return expenses
      .filter((e) => e.date === today && e.category === "Gasoil")
      .reduce((sum, e) => {
        if (e.litres && e.litres > 0) return sum + e.litres;
        return sum + e.amount / 12.5;
      }, 0);
  }, [expenses, today]);

  const consumptionPer100Km = useMemo(() => {
    if (distanceKm <= 0 || todayGasoilLitres <= 0) return 0;
    return Number(((todayGasoilLitres / distanceKm) * 100).toFixed(1));
  }, [distanceKm, todayGasoilLitres]);

  const handleSaveOdometer = () => {
    const dep = parseFloat(kmDepart);
    const ret = parseFloat(kmRetour);
    if (isNaN(dep) || isNaN(ret) || ret < dep) {
      toast.error(
        isAr
          ? "عداد العودة يجب أن يكون أكبر من أو يساوي عداد الانطلاق"
          : "Le Km Retour doit être supérieur ou égal au Km Départ"
      );
      return;
    }

    try {
      safeLocalStorageSetItem(
        ODOMETER_STORAGE_KEY,
        JSON.stringify({
          date: today,
          sellerCode: seller?.seller_code || "",
          truckMatricule,
          kmDepart: dep,
          kmRetour: ret,
          distanceKm: ret - dep,
          todayGasoilLitres,
          consumptionPer100Km,
          updatedAt: new Date().toISOString(),
        })
      );
      void savePosOdometerLog({
        date: today,
        truckMatricule,
        kmDepart: dep,
        kmRetour: ret,
        distanceKm: ret - dep,
        todayGasoilLitres,
        consumptionPer100Km,
      }).catch(() => {});
      toast.success(
        isAr
          ? `تم حفظ عداد الشاحنة (${ret - dep} Km المقطوعة اليوم) ✓`
          : `Kilométrage enregistré (${ret - dep} Km parcourus) ✓`
      );
    } catch {
      toast.error(isAr ? "تعذر حفظ العداد" : "Erreur de sauvegarde");
    }
  };

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!category || !amount || !date) {
      toast.error(
        isAr ? "يرجى ملء جميع الحقول المطلوبة" : "Veuillez remplir tous les champs obligatoires"
      );
      return;
    }
    setSubmitting(true);
    try {
      const parsedAmount = parseFloat(amount);
      const parsedLitres = category === "Gasoil" ? parseFloat(litres) || undefined : undefined;
      const fullDesc = [
        category === "Gasoil" && parsedLitres ? `${parsedLitres}L Gasoil` : "",
        stationBon ? `Bon: ${stationBon}` : "",
        distanceKm > 0 && category === "Gasoil" ? `Km: ${kmRetour} (${distanceKm}km)` : "",
        description || "",
      ]
        .filter(Boolean)
        .join(" | ");

      const created = await createExpense({
        category,
        amount: parsedAmount,
        date,
        description: fullDesc || undefined,
      });

      const enriched: Expense = {
        ...created,
        litres: parsedLitres,
        stationBon: stationBon || undefined,
      };

      try {
        const raw = localStorage.getItem(LOCAL_EXPENSES_KEY);
        const list: Expense[] = raw ? JSON.parse(raw) : [];
        const updated = [enriched, ...list.filter((x) => x.id !== enriched.id)].slice(0, 200);
        safeLocalStorageSetItem(LOCAL_EXPENSES_KEY, JSON.stringify(updated));
      } catch {
        // ignore
      }

      setAmount("");
      setLitres("");
      setStationBon("");
      setDescription("");
      await loadExpenses();

      // Alert management if Gasoil consumption is unusually high
      if (category === "Gasoil" && parsedAmount >= 500) {
        fetch("/api/telegram/alert", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: `⛽ Dépense Gasoil Importante — ${seller?.full_name || seller?.seller_code}`,
            type: "DEPENSE_GASOIL",
            severity: "info",
            agency: agency?.name || agency?.code || "-",
            user: seller?.full_name || seller?.seller_code || "-",
            message: `Montant: ${parsedAmount.toFixed(2)} DH (${parsedLitres || "-"} L)\nCamion: ${truckMatricule}\nDistance: ${distanceKm} Km\nNote: ${fullDesc}`,
          }),
        }).catch(() => {});
      }

      toast.success(isAr ? "تم تسجيل المصروف بنجاح ✓" : "Dépense enregistrée avec succès ✓");
    } catch {
      toast.error(isAr ? "فشل تسجيل المصروف" : "Échec de l'enregistrement");
    } finally {
      setSubmitting(false);
    }
  }

  const todayTotal = expenses
    .filter((e) => e.date === today)
    .reduce((sum, e) => sum + e.amount, 0);
  const cumulativeTotal = expenses.reduce((sum, e) => sum + e.amount, 0);

  const getCategoryLabel = (cat: string) => {
    const found = dynamicCategories.find((c) => c.value === cat);
    return found ? (isAr ? found.ar : found.fr) : cat;
  };

  return (
    <div dir={isAr ? "rtl" : "ltr"} className="flex min-h-screen flex-col bg-zinc-100">
      <PdaHeader
        subtitle={`${t("today")}: ${formatAmount(todayTotal)} DH • ${t("cumulative")}: ${formatAmount(cumulativeTotal)} DH`}
        actions={<ViewModeToggle viewMode={viewMode} onToggle={() => toggleViewMode()} isAr={isAr} />}
      />
      <main className="flex-1 p-3.5 pb-16">
        <div className="mx-auto max-w-lg space-y-3.5">

          {/* Phase 13: Truck Odometer & Fuel Consumption Card */}
          <div className="rounded-2xl border border-sky-200 bg-gradient-to-br from-sky-50 via-white to-indigo-50/40 p-4 shadow-xs space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Truck className="w-4 h-4 text-sky-700" />
                <h2 className="text-xs font-extrabold text-sky-950 uppercase tracking-wide">
                  {isAr
                    ? "تتبع عداد الكيلومترات واستهلاك الكازوال"
                    : "Suivi Kilométrage & Consommation Gasoil"}
                </h2>
              </div>
              <span className="text-[11px] font-mono font-bold bg-sky-100 text-sky-800 px-2 py-0.5 rounded-md border border-sky-200">
                {truckMatricule}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="text-[10px] font-bold text-zinc-600 block mb-1">
                  {isAr ? "عداد الانطلاق (Km)" : "Km Départ"}
                </label>
                <input
                  type="number"
                  value={kmDepart}
                  onChange={(e) => setKmDepart(e.target.value)}
                  className="w-full rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-xs font-mono font-bold text-zinc-900"
                />
              </div>

              <div>
                <label className="text-[10px] font-bold text-zinc-600 block mb-1">
                  {isAr ? "عداد العودة (Km)" : "Km Retour"}
                </label>
                <input
                  type="number"
                  value={kmRetour}
                  onChange={(e) => setKmRetour(e.target.value)}
                  className="w-full rounded-lg border border-sky-400 bg-white px-2.5 py-1.5 text-xs font-mono font-bold text-sky-900"
                />
              </div>

              <div className="rounded-lg bg-white border border-zinc-200 p-1.5 flex flex-col justify-center items-center">
                <span className="text-[10px] text-zinc-500 font-semibold">
                  {isAr ? "المسافة اليوم" : "Distance"}
                </span>
                <span className="text-sm font-extrabold font-mono text-emerald-700">
                  {distanceKm} Km
                </span>
              </div>
            </div>

            {/* Fuel Consumption Indicator + Save Odometer Button */}
            <div className="flex items-center justify-between gap-2 pt-1 border-t border-sky-200/60">
              <div className="flex items-center gap-1.5 text-xs">
                <Gauge className="w-4 h-4 text-amber-600 shrink-0" />
                <span className="text-zinc-600">
                  {isAr ? "معدل الاستهلاك:" : "Conso. moy.:"}
                </span>
                <span
                  className={`font-mono font-extrabold px-1.5 py-0.5 rounded text-[11px] ${
                    consumptionPer100Km > 15
                      ? "bg-red-100 text-red-700"
                      : "bg-emerald-100 text-emerald-800"
                  }`}
                >
                  {consumptionPer100Km > 0 ? `${consumptionPer100Km} L/100km` : "— L/100km"}
                </span>
                {consumptionPer100Km > 15 && (
                  <span title={isAr ? "استهلاك مرتفع!" : "Surconsommation !"}>
                    <AlertTriangle className="w-3.5 h-3.5 text-red-600" />
                  </span>
                )}
              </div>

              <button
                type="button"
                onClick={handleSaveOdometer}
                className="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-[11px] font-bold flex items-center gap-1 shadow-2xs cursor-pointer"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>{isAr ? "حفظ العداد" : "Valider Km"}</span>
              </button>
            </div>
          </div>

          {/* Expense Entry Form */}
          <form
            onSubmit={handleSubmit}
            className="rounded-2xl border border-zinc-200 bg-white p-4 shadow-xs space-y-3"
          >
            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-zinc-700">{t("category")}</label>
              <div className="grid grid-cols-3 gap-1.5">
                {dynamicCategories.map((cat) => (
                  <button
                    key={cat.value}
                    type="button"
                    onClick={() => setCategory(cat.value)}
                    className={`py-2 px-2 rounded-xl text-xs font-bold border transition cursor-pointer ${
                      category === cat.value
                        ? "bg-red-50 border-red-500 text-red-800 shadow-2xs"
                        : "bg-zinc-50 border-zinc-200 text-zinc-700 hover:bg-zinc-100"
                    }`}
                  >
                    {isAr ? cat.ar : cat.fr}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <label className="block text-xs font-bold text-zinc-700">
                  {t("amount")} (DH)
                </label>
                <Input
                  type="number"
                  value={amount}
                  onChange={(e) => handleAmountChange(e.target.value)}
                  required
                  min="0"
                  step="0.01"
                  placeholder="0.00"
                  className="w-full font-mono font-bold"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-bold text-zinc-700">{t("date")}</label>
                <Input
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  required
                  className="w-full text-xs"
                />
              </div>
            </div>

            {/* Extra Gasoil Fields when category === 'Gasoil' */}
            {category === "Gasoil" && (
              <div className="grid grid-cols-2 gap-2.5 rounded-xl bg-amber-50/60 border border-amber-200 p-2.5">
                <div className="space-y-1">
                  <label className="block text-[11px] font-bold text-amber-900">
                    <Fuel className="w-3 h-3 inline mr-1" />
                    {isAr ? "الكمية باللتر" : "Volume (Litres)"}
                  </label>
                  <Input
                    type="number"
                    step="0.1"
                    value={litres}
                    onChange={(e) => setLitres(e.target.value)}
                    placeholder={isAr ? "مثال: 24.0" : "Ex: 24.0"}
                    className="bg-white font-mono text-xs h-8"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-[11px] font-bold text-amber-900">
                    {isAr ? "رقم البون / المحطة" : "N° Bon / Station"}
                  </label>
                  <Input
                    type="text"
                    value={stationBon}
                    onChange={(e) => setStationBon(e.target.value)}
                    placeholder={isAr ? "مثال: محطة إفريقيا #402" : "Ex: Afriquia #402"}
                    className="bg-white text-xs h-8"
                  />
                </div>
              </div>
            )}

            <div className="space-y-1">
              <label className="block text-xs font-bold text-zinc-700">{t("description")}</label>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder={isAr ? "تفاصيل أو ملاحظات إضافية..." : "Détails supplémentaires..."}
                className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-xs"
              />
            </div>

            <Button
              type="submit"
              disabled={submitting}
              className="w-full rounded-xl bg-red-700 py-3 text-xs font-bold text-white hover:bg-red-800 disabled:opacity-50 cursor-pointer"
            >
              {submitting ? (isAr ? "جاري الحفظ..." : "Enregistrement...") : t("save")}
            </Button>
          </form>

          {/* Expenses History */}
          <div className="rounded-2xl border border-zinc-200 bg-white shadow-xs overflow-hidden">
            <div className="border-b border-zinc-200 px-4 py-3 flex items-center justify-between gap-2">
              <h2 className="text-xs font-bold text-zinc-900">
                {t("expenses")} — {t("history")}
              </h2>
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-mono text-zinc-500">
                  {expenses.length} {isAr ? "عملية" : "opérations"}
                </span>
                <ViewModeToggle viewMode={viewMode} onToggle={() => toggleViewMode()} isAr={isAr} variant="inline" />
              </div>
            </div>
            {loading ? (
              <div className="py-8 text-center text-sm text-zinc-500">{t("loading")}</div>
            ) : expenses.length === 0 ? (
              <div className="py-8 text-center text-sm text-zinc-500">{t("noData")}</div>
            ) : viewMode === "table" ? (
              <div className="overflow-x-auto">
                <table className="w-full min-w-0 border-collapse text-xs">
                  <thead>
                    <tr className="bg-zinc-50 border-b border-zinc-200">
                      <th className="px-2.5 py-2 text-start text-[10px] font-bold text-zinc-500 uppercase">{isAr ? "الفئة" : "Catégorie"}</th>
                      <th className="px-2 py-2 text-center text-[10px] font-bold text-zinc-500 uppercase">{isAr ? "التاريخ" : "Date"}</th>
                      <th className="px-2 py-2 text-start text-[10px] font-bold text-zinc-500 uppercase">{isAr ? "الوصف" : "Détails"}</th>
                      <th className="px-2.5 py-2 text-end text-[10px] font-bold text-zinc-500 uppercase">{isAr ? "المبلغ" : "Montant"}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100">
                    {expenses.map((expense) => (
                      <tr key={expense.id} className="hover:bg-zinc-50/70">
                        <td className="px-2.5 py-2 font-bold text-zinc-800 whitespace-nowrap">
                          {getCategoryLabel(expense.category)}
                        </td>
                        <td className="px-2 py-2 text-center font-mono text-[11px] text-zinc-500 whitespace-nowrap">
                          {expense.date}
                        </td>
                        <td className="px-2 py-2 text-[11px] text-zinc-600 truncate max-w-[130px]">
                          {expense.description || "-"}
                        </td>
                        <td className="px-2.5 py-2 text-end font-mono font-extrabold text-red-600 whitespace-nowrap">
                          -{formatAmount(expense.amount)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="divide-y divide-zinc-100">
                {expenses.map((expense) => (
                  <div key={expense.id} className="px-4 py-3 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="rounded-full bg-zinc-100 px-2.5 py-0.5 text-[11px] font-bold text-zinc-800">
                          {getCategoryLabel(expense.category)}
                        </span>
                        <span className="text-[11px] text-zinc-400 font-mono">{expense.date}</span>
                      </div>
                      {expense.description && (
                        <p className="mt-1 text-xs text-zinc-600 truncate">{expense.description}</p>
                      )}
                    </div>
                    <span className="font-mono text-sm font-extrabold text-red-600 shrink-0">
                      -{formatAmount(expense.amount)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
