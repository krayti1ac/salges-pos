"use client";

import { useState, useEffect, useMemo, useCallback, Suspense, useRef } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Search,
  MapPin,
  Landmark,
  CheckCircle2,
  AlertTriangle,
  Calendar,
  Clock,
  X,
  Store,
  ShoppingCart,
  FileCheck,
  ChevronRight,
  ChevronDown,
  Navigation,
  Compass,
  Loader2,
  MessageCircle,
  Phone,
  Edit,
  Wrench,
  Snowflake,
  Lock,
  Unlock,
  ScanBarcode,
} from "lucide-react";
import {
  recordFrigoBreakdownFromPda,
  getActiveFrigoBreakdowns,
  recordFrigoAuditAndBreakdownFromPda,
  getMdfFieldInspectionBootstrap,
  type MdfFieldInspectionBootstrap,
} from "@/lib/actions/mdf";
import {
  MDF_COMMON_PROBLEM_TYPES,
  buildMdfWhatsAppReportMessage,
  buildResponsableMdfWhatsAppUrl,
  extractFridgeCodeFromText,
  resolveMdfMapsLink,
} from "@/lib/mdf-whatsapp";
import {
  buildClientBalanceWhatsAppMessage,
  getWhatsAppUrl,
} from "@/lib/whatsapp";
import { formatPhone } from "@/lib/utils";
import PdaHeader, { POS_HEADER_PILL_BTN_CLASS } from "@/components/layout/PdaHeader";
import ViewModeToggle, { useViewMode } from "@/components/common/ViewModeToggle";
import { useSeller } from "@/lib/context/SellerContext";
import { useLanguage } from "@/lib/context/LanguageContext";
import {
  getClientsByAgency,
  recordClientVisit,
  updateClientGpsLocation,
  updateClientShopStatus,
  getSellerSectorSchedule,
  findClientByScanCode,
  type SectorScheduleInfo,
} from "@/lib/actions/clients";
import {
  evaluateClientVisitStatus,
  type ClientVisitEvaluation,
  type VisitFrequencyCode,
  type DayOfWeek,
} from "@/lib/visit-scheduler";
import QrScanner from "@/components/qr-scanner";
import WhatsAppIcon from "@/components/common/WhatsAppIcon";
import { toast } from "sonner";
import type { Client } from "@/lib/types/sales";
import { safeLocalStorageSetItem } from '@/lib/safe-storage'
import {
  computeClientListCounters,
  filterClientsForTab,
  formatClosedSince,
  groupOverdueClientsByDuration,
  isClientClosedOrNoSale,
  type ClientListTab,
  type OverdueDurationBucketKey,
} from "@/lib/client-list-filters";
import { getTodayLocalDate } from "@/lib/date-range";
import {
  getScheduledSectorsForDate,
  normalizeSectorKey,
  type SectorScheduleLike,
} from "@/lib/route-history-map";
import { formatWeeklyVisitRate } from "@/lib/client-visit-rate";

type VisitFilterType = ClientListTab;

function isClosedClient(c?: Client | null): boolean {
  if (!c) return false;
  return isClientClosedOrNoSale(c);
}

const NO_SALE_REASONS = [
  { id: "closed", labelAr: "المحل مغلق", labelFr: "Magasin fermé" },
  { id: "has_stock", labelAr: "لديه مخزون كافٍ", labelFr: "Stock suffisant" },
  { id: "fridge_broken", labelAr: "ثلاجة معطلة", labelFr: "Frigo en panne" },
  { id: "owner_absent", labelAr: "غياب صاحب المحل", labelFr: "Propriétaire absent" },
  { id: "payment_issue", labelAr: "رصيد معلق / تأجيل الدفع", labelFr: "Problème de crédit" },
];

function calculateDistanceKm(lat1: number, lon1: number, lat2: number, lon2: number) {
  const R = 6371; // km
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

function getSectorDaySummary(info?: SectorScheduleInfo, isAr = true): string {
  if (!info) return "";
  const days: string[] = [];
  if (info.lundi) days.push(isAr ? "الإثنين" : "Lun");
  if (info.mardi) days.push(isAr ? "الثلاثاء" : "Mar");
  if (info.mercredi) days.push(isAr ? "الأربعاء" : "Mer");
  if (info.jeudi) days.push(isAr ? "الخميس" : "Jeu");
  if (info.vendredi) days.push(isAr ? "الجمعة" : "Ven");
  if (info.samedi) days.push(isAr ? "السبت" : "Sam");
  if (info.dimanche) days.push(isAr ? "الأحد" : "Dim");
  return days.join(", ");
}

function ClientsContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const filterParam = searchParams.get("filter");

  const { agency, seller, isAuthenticated } = useSeller();
  const { language } = useLanguage();
  const isAr = language === "ar";

  const [mounted, setMounted] = useState(false);
  const [clients, setClients] = useState<Client[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [sectorScheduleMap, setSectorScheduleMap] = useState<Record<string, SectorScheduleInfo>>({});
  const [mergedSectorSchedules, setMergedSectorSchedules] = useState<SectorScheduleLike[]>([]);
  const [activeFilter, setActiveFilter] = useState<VisitFilterType>(() => {
    if (filterParam === "TODAY") return "TODAY";
    if (filterParam === "OVERDUE") return "OVERDUE_WEEK";
    if (filterParam === "WEEK") return "WEEK_UNSCHEDULED";
    if (filterParam === "VISITED") return "VISITED";
    if (filterParam === "CLOSED") return "CLOSED";
    return "TODAY";
  });
  const [showQrScanner, setShowQrScanner] = useState(false);
  const [viewMode, toggleViewMode] = useViewMode("clients_list", "cards");

  // GPS Tournée & Proximity State
  const [userLocation, setUserLocation] = useState<{ lat: number; lng: number } | null>(null);
  const [sortByDistance, setSortByDistance] = useState(false);
  const [locatingGps, setLocatingGps] = useState(false);
  const [calibratingClientId, setCalibratingClientId] = useState<string | null>(null);
  const [revealedActionsClientId, setRevealedActionsClientId] = useState<string | null>(null);
  const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPressTriggeredRef = useRef(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  // Quick Visit Modal State
  const [selectedClientForVisit, setSelectedClientForVisit] = useState<Client | null>(null);
  const [visitReasonAr, setVisitReasonAr] = useState<string>(NO_SALE_REASONS[0].labelAr);
  const [customReasonNote, setCustomReasonNote] = useState<string>("");
  const [markAsPermanentlyClosed, setMarkAsPermanentlyClosed] = useState<boolean>(false);
  const [submittingVisit, setSubmittingVisit] = useState(false);
  const [frigoBreakdownCodes, setFrigoBreakdownCodes] = useState<Set<string>>(new Set());

  // Phase 14: MDF Fridge Audit & Temperature Control Modal State
  const [selectedClientForMdf, setSelectedClientForMdf] = useState<Client | null>(null);
  const [mdfCodeFrigo, setMdfCodeFrigo] = useState<string>("");
  const [mdfSerial, setMdfSerial] = useState<string>("");
  const [mdfTempC, setMdfTempC] = useState<string>("4");
  const [mdfStatus, setMdfStatus] = useState<"CONFORME" | "CONCURRENTS" | "NETTOYAGE" | "PANNE">("CONFORME");
  const [mdfProblemType, setMdfProblemType] = useState<string>("");
  const [mdfNote, setMdfNote] = useState<string>("");
  const [mdfGpsLink, setMdfGpsLink] = useState<string>("");
  const [mdfLat, setMdfLat] = useState<number | null>(null);
  const [mdfLng, setMdfLng] = useState<number | null>(null);
  const [locatingMdfGps, setLocatingMdfGps] = useState(false);
  const [mdfSendWa, setMdfSendWa] = useState<boolean>(true);
  const [submittingMdf, setSubmittingMdf] = useState(false);
  const [mdfBootstrap, setMdfBootstrap] = useState<MdfFieldInspectionBootstrap | null>(null);
  const [mdfAuditMap, setMdfAuditMap] = useState<
    Record<string, { tempC: string; status: string; serial: string; codeFrigo?: string; problemType?: string; date: string }>
  >({});

  useEffect(() => {
    try {
      const raw = localStorage.getItem("salges_mdf_audits_v1");
      if (raw) {
        setMdfAuditMap(JSON.parse(raw));
      }
      const cachedBoot = localStorage.getItem("salges_mdf_bootstrap_v1");
      if (cachedBoot) {
        setMdfBootstrap(JSON.parse(cachedBoot));
      }
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    getMdfFieldInspectionBootstrap({
      sellerCode: seller?.seller_code,
      sellerName: seller?.full_name,
    })
      .then((boot) => {
        if (!cancelled && boot) {
          setMdfBootstrap(boot);
          try {
            safeLocalStorageSetItem("salges_mdf_bootstrap_v1", JSON.stringify(boot));
          } catch {}
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [seller?.seller_code, seller?.full_name]);

  const loadClients = useCallback(() => {
    const agId = agency?.id || "11111111-0000-0000-0000-000000000105";
    let cancelled = false;
    setLoading(true);

    getActiveFrigoBreakdowns()
      .then((items) => {
        if (!cancelled && items) {
          const codes = new Set(
            items.filter((it) => !it.traite).map((it) => String(it.refClient))
          );
          setFrigoBreakdownCodes(codes);
        }
      })
      .catch(() => {});

    getClientsByAgency(agency?.code || agency?.name || agId, seller?.seller_code)
      .then((clientsData) => {
        if (!cancelled) {
          setClients(clientsData);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    // Load Seller Sectors Schedule from BOTH /api/sync-sectors and server action
    const ownerCode = seller?.seller_code || "";
    const agKey = agency?.code || agency?.name || agency?.id || "";
    Promise.all([
      ownerCode
        ? fetch(`/api/sync-sectors?ownerCode=${encodeURIComponent(ownerCode)}`, {
            cache: "no-store",
          })
            .then((r) => r.json())
            .catch(() => null)
        : Promise.resolve(null),
      getSellerSectorSchedule(seller?.seller_code, agKey).catch(() => ({})),
    ])
      .then(([secJson, sched]) => {
        if (cancelled) return;
        if (sched) {
          setSectorScheduleMap(sched);
        }

        const merged: SectorScheduleLike[] = [];
        const seen = new Set<string>();
        if (Array.isArray(secJson?.customAffectations)) {
          for (const row of secJson.customAffectations) {
            if (!row?.secteur) continue;
            const k = normalizeSectorKey(row.secteur);
            if (!k || seen.has(k)) continue;
            seen.add(k);
            merged.push(row);
          }
        }
        if (sched && typeof sched === "object") {
          for (const info of Object.values(sched)) {
            if (!info?.secteur) continue;
            const k = normalizeSectorKey(info.secteur);
            if (!k || seen.has(k)) continue;
            seen.add(k);
            merged.push({
              secteur: info.secteur,
              lundi: info.lundi,
              mardi: info.mardi,
              mercredi: info.mercredi,
              jeudi: info.jeudi,
              vendredi: info.vendredi,
              samedi: info.samedi,
              dimanche: info.dimanche,
            });
          }
        }
        setMergedSectorSchedules(merged);
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [agency?.id, agency?.code, agency?.name, seller?.seller_code]);

  useEffect(() => {
    return loadClients();
  }, [loadClients]);

  const availableSectors = useMemo(() => {
    const s = new Set<string>();
    clients.forEach((c) => {
      if (c.sector?.name) s.add(c.sector.name);
    });
    return Array.from(s);
  }, [clients]);

  // Active today sectors computed from local device date (consistent with /sectors & /clients/map)
  const todayDate = getTodayLocalDate();

  const todayActiveSectorsList = useMemo(
    () => getScheduledSectorsForDate(todayDate, mergedSectorSchedules),
    [todayDate, mergedSectorSchedules]
  );

  const todayActiveSectorNames = useMemo(() => {
    const s = new Set<string>();
    todayActiveSectorsList.forEach((sec) => {
      s.add(normalizeSectorKey(sec));
      s.add(sec.toLowerCase());
      s.add(sec.replace(/\s+/g, " ").trim().toLowerCase());
    });
    return s;
  }, [todayActiveSectorsList]);

  const hasTodayScheduledSectors = todayActiveSectorsList.length > 0;

  // Evaluate visit scheduling and status for each client based on sector's checked days
  const clientsWithEvaluation = useMemo(() => {
    return clients.map((c) => {
      const secName = c.sector?.name || "";
      const cleanSecName = secName.replace(/\s+/g, " ").trim();
      const secSched = sectorScheduleMap[secName] || sectorScheduleMap[cleanSecName];

      const customDays =
        secSched && secSched.activeDays && secSched.activeDays.length > 0
          ? (secSched.activeDays as DayOfWeek[])
          : ((c.visit_days as DayOfWeek[]) || undefined);

      const evaluation = evaluateClientVisitStatus({
        lastVisitIso: c.last_visit_at,
        notesOrAddress: `${c.notes || ""} ${c.address || ""}`,
        sectorName: secName,
        schedule: {
          frequency: secSched && secSched.activeDays.length > 0 ? "CUSTOM_DAYS" : ((c.visit_frequency as VisitFrequencyCode) || undefined),
          customDays,
        },
      });

      const normSecKey = normalizeSectorKey(secName);
      const isSecActive = Boolean(normSecKey && todayActiveSectorNames.has(normSecKey));
      const isScheduledToday = hasTodayScheduledSectors
        ? isSecActive
        : Boolean(evaluation.isScheduledToday);

      return {
        client: c,
        eval: evaluation,
        isSectorScheduledToday: isSecActive,
        isScheduledToday,
      };
    });
  }, [clients, sectorScheduleMap, todayActiveSectorNames, hasTodayScheduledSectors]);

  // Calculate live tab counters + Phase 11 Coverage & Hit Rate KPIs
  const counters = useMemo(() => {
    const tabCounts = computeClientListCounters(clientsWithEvaluation, todayDate);
    let salesVisits = 0;
    let noSaleVisits = 0;
    clientsWithEvaluation.forEach(({ client: c, eval: ev }) => {
      if (c.last_visit_outcome === "NO_SALE") {
        noSaleVisits++;
      } else if (ev.isVisitedToday) {
        salesVisits++;
      }
    });

    const hitRatePct =
      tabCounts.visited > 0
        ? Math.min(100, Math.round((salesVisits / tabCounts.visited) * 100))
        : 0;

    return {
      activeTotal: tabCounts.activeTotal,
      overdueWeek: tabCounts.overdueWeek,
      today: tabCounts.today,
      weekUnscheduled: tabCounts.weekUnscheduled,
      visited: tabCounts.visited,
      closed: tabCounts.closed,
      salesVisits,
      noSaleVisits,
      totalScheduledToday: tabCounts.totalScheduledToday,
      coveragePct: tabCounts.coveragePct,
      hitRatePct,
    };
  }, [clientsWithEvaluation, todayDate]);

  // Handler for GPS Distance Sorting
  const handleSortByGps = () => {
    if (sortByDistance) {
      setSortByDistance(false);
      toast.info(isAr ? "تم إلغاء الترتيب حسب المسافة" : "Tri par distance désactivé");
      return;
    }

    if (!navigator.geolocation) {
      setSortByDistance(true);
      toast.info(isAr ? "تم تقديم الزبائن المزوّدين بإحداثيات GPS أولاً" : "Trié par présence GPS");
      return;
    }

    setLocatingGps(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocatingGps(false);
        setUserLocation({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setSortByDistance(true);
        toast.success(
          isAr
            ? "تم تحديد موقعك وترتيب الزبائن حسب الأقرب جغرافياً 📍"
            : "Clients triés par proximité GPS 📍"
        );
      },
      () => {
        setLocatingGps(false);
        setSortByDistance(true);
        toast.info(
          isAr
            ? "تعذر جلب موقعك الدقيق، تم ترتيب الزبائن المزوّدين بـ GPS أولاً"
            : "Clients avec GPS affichés en tête de liste"
        );
      },
      { timeout: 6000, enableHighAccuracy: true }
    );
  };

  // Open direct Google Maps / Waze direction
  const openGpsNavigation = (e: React.MouseEvent, client: Client) => {
    e.stopPropagation();
    if (client.latitude && client.longitude) {
      const url = `https://www.google.com/maps/dir/?api=1&destination=${client.latitude},${client.longitude}`;
      window.open(url, "_blank");
    } else {
      const q = encodeURIComponent(`${client.name} ${client.address || client.sector?.name || "Nador"}`);
      const url = `https://www.google.com/maps/search/?api=1&query=${q}`;
      window.open(url, "_blank");
    }
  };

  // One-click GPS Calibration for a Client Store
  const handleCalibrateClientGps = async (e: React.MouseEvent, client: Client) => {
    e.stopPropagation();
    if (!navigator.geolocation) {
      toast.error(isAr ? "المتصفح لا يدعم تحديد الموقع GPS" : "Géolocalisation non supportée");
      return;
    }

    setCalibratingClientId(client.id);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const lat = Number(pos.coords.latitude.toFixed(6));
          const lng = Number(pos.coords.longitude.toFixed(6));
          setUserLocation({ lat, lng });
          await updateClientGpsLocation({
            clientId: client.id,
            latitude: lat,
            longitude: lng,
          });
          setClients((prev) =>
            prev.map((c) => (c.id === client.id ? { ...c, latitude: lat, longitude: lng } : c))
          );
          toast.success(
            isAr
              ? `تم تثبيت موقع المحل "${client.name}" بنجاح (${lat.toFixed(4)}, ${lng.toFixed(4)}) 📍`
              : `Position GPS calibrée pour ${client.name} 📍`
          );
        } catch {
          toast.error(isAr ? "تعذر حفظ إحداثيات المحل" : "Erreur de sauvegarde GPS");
        } finally {
          setCalibratingClientId(null);
        }
      },
      () => {
        setCalibratingClientId(null);
        toast.error(
          isAr
            ? "تعذر التقاط إشارة GPS. يرجى تفعيل الموقع على الجهاز."
            : "Impossible de capter le signal GPS."
        );
      },
      { timeout: 6000, enableHighAccuracy: true }
    );
  };

  // Filter and sort clients (Closed shops are separated from active client views)
  const filteredList = useMemo(() => {
    const statusScoped =
      activeFilter === "CLOSED"
        ? clientsWithEvaluation.filter(({ client }) => isClosedClient(client))
        : clientsWithEvaluation.filter(({ client }) => !isClosedClient(client));

    const afterSearch = searchQuery.trim()
      ? statusScoped.filter(({ client: c }) => {
          const q = searchQuery.trim().toLowerCase();
          return (
            c.name.toLowerCase().includes(q) ||
            c.code.toLowerCase().includes(q) ||
            (c.address && c.address.toLowerCase().includes(q)) ||
            (c.notes && c.notes.toLowerCase().includes(q)) ||
            (c.phone && c.phone.toLowerCase().includes(q)) ||
            (c.sector && c.sector.name && c.sector.name.toLowerCase().includes(q))
          );
        })
      : statusScoped;

    const afterTab = filterClientsForTab(afterSearch, activeFilter, todayDate);

    if (!sortByDistance) {
      return afterTab;
    }

    const withGps = [...afterTab].filter(
      (item) => item.client.latitude != null && item.client.longitude != null
    );
    const withoutGps = afterTab.filter(
      (item) => item.client.latitude == null || item.client.longitude == null
    );

    withGps.sort((a, b) => {
      const distA = calculateDistanceKm(
        userLocation!.lat,
        userLocation!.lng,
        a.client.latitude!,
        a.client.longitude!
      );
      const distB = calculateDistanceKm(
        userLocation!.lat,
        userLocation!.lng,
        b.client.latitude!,
        b.client.longitude!
      );
      return distA - distB;
    });

    // Show nearest 3 clients with GPS first, then remaining with GPS, then without GPS
    return [...withGps.slice(0, 3), ...withGps.slice(3), ...withoutGps];
  }, [clientsWithEvaluation, searchQuery, activeFilter, sortByDistance, userLocation]);

  // Multi-Stop Google Maps Route for Today's Unvisited Scheduled Clients
  const openMultiStopTourneeRoute = () => {
    const stops = filteredList
      .filter(({ client, eval: ev }) => !ev.isVisitedToday && client.latitude != null && client.longitude != null)
      .slice(0, 9)
      .map(({ client }) => `${client.latitude},${client.longitude}`);

    if (stops.length === 0) {
      toast.info(
        isAr
          ? "لا يوجد زبائن بإحداثيات GPS في القائمة الحالية لإنشاء المسار"
          : "Aucun client avec coordonnées GPS dans la liste actuelle"
      );
      return;
    }

    const destination = stops[stops.length - 1];
    const waypoints = stops.slice(0, -1).join("|");
    const originParam = userLocation ? `&origin=${userLocation.lat},${userLocation.lng}` : "";
    const waypointsParam = waypoints ? `&waypoints=${encodeURIComponent(waypoints)}` : "";
    const url = `https://www.google.com/maps/dir/?api=1${originParam}&destination=${encodeURIComponent(destination)}${waypointsParam}&travelmode=driving`;
    window.open(url, "_blank");
  };

  const handleScan = async (decodedText: string) => {
    setShowQrScanner(false);
    
    // Search across ALL clients by QR code/barcode (not just agency-filtered list)
    const foundClient = await findClientByScanCode(decodedText);
    if (foundClient) {
      toast.success(
        isAr
          ? `تم العثور على الزبون: ${foundClient.name}`
          : `Client trouvé: ${foundClient.name}`
      );
      router.push(`/sales/new?clientId=${encodeURIComponent(foundClient.id)}`);
      return;
    }
    
    // Fallback: set search query to filter local list
    setSearchQuery(decodedText);
    toast.info(
      isAr
        ? "لم يتم العثور على الزبون في قاعدة البيانات الكاملة، جاري البحث في القائمة الحالية..."
        : "Client non trouvé dans la base complète, recherche dans la liste courante..."
    );
  };

  const handleClientClick = (client: Client) => {
    router.push(`/sales/new?clientId=${encodeURIComponent(client.id)}`);
  };

  const handleOpenVisitModal = (e: React.MouseEvent, client: Client) => {
    e.stopPropagation();
    setSelectedClientForVisit(client);
    setVisitReasonAr(NO_SALE_REASONS[0].labelAr);
    setCustomReasonNote("");
    setMarkAsPermanentlyClosed(false);
  };

  const handleToggleShopStatusFromPos = async (
    e: React.MouseEvent,
    client: Client,
    nextStatus: "ACTIF" | "FERME"
  ) => {
    e.stopPropagation();
    try {
      await updateClientShopStatus({
        clientId: client.id,
        shopStatus: nextStatus,
        reason: nextStatus === "FERME" ? "Magasin fermé signalé depuis POS" : null,
      });
      toast.success(
        nextStatus === "ACTIF"
          ? isAr
            ? `🟢 تم إعادة فتح المحل "${client.name}" وإرجاعه لقائمة الزبناء النشطين`
            : `🟢 "${client.name}" réactivé dans les clients actifs`
          : isAr
          ? `🔒 تم فصل المحل المغلق "${client.name}" عن الزبناء النشطين`
          : `🔒 "${client.name}" déplacé vers les magasins fermés`
      );
      loadClients();
    } catch {
      toast.error(isAr ? "تعذر تحديث حالة المحل" : "Erreur mise à jour statut magasin");
    }
  };

  const handleConfirmNoSaleVisit = async () => {
    if (!selectedClientForVisit) return;
    setSubmittingVisit(true);

    try {
      const finalReason = customReasonNote.trim()
        ? `${visitReasonAr} - ${customReasonNote.trim()}`
        : visitReasonAr;

      let lat: number | undefined;
      let lng: number | undefined;
      if (typeof window !== "undefined" && "geolocation" in navigator) {
        try {
          const pos = await new Promise<GeolocationPosition>((resolve, reject) => {
            navigator.geolocation.getCurrentPosition(resolve, reject, { timeout: 2500 });
          });
          lat = pos.coords.latitude;
          lng = pos.coords.longitude;
        } catch {
          // GPS optional
        }
      }

      await recordClientVisit({
        clientId: selectedClientForVisit.id,
        outcome: "NO_SALE",
        reasonAr: finalReason,
        gpsLat: lat,
        gpsLng: lng,
      });

      if (markAsPermanentlyClosed) {
        await updateClientShopStatus({
          clientId: selectedClientForVisit.id,
          shopStatus: "FERME",
          reason: finalReason,
        });
      }

      // Phase 11: Persist Non-Sale Visit to Daily Ledger for Clôture Z & Hit Rate KPI
      try {
        const rawLogs = localStorage.getItem("salges_daily_visits_log_v1");
        const parsedLogs = rawLogs ? JSON.parse(rawLogs) : [];
        const list = Array.isArray(parsedLogs) ? parsedLogs : [];
        const now = new Date();
        list.unshift({
          id: `VIS-${Date.now()}`,
          date: now.toISOString().split("T")[0],
          time: now.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }),
          clientId: selectedClientForVisit.id,
          clientCode: selectedClientForVisit.code,
          clientName: selectedClientForVisit.name,
          sector: selectedClientForVisit.sector?.name || "",
          outcome: "NO_SALE",
          reasonAr: finalReason,
          gpsLat: lat,
          gpsLng: lng,
          sellerCode: seller?.seller_code || "",
        });
        safeLocalStorageSetItem("salges_daily_visits_log_v1", JSON.stringify(list.slice(0, 300)));
      } catch {
        // ignore storage error
      }

      // Dispatch alert and record breakdown if a fridge failure is reported
      if (finalReason.includes("ثلاجة") || finalReason.toLowerCase().includes("frigo")) {
        recordFrigoBreakdownFromPda({
          refClient: selectedClientForVisit.code || selectedClientForVisit.id,
          clientNom: selectedClientForVisit.name,
          clientTel: selectedClientForVisit.phone || "",
          clientAdresse: selectedClientForVisit.address || "",
          secteur: selectedClientForVisit.sector?.name || "",
          vendeur: seller?.full_name || seller?.seller_code || "",
          obsFrigo: finalReason,
          latitude: lat || undefined,
          longitude: lng || undefined,
        }).catch(() => {});

        fetch("/api/telegram/alert", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: `❄️ Signalement Panne Frigo Danone — ${selectedClientForVisit.name}`,
            type: "PANNE_FRIGO_MDF",
            severity: "warning",
            agency: agency?.name || agency?.code || "-",
            user: seller?.full_name || seller?.seller_code || "-",
            message: `Client: ${selectedClientForVisit.name} (#${selectedClientForVisit.code})\nSecteur: ${selectedClientForVisit.sector?.name || "-"}\nTél: ${selectedClientForVisit.phone || "-"}\nMotif déclaré: ${finalReason}`,
          }),
        }).catch(() => {});
      }

      toast.success(
        markAsPermanentlyClosed
          ? isAr
            ? `🔒 تم تسجيل الزيارة وتصنيف المحل "${selectedClientForVisit.name}" كمغلق نهائياً`
            : `🔒 Visite enregistrée et "${selectedClientForVisit.name}" déplacé vers Fermés`
          : isAr
          ? `تم تسجيل الزيارة للزبون ${selectedClientForVisit.name} بدون مبيعات`
          : `Visite enregistrée pour ${selectedClientForVisit.name}`
      );

      loadClients();
      setSelectedClientForVisit(null);
    } catch {
      toast.error(isAr ? "تعذر حفظ الزيارة" : "Erreur lors de l'enregistrement de la visite");
    } finally {
      setSubmittingVisit(false);
    }
  };

  // Phase 14: Open & Confirm MDF Fridge Audit Modal
  const handleOpenMdfModal = (e: React.MouseEvent, client: Client) => {
    e.stopPropagation();
    const existing = mdfAuditMap[client.id];
    const clientCodeStr = String(client.code || "").trim();
    const embeddedCode =
      (client.fridge_number || "").trim() ||
      extractFridgeCodeFromText(client.name) ||
      extractFridgeCodeFromText(client.ice) ||
      "";
    const refEntry =
      (clientCodeStr && mdfBootstrap?.frigoByClientCode?.[clientCodeStr]) ||
      (embeddedCode && mdfBootstrap?.frigoByCode?.[embeddedCode.toUpperCase()]) ||
      null;

    const resolvedCode = existing?.codeFrigo || refEntry?.codeFrigo || embeddedCode || "";
    const resolvedSerial =
      existing?.serial ||
      refEntry?.serialFrigo ||
      (resolvedCode ? "" : `MDF-${client.code}`);

    const initialLat = client.latitude ?? userLocation?.lat ?? null;
    const initialLng = client.longitude ?? userLocation?.lng ?? null;
    const initialGpsLink = resolveMdfMapsLink({
      address: client.address,
      latitude: initialLat,
      longitude: initialLng,
    });

    setSelectedClientForMdf(client);
    setMdfCodeFrigo(resolvedCode);
    setMdfSerial(resolvedSerial);
    setMdfTempC(existing?.tempC || "4");
    setMdfStatus((existing?.status as "CONFORME" | "CONCURRENTS" | "NETTOYAGE" | "PANNE") || "CONFORME");
    setMdfProblemType(existing?.problemType || "");
    setMdfNote("");
    setMdfLat(initialLat);
    setMdfLng(initialLng);
    setMdfGpsLink(initialGpsLink);
    setMdfSendWa(mdfBootstrap?.autoSendOnSave !== false);

    // Refresh Responsible WhatsApp number in case Desktop just updated it
    getMdfFieldInspectionBootstrap({
      sellerCode: seller?.seller_code,
      sellerName: seller?.full_name,
    })
      .then((boot) => {
        if (boot) {
          setMdfBootstrap(boot);
          try {
            safeLocalStorageSetItem("salges_mdf_bootstrap_v1", JSON.stringify(boot));
          } catch {}
        }
      })
      .catch(() => {});
  };

  const handleCaptureMdfGps = () => {
    if (!navigator.geolocation) {
      toast.error(isAr ? "خدمة GPS غير متوفرة في هذا الجهاز" : "GPS non supporté");
      return;
    }
    setLocatingMdfGps(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lng = Number(pos.coords.longitude.toFixed(6));
        setMdfLat(lat);
        setMdfLng(lng);
        setMdfGpsLink(`https://www.google.com/maps?q=${lat},${lng}`);
        setLocatingMdfGps(false);
        if (selectedClientForMdf) {
          updateClientGpsLocation({
            clientId: selectedClientForMdf.id,
            latitude: lat,
            longitude: lng,
          }).catch(() => {});
        }
        toast.success(isAr ? "تم التقاط موقع الثلاجة GPS بنجاح 📍" : "Position GPS capturée 📍");
      },
      () => {
        setLocatingMdfGps(false);
        toast.error(isAr ? "تعذر التقاط إشارة GPS، تأكد من تفعيل الموقع" : "Impossible d'obtenir le signal GPS");
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const handleConfirmMdfAudit = async () => {
    if (!selectedClientForMdf) return;
    setSubmittingMdf(true);

    try {
      const targetClient = selectedClientForMdf;
      const nowDate = new Date().toISOString().split("T")[0];
      const cleanCodeFrigo = mdfCodeFrigo.trim();
      const cleanSerial = mdfSerial.trim() || (cleanCodeFrigo ? "" : `MDF-${targetClient.code}`);
      const tempVal = parseFloat(mdfTempC);
      const hasHighTemp = !isNaN(tempVal) && tempVal >= 8;
      const hasProblem =
        mdfStatus !== "CONFORME" || Boolean(mdfProblemType.trim()) || hasHighTemp;

      const effectiveProblem = (() => {
        const pType = mdfProblemType.trim();
        const note = mdfNote.trim();
        if (pType && note && note.toLowerCase() !== pType.toLowerCase()) {
          return `${pType} (${note})`;
        }
        if (pType) return pType;
        if (mdfStatus === "PANNE") return note || "PANNE FRIGO";
        if (mdfStatus === "CONCURRENTS") return note ? `PRODUITS CONCURRENTS (${note})` : "PRODUITS CONCURRENTS";
        if (mdfStatus === "NETTOYAGE") return note ? `BESOIN NETTOYAGE (${note})` : "BESOIN NETTOYAGE";
        if (hasHighTemp) return note ? `TEMPÉRATURE ${mdfTempC}°C (${note})` : `TEMPÉRATURE ÉLEVÉE (${mdfTempC}°C)`;
        return note ? `CONTRÔLE OK ${mdfTempC}°C (${note})` : `CONTRÔLE CONFORME (${mdfTempC}°C)`;
      })();

      const sellerName =
        seller?.full_name || agency?.name || seller?.seller_code || agency?.code || "MDF";
      const sellerTel = mdfBootstrap?.sellerPhone || "";
      const responsablePhone = (mdfBootstrap?.responsablePhone || "").trim();

      const waMessage = buildMdfWhatsAppReportMessage({
        refClient: targetClient.code || targetClient.id,
        clientNom: targetClient.name,
        clientTel: targetClient.phone || "",
        clientAdresse: targetClient.address || "",
        codeFrigo: cleanCodeFrigo,
        serialFrigo: cleanSerial,
        typePanne: effectiveProblem,
        gpsLink: mdfGpsLink,
        latitude: mdfLat ?? targetClient.latitude,
        longitude: mdfLng ?? targetClient.longitude,
        vendeurNom: sellerName,
        vendeurTel: sellerTel,
      });

      // Open WhatsApp addressed STRICTLY to the Responsible's phone configured in Desktop (never client phone)
      let waDispatched = false;
      if (mdfSendWa) {
        const waUrl = buildResponsableMdfWhatsAppUrl(responsablePhone, waMessage);
        if (waUrl) {
          waDispatched = true;
          if (!mdfBootstrap?.hasServerWebhook && typeof window !== "undefined") {
            window.open(waUrl, "_blank");
          }
          fetch("/api/whatsapp/mdf-alert", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              message: waMessage,
              refClient: targetClient.code || targetClient.id,
              clientNom: targetClient.name,
              clientTel: targetClient.phone || "",
              clientAdresse: targetClient.address || "",
              codeFrigo: cleanCodeFrigo,
              serialFrigo: cleanSerial,
              typePanne: effectiveProblem,
              gpsLink: mdfGpsLink,
              latitude: mdfLat ?? targetClient.latitude,
              longitude: mdfLng ?? targetClient.longitude,
              vendeurNom: sellerName,
              vendeurTel: sellerTel,
            }),
          }).catch(() => {});
        }
      }

      const nextMap = {
        ...mdfAuditMap,
        [targetClient.id]: {
          codeFrigo: cleanCodeFrigo,
          serial: cleanSerial || cleanCodeFrigo || `MDF-${targetClient.code}`,
          tempC: mdfTempC,
          status: hasProblem && mdfStatus === "CONFORME" ? "PANNE" : mdfStatus,
          problemType: effectiveProblem,
          date: nowDate,
        },
      };
      setMdfAuditMap(nextMap);
      try {
        safeLocalStorageSetItem("salges_mdf_audits_v1", JSON.stringify(nextMap));
      } catch {
        // ignore
      }

      if (hasProblem) {
        setFrigoBreakdownCodes((prev) => {
          const next = new Set(prev);
          next.add(String(targetClient.code));
          return next;
        });
      }

      await recordFrigoAuditAndBreakdownFromPda({
        refClient: targetClient.code || targetClient.id,
        clientNom: targetClient.name,
        clientTel: targetClient.phone || "",
        clientAdresse: targetClient.address || "",
        secteur: targetClient.sector?.name || "",
        vendeur: sellerName,
        vendeurTel: sellerTel,
        codeFrigo: cleanCodeFrigo,
        serialFrigo: cleanSerial,
        tempC: mdfTempC,
        auditStatus: hasProblem && mdfStatus === "CONFORME" ? "PANNE" : mdfStatus,
        typePanne: effectiveProblem,
        note: mdfNote.trim(),
        latitude: mdfLat ?? targetClient.latitude ?? undefined,
        longitude: mdfLng ?? targetClient.longitude ?? undefined,
        gpsLink: mdfGpsLink || undefined,
        whatsappSentToResponsable: waDispatched,
        source: "POS_AUDIT",
      });

      if (hasProblem) {
        fetch("/api/telegram/alert", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: `🚨 Alerte Audit Frigo MDF (${effectiveProblem}) — ${targetClient.name}`,
            type: "AUDIT_FRIGO_MDF",
            severity: "warning",
            agency: agency?.name || agency?.code || "-",
            user: sellerName,
            message: waMessage,
          }),
        }).catch(() => {});
      }

      if (mdfSendWa && !responsablePhone) {
        toast.warning(
          isAr
            ? "تم حفظ التقرير في شاشة التتبع (Parc Frigos MDF)، يرجى تحديد رقم واتساب المسؤول من نسخة المكتب لتفعيل الإرسال"
            : "Rapport enregistré dans Parc Frigos MDF. Configurez le N° WhatsApp du responsable sur SALGES Desktop."
        );
      } else if (hasProblem) {
        toast.warning(
          isAr
            ? `تم حفظ التقرير في شاشة التتبع وإرسال الإشعار إلى واتساب المسؤول ❄️`
            : `Rapport MDF enregistré et transmis au WhatsApp du responsable ❄️`
        );
      } else {
        toast.success(
          isAr
            ? `تم حفظ تقرير فحص ثلاجة دانون (${mdfTempC}°C) بنجاح ❄️`
            : `Audit Frigo MDF (${mdfTempC}°C) enregistré ❄️`
        );
      }

      setSelectedClientForMdf(null);
    } finally {
      setSubmittingMdf(false);
    }
  };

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
              <ViewModeToggle viewMode={viewMode} onToggle={() => toggleViewMode()} isAr={isAr} />
              <button
                type="button"
                onClick={() => router.push("/clients/new")}
                className={POS_HEADER_PILL_BTN_CLASS}
              >
                + {isAr ? "جديد" : "Nouveau"}
              </button>
            </>
          }
          bottomBar={
            <div className="max-w-lg mx-auto w-full grid grid-cols-5 text-[11px] font-medium">
              <button
                type="button"
                onClick={() => setActiveFilter("OVERDUE_WEEK")}
                title={isAr ? "تمت زيارته منذ أكثر من 3 أيام" : "Visité il y a plus de 3 jours"}
                className={`py-2 px-1 text-center transition flex flex-col items-center gap-0.5 cursor-pointer ${
                  activeFilter === "OVERDUE_WEEK"
                    ? "bg-white dark:bg-slate-900 text-rose-700 dark:text-rose-400 font-extrabold shadow-xs"
                    : "text-white/85 hover:bg-white/10"
                }`}
              >
                <span className="flex items-center gap-1">
                  <span>{isAr ? "متأخر" : "Retard"}</span>
                  {counters.overdueWeek > 0 && (
                    <span className="w-1.5 h-1.5 rounded-full bg-rose-400" />
                  )}
                </span>
                <span className="text-[10px] font-mono font-bold">({counters.overdueWeek})</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveFilter("TODAY")}
                title={isAr ? "زبناء مبرمج زيارتهم اليوم ولم تتم الزيارة بعد" : "Programmés aujourd'hui non encore visités"}
                className={`py-2 px-1 text-center transition flex flex-col items-center gap-0.5 relative cursor-pointer ${
                  activeFilter === "TODAY"
                    ? "bg-white dark:bg-slate-900 text-amber-700 dark:text-amber-400 font-extrabold shadow-xs"
                    : "text-white/85 hover:bg-white/10"
                }`}
              >
                <span className="flex items-center gap-1">
                  <span>{isAr ? "اليوم" : "Aujourd'hui"}</span>
                  {counters.today > 0 && (
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />
                  )}
                </span>
                <span className="text-[10px] font-mono font-bold">({counters.today})</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveFilter("WEEK_UNSCHEDULED")}
                title={
                  isAr
                    ? "غير مبرمج اليوم وتمت زيارته خلال هذا الأسبوع"
                    : "Non programmé aujourd'hui et visité cette semaine"
                }
                className={`py-2 px-1 text-center transition flex flex-col items-center gap-0.5 cursor-pointer ${
                  activeFilter === "WEEK_UNSCHEDULED"
                    ? "bg-white dark:bg-slate-900 text-[#0052ab] dark:text-sky-400 font-extrabold shadow-xs"
                    : "text-white/85 hover:bg-white/10"
                }`}
              >
                <span className="truncate max-w-full">{isAr ? "خلال الأسبوع" : "Cette sem."}</span>
                <span className="text-[10px] font-mono font-bold">({counters.weekUnscheduled})</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveFilter("VISITED")}
                className={`py-2 px-1 text-center transition flex flex-col items-center gap-0.5 cursor-pointer ${
                  activeFilter === "VISITED"
                    ? "bg-white dark:bg-slate-900 text-emerald-700 dark:text-emerald-400 font-extrabold shadow-xs"
                    : "text-white/85 hover:bg-white/10"
                }`}
              >
                <span className="truncate max-w-full">{isAr ? "تمت زيارتهم" : "Visités"}</span>
                <span className="text-[10px] font-mono font-bold">({counters.visited})</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveFilter("CLOSED")}
                title={
                  isAr
                    ? "محل مغلق أو عدم بيع رغم حضور البائع (العين الحمراء)"
                    : "Magasin fermé ou non-vente signalée"
                }
                className={`py-2 px-1 text-center transition flex flex-col items-center gap-0.5 cursor-pointer ${
                  activeFilter === "CLOSED"
                    ? "bg-white dark:bg-slate-900 text-rose-700 dark:text-rose-400 font-extrabold shadow-xs"
                    : "text-white/85 hover:bg-white/10"
                }`}
              >
                <span>{isAr ? "مغلق" : "Fermés"}</span>
                <span className="text-[10px] font-mono font-bold">({counters.closed})</span>
              </button>
            </div>
          }
        />

        {/* Client Cards List */}
        <div className="flex-1 overflow-y-auto px-3 pt-2.5 pb-6 space-y-2.5 max-w-lg mx-auto w-full">
          {/* Ergonomic Search + QR + GPS Nearest Bar */}
          <div className="flex items-center gap-2">
            <div className="flex-1 h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 shadow-2xs flex items-center gap-2 focus-within:border-sky-500">
              <Search className="h-4 w-4 text-slate-400 shrink-0" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={isAr ? "بحث بالاسم، الكود، الهاتف أو السكتور..." : "Rechercher client, code, secteur..."}
                className="w-full bg-transparent text-xs font-medium text-slate-900 dark:text-slate-100 placeholder:text-slate-400 outline-none"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  className="text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => setShowQrScanner(true)}
              className="h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[#0052ab] dark:text-sky-400 hover:bg-sky-50 dark:hover:bg-slate-800 shadow-2xs flex items-center justify-center gap-1 text-xs font-bold cursor-pointer active:scale-95 transition shrink-0"
              title={isAr ? "مسح باركود / QR الزبون" : "Scanner QR Client"}
            >
              <ScanBarcode className="h-4 w-4" />
              <span>QR</span>
            </button>

            <button
              type="button"
              onClick={handleSortByGps}
              disabled={locatingGps}
              className={`h-10 px-3 rounded-xl border shadow-2xs flex items-center justify-center gap-1 text-xs font-bold cursor-pointer active:scale-95 transition shrink-0 ${
                sortByDistance
                  ? "bg-sky-600 border-sky-600 text-white"
                  : "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
              }`}
              title={isAr ? "ترتيب حسب الأقرب GPS" : "Trier par proximité GPS"}
            >
              {locatingGps ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <MapPin className="h-3.5 w-3.5" />
              )}
              <span>{isAr ? "الأقرب" : "GPS"}</span>
            </button>
          </div>

          {/* Closed Shops Info Banner */}
          {!loading && activeFilter === "CLOSED" && (
            <div className="rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 px-3 py-2 text-xs text-rose-900 dark:text-rose-200 flex items-center justify-between gap-2 shadow-2xs">
              <div className="flex items-center gap-2 font-bold">
                <Lock className="w-4 h-4 text-rose-600 shrink-0" />
                <span>
                  {isAr
                    ? "محلات مغلقة أو تم تسجيل عدم البيع عبر العين الحمراء في شاشة البيع المباشر"
                    : "Magasins fermés ou non-ventes signalées via l'icône œil rouge"}
                </span>
              </div>
              <span className="font-mono font-bold bg-white dark:bg-slate-900 px-2 py-0.5 rounded border border-rose-200 dark:border-rose-800">
                {filteredList.length}
              </span>
            </div>
          )}

          {/* Tournée Progress, Coverage & Hit Rate KPI Banner */}
          {!loading && activeFilter !== "CLOSED" && filteredList.length > 0 && (
            <div className="rounded-2xl border border-sky-200/80 dark:border-sky-900/60 bg-white dark:bg-slate-900 p-3 shadow-2xs space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <Compass className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
                    <span className="text-xs font-extrabold text-slate-900 dark:text-slate-100">
                      {isAr
                        ? `مسار الجولة اليومية (${counters.visited}/${counters.totalScheduledToday} منجز)`
                        : `Tournée du jour (${counters.visited}/${counters.totalScheduledToday} visités)`}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                    {isAr
                      ? `${filteredList.filter((i) => i.client.latitude && i.client.longitude).length} زبون بـ GPS • بيع: ${counters.salesVisits} | بدون بيع: ${counters.noSaleVisits}`
                      : `${filteredList.filter((i) => i.client.latitude && i.client.longitude).length} GPS • Ventes: ${counters.salesVisits} | Non-Vente: ${counters.noSaleVisits}`}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={openMultiStopTourneeRoute}
                  className="shrink-0 px-3 py-1.5 rounded-xl bg-[#0284c7] hover:bg-[#0369a1] text-white font-bold text-[11px] shadow-2xs flex items-center gap-1 cursor-pointer transition"
                >
                  <Navigation className="w-3.5 h-3.5" />
                  <span>{isAr ? "خريطة المسار" : "Itinéraire"}</span>
                </button>
              </div>

              {/* Phase 11: Taux de Couverture & Hit Rate KPI Mini-Cards */}
              <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                <div className="rounded-xl bg-sky-50/70 dark:bg-sky-950/30 border border-sky-200/70 dark:border-sky-800/60 px-2.5 py-2 flex items-center justify-between">
                  <div>
                    <p className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                      {isAr ? "نسبة التغطية" : "Taux de Couverture"}
                    </p>
                    <p className="text-xs font-extrabold text-sky-800 dark:text-sky-300 font-mono">
                      {counters.coveragePct}%{" "}
                      <span className="text-[10px] font-normal text-slate-500 dark:text-slate-400">
                        ({counters.visited}/{counters.totalScheduledToday})
                      </span>
                    </p>
                  </div>
                  <div className="w-8 h-8 rounded-full bg-sky-100 dark:bg-sky-900/60 text-sky-700 dark:text-sky-300 flex items-center justify-center text-[10px] font-extrabold">
                    {counters.coveragePct}%
                  </div>
                </div>

                <div className="rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/70 dark:border-emerald-800/60 px-2.5 py-2 flex items-center justify-between">
                  <div>
                    <p className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                      {isAr ? "نسبة النجاح" : "Hit Rate (Succès)"}
                    </p>
                    <p className="text-xs font-extrabold text-emerald-700 dark:text-emerald-300 font-mono">
                      {counters.hitRatePct}%{" "}
                      <span className="text-[10px] font-normal text-slate-500 dark:text-slate-400">
                        ({counters.salesVisits}/{counters.visited || 0})
                      </span>
                    </p>
                  </div>
                  <div className="w-8 h-8 rounded-full bg-emerald-100 dark:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300 flex items-center justify-center text-[10px] font-extrabold">
                    {counters.hitRatePct}%
                  </div>
                </div>
              </div>
            </div>
          )}

          {loading ? (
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
                {activeFilter === "CLOSED"
                  ? isAr
                    ? "لا يوجد أي محل مغلق أو مسجل بدون بيع حالياً."
                    : "Aucun magasin fermé ou sans vente actuellement."
                  : activeFilter === "OVERDUE_WEEK"
                  ? isAr
                    ? "ممتاز! لا يوجد أي زبون متأخر منذ أكثر من 3 أيام."
                    : "Aucun client non visité depuis plus de 3 jours."
                  : activeFilter === "WEEK_UNSCHEDULED"
                  ? isAr
                    ? "لا يوجد زبناء غير مبرمجين اليوم وتمت زيارتهم خلال هذا الأسبوع."
                    : "Aucun client non programmé aujourd'hui visité cette semaine."
                  : activeFilter === "TODAY"
                  ? isAr
                    ? "لا توجد زيارات متبقية مبرمجة لليوم."
                    : "Toutes les visites du jour sont traitées."
                  : isAr
                  ? "لا يوجد زبناء تمت زيارتهم اليوم بعد."
                  : "Aucun client visité aujourd'hui."}
              </p>
            </div>
          ) : viewMode === "table" ? (
            <div className="bg-white rounded-2xl border border-zinc-200 shadow-2xs overflow-x-auto">
              <table className="w-full min-w-0 border-collapse text-xs">
                <thead>
                  <tr className="bg-zinc-50 border-b border-zinc-200">
                    <th className="px-2 py-2 text-start text-[10px] font-bold text-zinc-500 uppercase">{isAr ? "الزبون / السكتور" : "Client / Secteur"}</th>
                    <th className="px-1.5 py-2 text-center text-[10px] font-bold text-zinc-500 uppercase">{isAr ? "الحالة" : "Statut"}</th>
                    <th className="px-1.5 py-2 text-end text-[10px] font-bold text-zinc-500 uppercase">{isAr ? "الرصيد" : "Solde"}</th>
                    <th className="px-1.5 py-2 text-center text-[10px] font-bold text-zinc-500 uppercase">{isAr ? "إجراء" : "Act."}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {filteredList.map(({ client, eval: ev }) => {
                    const closed = isClosedClient(client);
                    const hasGps =
                      typeof client.latitude === "number" &&
                      typeof client.longitude === "number" &&
                      Number.isFinite(client.latitude) &&
                      Number.isFinite(client.longitude) &&
                      (client.latitude !== 0 || client.longitude !== 0);
                    return (
                      <tr
                        key={client.id}
                        onClick={() => handleClientClick(client)}
                        className={`cursor-pointer hover:bg-sky-50/40 ${closed ? "bg-rose-50/40" : ev.isVisitedToday ? "bg-emerald-50/30" : ""}`}
                      >
                        <td className="px-2 py-2 max-w-[140px]">
                          <p className="font-bold text-zinc-900 truncate">
                            <span className="font-mono text-[#0059b3]">#{client.code}</span> {client.name}
                          </p>
                          <div className="flex items-center gap-1 flex-wrap">
                            <span className="text-[10px] text-zinc-500 truncate">
                              {client.sector?.name || "-"}
                            </span>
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
                            <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-800">{isAr ? "مغلق" : "Fermé"}</span>
                          ) : ev.isVisitedToday ? (
                            <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">{isAr ? "زار" : "Visité"}</span>
                          ) : ev.isOverdue ? (
                            <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-red-100 text-red-800">{isAr ? "متأخر" : "Retard"}</span>
                          ) : (
                            <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-zinc-100 text-zinc-600">{isAr ? "نشط" : "Actif"}</span>
                          )}
                        </td>
                        <td className="px-1.5 py-2 text-end font-mono font-bold text-zinc-800 whitespace-nowrap">
                          {Number(client.balance || 0).toFixed(0)} DH
                        </td>
                        <td className="px-1.5 py-2 text-center whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={(e) => handleOpenMdfModal(e, client)}
                              className={`p-1 rounded-lg border cursor-pointer ${
                                mdfAuditMap[client.id]?.status === "PANNE"
                                  ? "bg-red-50 text-red-700 border-red-300"
                                  : "bg-cyan-50 text-cyan-700 border-cyan-200 hover:bg-cyan-100"
                              }`}
                              title={isAr ? "فحص ومراقبة ثلاجة دانون" : "Contrôle Frigo MDF Danone"}
                            >
                              <Snowflake className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={(e) => openGpsNavigation(e, client)}
                              className="p-1 rounded-lg bg-sky-50 text-sky-700 border border-sky-200 hover:bg-sky-100 cursor-pointer"
                              title="GPS"
                            >
                              <Navigation className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <>
              {/* Group clients: by last-visit duration in OVERDUE_WEEK tab, by sector in other tabs */}
              <div className="space-y-2">
                {(() => {
                  const OVERDUE_FRAME_STYLES: Record<
                    OverdueDurationBucketKey,
                    { section: string; icon: string; title: string; badge: string }
                  > = {
                    over_3d: {
                      section: "border-amber-300 bg-amber-50/50",
                      icon: "text-amber-600",
                      title: "text-amber-900",
                      badge: "bg-amber-100 text-amber-800 border-amber-300",
                    },
                    over_1w: {
                      section: "border-orange-300 bg-orange-50/50",
                      icon: "text-orange-600",
                      title: "text-orange-900",
                      badge: "bg-orange-100 text-orange-800 border-orange-300",
                    },
                    over_2w: {
                      section: "border-red-300 bg-red-50/50",
                      icon: "text-red-600",
                      title: "text-red-900",
                      badge: "bg-red-100 text-red-800 border-red-300",
                    },
                    over_1m: {
                      section: "border-rose-400 bg-rose-50/60",
                      icon: "text-rose-700",
                      title: "text-rose-950",
                      badge: "bg-rose-100 text-rose-900 border-rose-300",
                    },
                    never: {
                      section: "border-zinc-400 bg-zinc-100/70",
                      icon: "text-zinc-700",
                      title: "text-zinc-900",
                      badge: "bg-zinc-200 text-zinc-800 border-zinc-300",
                    },
                  };

                  const sections: {
                    key: string;
                    title: string;
                    isDurationGroup: boolean;
                    durationKey?: OverdueDurationBucketKey;
                    items: typeof filteredList;
                  }[] =
                    activeFilter === "OVERDUE_WEEK"
                      ? groupOverdueClientsByDuration(filteredList).map((g) => ({
                          key: g.key,
                          title: isAr ? g.labelAr : g.labelFr,
                          isDurationGroup: true,
                          durationKey: g.key,
                          items: g.items,
                        }))
                      : (() => {
                          const bySector = new Map<string, typeof filteredList>();
                          filteredList.forEach((item) => {
                            const sectorName =
                              item.client.sector?.name ||
                              (isAr ? "بدون سكتور" : "Sans secteur");
                            const bucket = bySector.get(sectorName) || [];
                            bucket.push(item);
                            bySector.set(sectorName, bucket);
                          });
                          return Array.from(bySector.entries()).map(([sectorName, items]) => ({
                            key: sectorName,
                            title: sectorName,
                            isDurationGroup: false,
                            items,
                          }));
                        })();

                  return sections.map(({ key: groupKey, title: groupTitle, isDurationGroup, durationKey, items }) => {
                    const durStyle = durationKey ? OVERDUE_FRAME_STYLES[durationKey] : null;
                    return (
                      <section
                        key={groupKey}
                        className={`rounded-2xl border-2 p-2 space-y-2 shadow-2xs ${
                          durStyle
                            ? durStyle.section
                            : "border-zinc-300/85 bg-white/70"
                        }`}
                      >
                        {/* Group Frame Title (Duration in Overdue tab / Sector in other tabs) */}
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

                        {/* Clients within this frame */}
                        <div className="space-y-1.5">
                            {items.map(({ client, eval: ev }) => {
                              let accentClass = "border-s-slate-400";
                              let cardBorderClass = "border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900";
                              let statusPill = {
                                className: "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700",
                                label: isAr ? "مجدول" : "Actif",
                              };

                              const clientIsClosed = isClosedClient(client);
                              if (clientIsClosed) {
                                accentClass = "border-s-rose-600";
                                cardBorderClass = "border-rose-200 dark:border-rose-900 bg-rose-50/40 dark:bg-rose-950/20";
                                statusPill = {
                                  className: "bg-rose-100 dark:bg-rose-950/70 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800",
                                  label: isAr ? "مغلق" : "Fermé",
                                };
                              } else if (ev.isVisitedToday) {
                                accentClass = "border-s-emerald-600";
                                cardBorderClass = "border-emerald-200 dark:border-emerald-900 bg-emerald-50/30 dark:bg-emerald-950/15";
                                statusPill = {
                                  className: "bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800",
                                  label: isAr ? "تمت الزيارة ✓" : "Visité ✓",
                                };
                              } else if (ev.isOverdue) {
                                accentClass = "border-s-red-500";
                                cardBorderClass = "border-red-200 dark:border-red-900 bg-red-50/30 dark:bg-red-950/15";
                                statusPill = {
                                  className: "bg-red-100 dark:bg-red-950/70 text-red-700 dark:text-red-300 border-red-200 dark:border-red-800",
                                  label: isAr ? "متأخر" : "Retard",
                                };
                              } else if (ev.isScheduledToday) {
                                accentClass = "border-s-amber-500";
                                cardBorderClass = "border-amber-200 dark:border-amber-900 bg-amber-50/25 dark:bg-amber-950/15";
                                statusPill = {
                                  className: "bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800",
                                  label: isAr ? "اليوم" : "Aujourd'hui",
                                };
                              }

                              const distance =
                                userLocation && client.latitude != null && client.longitude != null
                                  ? calculateDistanceKm(userLocation.lat, userLocation.lng, client.latitude, client.longitude)
                                  : null;

                              const isActionsOpen = revealedActionsClientId === client.id;

                              return (
                                <div
                                  key={client.id}
                                  onClick={() => {
                                    if (longPressTriggeredRef.current) {
                                      longPressTriggeredRef.current = false;
                                      return;
                                    }
                                    if (isActionsOpen) {
                                      setRevealedActionsClientId(null);
                                      return;
                                    }
                                    handleClientClick(client);
                                  }}
                                  onPointerDown={() => {
                                    if (longPressTimerRef.current) clearTimeout(longPressTimerRef.current);
                                    longPressTriggeredRef.current = false;
                                    longPressTimerRef.current = setTimeout(() => {
                                      longPressTriggeredRef.current = true;
                                      setRevealedActionsClientId((prev) => prev === client.id ? null : client.id);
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
                                  {/* Calm High-Contrast Name + Code + Actions Toggle */}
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
                                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${statusPill.className}`}>
                                        {statusPill.label}
                                      </span>
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setRevealedActionsClientId((prev) =>
                                            prev === client.id ? null : client.id
                                          );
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
                                      <span className="inline-flex items-center px-1.5 py-0.5 rounded-md text-[10px] font-mono font-bold bg-sky-50 dark:bg-sky-950/60 text-sky-800 dark:text-sky-300 border border-sky-200 dark:border-sky-800 shrink-0" dir="ltr">
                                        🧊 {client.fridge_number}
                                      </span>
                                    )}
                                    {(frigoBreakdownCodes.has(String(client.code)) ||
                                      (client.notes && (client.notes.includes("ثلاجة") || client.notes.toLowerCase().includes("frigo")))) && (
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
                                        {Math.max(0, Math.floor((Date.now() - new Date(client.last_visit_at).getTime()) / 86400000))}{" "}
                                        {isAr ? "يوم" : "jours"}
                                      </p>
                                    ) : (
                                      <span />
                                    )}
                                    <div className="flex items-center gap-1 flex-wrap">
                                      {!(
                                        typeof client.latitude === "number" &&
                                        typeof client.longitude === "number" &&
                                        Number.isFinite(client.latitude) &&
                                        Number.isFinite(client.longitude) &&
                                        (client.latitude !== 0 || client.longitude !== 0)
                                      ) && (
                                        <button
                                          type="button"
                                          onClick={(e) => handleCalibrateClientGps(e, client)}
                                          disabled={calibratingClientId === client.id}
                                          className="inline-flex items-center gap-1 rounded-full bg-amber-100 dark:bg-amber-950/70 hover:bg-amber-200 border border-amber-300 dark:border-amber-700 px-2 py-0.5 text-[10px] font-extrabold text-amber-900 dark:text-amber-300 shadow-2xs cursor-pointer transition"
                                          title={
                                            isAr
                                              ? "تنبيه: هذا الزبون بدون موقع GPS — اضغط لتثبيت موقعه الآن"
                                              : "Alerte : client sans GPS — cliquez pour enregistrer sa position"
                                          }
                                        >
                                          {calibratingClientId === client.id ? (
                                            <Loader2 className="w-2.5 h-2.5 animate-spin text-amber-700 shrink-0" />
                                          ) : (
                                            <AlertTriangle className="w-2.5 h-2.5 text-amber-700 shrink-0" />
                                          )}
                                          <span>{isAr ? "بدون GPS" : "Sans GPS"}</span>
                                        </button>
                                      )}
                                    </div>
                                  </div>

                                  {/* Note Line (Address hidden on mobile cards - visible on desktop/office only) */}
                                  {clientIsClosed ? (
                                    <p
                                      dir="auto"
                                      className="inline-flex items-center gap-1 rounded-md bg-rose-100 dark:bg-rose-950/70 border border-rose-200 dark:border-rose-800 px-2 py-0.5 text-[11px] font-bold text-rose-800 dark:text-rose-300 max-w-full truncate"
                                    >
                                      <span>👁️</span>
                                      <span className="truncate">
                                        {client.notes ||
                                          (isAr ? "المحل مغلق" : "Magasin fermé")}
                                      </span>
                                    </p>
                                  ) : (
                                    <p
                                      dir="auto"
                                      className="truncate text-[13px] text-[#8c7a6b] px-0.5 leading-snug"
                                    >
                                      {client.notes || `Code: ${client.code}`}
                                    </p>
                                  )}

                                  {/* Phone & Orange Sector Line */}
                                  <div className="flex items-center justify-between gap-2 text-[12px] pt-0.5">
                                    <div className="flex items-center gap-1.5 shrink-0">
                                      <span className="font-medium text-zinc-800">
                                        {formatPhone(client.phone)}
                                      </span>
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
                                            onClick={(e) => {
                                              e.stopPropagation();
                                              const msg = buildClientBalanceWhatsAppMessage(
                                                client,
                                                seller?.full_name || seller?.seller_code,
                                                isAr
                                              );
                                              window.open(getWhatsAppUrl(client.phone, msg), "_blank");
                                            }}
                                            className="text-emerald-600 hover:text-emerald-700 p-0.5 rounded hover:bg-emerald-50 transition cursor-pointer"
                                            title={isAr ? "مراسلة وتذكير بالرصيد عبر الواتساب" : "Envoyer relevé / solde via WhatsApp"}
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
                                          <span>{distance < 1 ? `${Math.round(distance * 1000)} m` : `${distance.toFixed(1)} km`}</span>
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                </div>
                              </div>

                              {revealedActionsClientId === client.id && (
                              <>
                              {/* Visit Status Bar & Quick Actions Row */}
                              <div className="pt-1.5 border-t border-zinc-200/70 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                                {/* Status Badge */}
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
                                      <span>{isAr ? `متأخر (${ev.daysSinceLastVisit} يوم)` : `En retard (${ev.daysSinceLastVisit}j)`}</span>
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

                                {/* Quick Visit Action Buttons */}
                                <div className="flex items-center gap-1.5">
                                  {/* GPS Calibrate / Pin Store Location Button */}
                                  <button
                                    type="button"
                                    onClick={(e) => handleCalibrateClientGps(e, client)}
                                    disabled={calibratingClientId === client.id}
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
                                    {calibratingClientId === client.id ? (
                                      <Loader2 className="w-3 h-3 animate-spin text-emerald-600" />
                                    ) : (
                                      <MapPin className="w-3 h-3 text-emerald-600" />
                                    )}
                                    <span>
                                      {client.latitude && client.longitude
                                        ? isAr
                                          ? "GPS ✓"
                                          : "GPS ✓"
                                        : isAr
                                        ? "تثبيت GPS"
                                        : "Pin GPS"}
                                    </span>
                                  </button>

                                  {/* GPS Navigation Direct Button */}
                                  <button
                                    type="button"
                                    onClick={(e) => openGpsNavigation(e, client)}
                                    className={`px-2 py-1 rounded-md text-[11px] font-bold shadow-2xs flex items-center gap-1 cursor-pointer transition ${
                                      client.latitude && client.longitude
                                        ? "bg-sky-50 text-sky-800 border border-sky-300 hover:bg-sky-100"
                                        : "bg-slate-50 text-slate-500 border border-slate-200 hover:bg-slate-100"
                                    }`}
                                    title={isAr ? "فتح الخريطة والتوجيه للمحل" : "Itinéraire GPS vers le client"}
                                  >
                                    <Navigation className="w-3 h-3 text-sky-600" />
                                    <span>{client.latitude && client.longitude ? (isAr ? "توجيه" : "Route") : (isAr ? "خريطة" : "Carte")}</span>
                                  </button>

                                  <button
                                    type="button"
                                    onClick={(e) => handleOpenMdfModal(e, client)}
                                    className={`px-2 py-1 rounded-md text-[11px] font-bold shadow-2xs flex items-center gap-1 cursor-pointer transition ${
                                      mdfAuditMap[client.id]?.status === "PANNE"
                                        ? "bg-red-100 text-red-800 border border-red-300"
                                        : mdfAuditMap[client.id]
                                        ? "bg-cyan-100 text-cyan-900 border border-cyan-300"
                                        : "bg-cyan-50 text-cyan-800 border border-cyan-200 hover:bg-cyan-100"
                                    }`}
                                    title={isAr ? "فحص ثلاجة دانون ودرجة الحرارة (MDF)" : "Contrôle Frigo MDF Danone"}
                                  >
                                    <Snowflake className="w-3 h-3 text-cyan-600" />
                                    <span>
                                      {mdfAuditMap[client.id]
                                        ? `${mdfAuditMap[client.id].tempC}°C`
                                        : "MDF"}
                                    </span>
                                  </button>

                                  {/* Edit Client Data Button */}
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      router.push(`/clients/${encodeURIComponent(client.id)}/edit`);
                                    }}
                                    className="px-2.5 py-1 rounded-md bg-white border border-zinc-300 text-zinc-700 hover:bg-zinc-50 font-bold text-[11px] shadow-2xs flex items-center gap-1 cursor-pointer"
                                    title={isAr ? "تعديل بيانات الزبون" : "Modifier le client"}
                                  >
                                    <Edit className="w-3 h-3 text-[#0059b3]" />
                                    <span>{isAr ? "تعديل" : "Modifier"}</span>
                                  </button>

                                  <button
                                    type="button"
                                    onClick={(e) => handleOpenVisitModal(e, client)}
                                    className="px-2.5 py-1 rounded-md bg-white border border-emerald-600 text-emerald-700 hover:bg-emerald-50 font-bold text-[11px] shadow-2xs flex items-center gap-1 cursor-pointer"
                                    title={isAr ? "تسجيل زيارة للزبون" : "Enregistrer une visite"}
                                  >
                                    <FileCheck className="w-3 h-3" />
                                    <span>{isAr ? "زيارة" : "Visite"}</span>
                                  </button>

                                  {clientIsClosed ? (
                                    <button
                                      type="button"
                                      onClick={(e) => handleToggleShopStatusFromPos(e, client, "ACTIF")}
                                      className="px-2.5 py-1 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] shadow-2xs flex items-center gap-1 cursor-pointer"
                                      title={isAr ? "إعادة فتح المحل وإرجاعه للزبناء النشطين" : "Réactiver ce magasin"}
                                    >
                                      <Unlock className="w-3 h-3" />
                                      <span>{isAr ? "إعادة فتح" : "Réactiver"}</span>
                                    </button>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => handleClientClick(client)}
                                      className="px-4 py-1.5 rounded-md bg-[#0059b3] hover:bg-[#004a99] text-white font-bold text-xs shadow-md flex items-center gap-1 cursor-pointer"
                                      title={isAr ? "بدء البيع المباشر" : "Vente directe"}
                                    >
                                      <ShoppingCart className="w-3.5 h-3.5" />
                                      <span>{isAr ? "بيع BL" : "Vente"}</span>
                                    </button>
                                  )}
                                </div>
                              </div>
                              </>
                              )}
                            </div>
                          );
                        })}
                        </div>
                      </section>
                    );
                  });
                })()}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Quick No-Sale Visit Modal */}
      {selectedClientForVisit && (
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
                onClick={() => setSelectedClientForVisit(null)}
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
                    onClick={() => setVisitReasonAr(r.labelAr)}
                    className={`p-2 rounded-lg text-xs font-medium border text-start transition flex items-center justify-between ${
                      visitReasonAr === r.labelAr
                        ? "bg-emerald-50 border-emerald-500 text-emerald-800 font-bold"
                        : "bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100"
                    }`}
                  >
                    <span>{isAr ? r.labelAr : r.labelFr}</span>
                    {visitReasonAr === r.labelAr && <CheckCircle2 className="w-4 h-4 text-emerald-600" />}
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
                value={customReasonNote}
                onChange={(e) => setCustomReasonNote(e.target.value)}
                placeholder={isAr ? "مثال: سيتواجد بعد العصر، طلب رجوع..." : "Ex: Revenir après 16h..."}
                className="w-full text-xs p-2 rounded-lg border border-slate-300 focus:outline-none focus:ring-1 focus:ring-emerald-500"
              />
            </div>

            {visitReasonAr === NO_SALE_REASONS[0].labelAr && (
              <label className="flex items-start gap-2 p-2.5 rounded-xl bg-rose-50 border border-rose-300 text-xs text-rose-950 cursor-pointer">
                <input
                  type="checkbox"
                  checked={markAsPermanentlyClosed}
                  onChange={(e) => setMarkAsPermanentlyClosed(e.target.checked)}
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
                disabled={submittingVisit}
                onClick={handleConfirmNoSaleVisit}
                className="flex-1 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-md flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer"
              >
                {submittingVisit ? (
                  <Clock className="w-4 h-4 animate-spin" />
                ) : (
                  <CheckCircle2 className="w-4 h-4" />
                )}
                <span>{isAr ? "تأكيد تسجيل الزيارة (أخضر)" : "Confirmer la visite (Vert)"}</span>
              </button>

              <button
                type="button"
                onClick={() => setSelectedClientForVisit(null)}
                className="px-4 py-2.5 rounded-xl bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 font-semibold text-xs cursor-pointer"
              >
                {isAr ? "إلغاء" : "Annuler"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Phase 14: MDF Fridge Audit & Temperature Control Modal */}
      {selectedClientForMdf && (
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
                onClick={() => setSelectedClientForMdf(null)}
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
                  value={mdfCodeFrigo}
                  onChange={(e) => setMdfCodeFrigo(e.target.value)}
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
                  value={mdfSerial}
                  onChange={(e) => setMdfSerial(e.target.value)}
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
                      onClick={() => setMdfTempC(tVal)}
                      className={`flex-1 py-1.5 rounded-lg text-xs font-mono font-bold border transition cursor-pointer ${
                        mdfTempC === tVal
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
                      setMdfStatus(opt.id);
                      if (opt.id === "CONFORME") {
                        setMdfProblemType("");
                      }
                    }}
                    className={`p-2 rounded-lg text-xs font-medium border text-start transition flex items-center justify-between cursor-pointer ${
                      mdfStatus === opt.id
                        ? opt.id === "PANNE"
                          ? "bg-red-50 border-red-500 text-red-800 font-bold"
                          : "bg-cyan-50 border-cyan-500 text-cyan-900 font-bold"
                        : "bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100"
                    }`}
                  >
                    <span>{isAr ? opt.ar : opt.fr}</span>
                    {mdfStatus === opt.id && <CheckCircle2 className="w-4 h-4 shrink-0" />}
                  </button>
                ))}
              </div>
            </div>

            {/* Problem Type Quick Selector (🔧 نوع المشكل) */}
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                <Wrench className="w-3.5 h-3.5 text-amber-600" />
                <span>{isAr ? "نوع المشكل التقني (اختيار سريع):" : "Type de problème / panne :"}</span>
              </label>
              <div className="flex flex-wrap gap-1.5">
                {MDF_COMMON_PROBLEM_TYPES.map((p) => {
                  const selected = mdfProblemType === p.code;
                  return (
                    <button
                      key={p.code}
                      type="button"
                      onClick={() => {
                        if (selected) {
                          setMdfProblemType("");
                        } else {
                          setMdfProblemType(p.code);
                          if (mdfStatus === "CONFORME") {
                            setMdfStatus("PANNE");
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
                  value={mdfNote}
                  onChange={(e) => setMdfNote(e.target.value)}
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
                    onClick={handleCaptureMdfGps}
                    disabled={locatingMdfGps}
                    className="px-2 py-0.5 rounded-md bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-300 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                  >
                    {locatingMdfGps ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : (
                      <Compass className="w-3 h-3" />
                    )}
                    <span>{isAr ? "التقاط موقعي الحالي" : "Capturer GPS actuel"}</span>
                  </button>
                </div>
                <input
                  type="text"
                  value={mdfGpsLink}
                  onChange={(e) => setMdfGpsLink(e.target.value)}
                  placeholder="https://maps.app.goo.gl/... ou https://www.google.com/maps?q=..."
                  className="w-full text-[11px] font-mono p-2 rounded-lg border border-slate-300 bg-slate-50"
                  dir="ltr"
                />
              </div>
            </div>

            {/* Responsible WhatsApp Dispatch Banner (Strict Office-Configured Number, NEVER Client) */}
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
                    {mdfBootstrap?.responsablePhone
                      ? `${mdfBootstrap.responsableNom}: ${mdfBootstrap.responsablePhone}`
                      : isAr
                      ? "⚠️ يحدد رقم المسؤول من نسخة المكتب (Outils > Parc Frigos MDF)"
                      : "⚠️ Configurer le N° dans SALGES Desktop (Outils > Parc Frigos MDF)"}
                  </div>
                </div>
              </div>
              <input
                type="checkbox"
                checked={mdfSendWa}
                onChange={(e) => setMdfSendWa(e.target.checked)}
                className="w-4 h-4 rounded text-emerald-600 shrink-0"
              />
            </label>

            <div className="pt-2 flex items-center justify-end gap-2 border-t">
              <button
                type="button"
                disabled={submittingMdf}
                onClick={handleConfirmMdfAudit}
                className="flex-1 py-2.5 rounded-xl bg-cyan-600 hover:bg-cyan-700 text-white font-bold text-xs shadow-md flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Snowflake className="w-4 h-4" />
                <span>{isAr ? "حفظ تقرير فحص الثلاجة" : "Enregistrer Audit MDF"}</span>
              </button>
              <button
                type="button"
                onClick={() => setSelectedClientForMdf(null)}
                className="px-4 py-2.5 rounded-xl bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 font-semibold text-xs cursor-pointer"
              >
                {isAr ? "إلغاء" : "Annuler"}
              </button>
            </div>
          </div>
        </div>
      )}

      <QrScanner
        open={showQrScanner}
        onClose={() => setShowQrScanner(false)}
        onScan={handleScan}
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
