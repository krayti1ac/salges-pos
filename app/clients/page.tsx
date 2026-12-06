"use client";

import { useState, useEffect, useMemo, useCallback, Suspense, useRef } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Search,
  MapPin,
  Image as ImageIcon,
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
  Navigation,
  Compass,
  Loader2,
  MessageCircle,
  Phone,
  Edit,
  Snowflake,
  Lock,
  Unlock,
  Eye,
  EyeOff,
} from "lucide-react";
import {
  recordFrigoBreakdownFromPda,
  getActiveFrigoBreakdowns,
  recordMdfAuditFromPda,
} from "@/lib/actions/mdf";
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
import { toast } from "sonner";
import type { Client } from "@/lib/types/sales";
import { safeLocalStorageSetItem } from '@/lib/safe-storage'

type VisitFilterType = "ALL" | "TODAY" | "OVERDUE" | "VISITED" | "CLOSED";

function isClosedClient(c?: Client | null): boolean {
  if (!c) return false;
  return c.shop_status === "FERME" || c.is_active === false;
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
  const [selectedSector, setSelectedSector] = useState<string>("today");
  const [expandedSector, setExpandedSector] = useState<string | null>(null);
  const [sectorScheduleMap, setSectorScheduleMap] = useState<Record<string, SectorScheduleInfo>>({});
  const [filterTodaySectorsOnly, setFilterTodaySectorsOnly] = useState(true);
  const [activeFilter, setActiveFilter] = useState<VisitFilterType>(() => {
    if (filterParam === "TODAY") return "TODAY";
    if (filterParam === "OVERDUE") return "OVERDUE";
    if (filterParam === "VISITED") return "VISITED";
    if (filterParam === "CLOSED") return "CLOSED";
    return "ALL";
  });
  const [showQrScanner, setShowQrScanner] = useState(false);
  const [showData, setShowData] = useState(true);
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
  const [mdfSerial, setMdfSerial] = useState<string>("");
  const [mdfTempC, setMdfTempC] = useState<string>("4");
  const [mdfStatus, setMdfStatus] = useState<"CONFORME" | "CONCURRENTS" | "NETTOYAGE" | "PANNE">("CONFORME");
  const [mdfNote, setMdfNote] = useState<string>("");
  const [submittingMdf, setSubmittingMdf] = useState(false);
  const [mdfAuditMap, setMdfAuditMap] = useState<Record<string, { tempC: string; status: string; serial: string; date: string }>>({});

  useEffect(() => {
    try {
      const raw = localStorage.getItem("salges_mdf_audits_v1");
      if (raw) {
        setMdfAuditMap(JSON.parse(raw));
      }
    } catch {
      // ignore
    }
  }, []);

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

    // Load Seller Sectors Schedule (checked days per sector)
    getSellerSectorSchedule(seller?.seller_code, agency?.code)
      .then((sched) => {
        if (!cancelled && sched) {
          setSectorScheduleMap(sched);
          const hasToday = Object.values(sched).some((s) => s.isTodayActive);
          if (hasToday) {
            setFilterTodaySectorsOnly(true);
            setSelectedSector("today");
          } else {
            setFilterTodaySectorsOnly(false);
            setSelectedSector("all");
          }
        }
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

  // Active today sectors list and normalized lookup set
  const todayActiveSectorsList = useMemo(() => {
    const list: string[] = [];
    const seen = new Set<string>();
    Object.values(sectorScheduleMap).forEach((info) => {
      if (info.isTodayActive && info.secteur) {
        const clean = info.secteur.replace(/\s+/g, " ").trim();
        if (!seen.has(clean)) {
          seen.add(clean);
          list.push(info.secteur);
        }
      }
    });
    return list;
  }, [sectorScheduleMap]);

  const todayActiveSectorNames = useMemo(() => {
    const s = new Set<string>();
    todayActiveSectorsList.forEach((sec) => {
      s.add(sec.toLowerCase());
      s.add(sec.replace(/\s+/g, " ").trim().toLowerCase());
      s.add(sec.replace(/\s*\+\s*/g, "+").trim().toLowerCase());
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

      const isSecActive = Boolean(secSched?.isTodayActive);

      return {
        client: c,
        eval: evaluation,
        isSectorScheduledToday: isSecActive,
      };
    });
  }, [clients, sectorScheduleMap]);

  // Calculate live tab counters + Phase 11 Coverage & Hit Rate KPIs (closed shops separated)
  const counters = useMemo(() => {
    let today = 0;
    let overdue = 0;
    let visited = 0;
    let salesVisits = 0;
    let noSaleVisits = 0;
    const closedTotal = clientsWithEvaluation.filter(({ client: c }) => isClosedClient(c)).length;

    const baseList =
      (selectedSector === "today" || (filterTodaySectorsOnly && selectedSector === "all")) && hasTodayScheduledSectors
        ? clientsWithEvaluation.filter((item) => {
            if (isClosedClient(item.client)) return false;
            const clientSec = (item.client.sector?.name || "").replace(/\s+/g, " ").trim().toLowerCase();
            return item.isSectorScheduledToday || todayActiveSectorNames.has(clientSec);
          })
        : selectedSector !== "all"
        ? clientsWithEvaluation.filter((item) => {
            if (isClosedClient(item.client)) return false;
            const targetSec = selectedSector.replace(/\s+/g, " ").trim().toLowerCase();
            const clientSec = (item.client.sector?.name || "").replace(/\s+/g, " ").trim().toLowerCase();
            return clientSec === targetSec;
          })
        : clientsWithEvaluation.filter((item) => !isClosedClient(item.client));

    baseList.forEach(({ client: c, eval: ev }) => {
      if (ev.isVisitedToday) {
        visited++;
        if (c.last_visit_outcome === "NO_SALE") {
          noSaleVisits++;
        } else {
          salesVisits++;
        }
      } else if (ev.isOverdue) {
        overdue++;
      }
      if (ev.isScheduledToday && !ev.isVisitedToday) {
        today++;
      }
    });

    const totalScheduledToday = today + visited;
    const coveragePct = totalScheduledToday > 0 ? Math.min(100, Math.round((visited / totalScheduledToday) * 100)) : 0;
    const hitRatePct = visited > 0 ? Math.min(100, Math.round((salesVisits / visited) * 100)) : 0;

    return {
      all: baseList.length,
      today,
      overdue,
      visited,
      closed: closedTotal,
      salesVisits,
      noSaleVisits,
      totalScheduledToday,
      coveragePct,
      hitRatePct,
    };
  }, [clientsWithEvaluation, selectedSector, filterTodaySectorsOnly, hasTodayScheduledSectors, todayActiveSectorNames]);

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

    const afterSector =
      activeFilter === "CLOSED"
        ? selectedSector !== "today" && selectedSector !== "all"
          ? statusScoped.filter((item) => {
              const targetSec = selectedSector.replace(/\s+/g, " ").trim().toLowerCase();
              const clientSec = (item.client.sector?.name || "").replace(/\s+/g, " ").trim().toLowerCase();
              return clientSec === targetSec;
            })
          : statusScoped
        : selectedSector === "today" || (filterTodaySectorsOnly && selectedSector === "all")
        ? hasTodayScheduledSectors
          ? statusScoped.filter((item) => {
              const c = item.client;
              if (c.code === "999" && !searchQuery.trim()) return false;
              const clientSec = (c.sector?.name || "").replace(/\s+/g, " ").trim().toLowerCase();
              return item.isSectorScheduledToday || todayActiveSectorNames.has(clientSec);
            })
          : statusScoped
        : selectedSector !== "all"
        ? statusScoped.filter((item) => {
            const c = item.client;
            if (c.code === "999" && !searchQuery.trim()) return false;
            const targetSec = selectedSector.replace(/\s+/g, " ").trim().toLowerCase();
            const clientSec = (c.sector?.name || "").replace(/\s+/g, " ").trim().toLowerCase();
            return clientSec === targetSec;
          })
        : statusScoped;

    const afterSearch = searchQuery.trim()
      ? afterSector.filter(({ client: c }) => {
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
      : afterSector;

    const afterTab =
      activeFilter === "TODAY"
        ? afterSearch.filter((item) => item.eval.isScheduledToday)
        : activeFilter === "OVERDUE"
        ? afterSearch
            .filter((item) => item.eval.isOverdue)
            .sort((a, b) => (b.eval.daysSinceLastVisit || 0) - (a.eval.daysSinceLastVisit || 0))
        : activeFilter === "VISITED"
        ? afterSearch.filter((item) => item.eval.isVisitedToday)
        : afterSearch;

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
  }, [clientsWithEvaluation, selectedSector, filterTodaySectorsOnly, hasTodayScheduledSectors, todayActiveSectorNames, searchQuery, activeFilter, sortByDistance, userLocation]);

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
    setSelectedClientForMdf(client);
    setMdfSerial(existing?.serial || `MDF-${client.code}`);
    setMdfTempC(existing?.tempC || "4");
    setMdfStatus((existing?.status as "CONFORME" | "CONCURRENTS" | "NETTOYAGE" | "PANNE") || "CONFORME");
    setMdfNote("");
  };

  const handleConfirmMdfAudit = async () => {
    if (!selectedClientForMdf) return;
    setSubmittingMdf(true);

    try {
      const nowDate = new Date().toISOString().split("T")[0];
      const nextMap = {
        ...mdfAuditMap,
        [selectedClientForMdf.id]: {
          serial: mdfSerial.trim() || `MDF-${selectedClientForMdf.code}`,
          tempC: mdfTempC,
          status: mdfStatus,
          date: nowDate,
        },
      };
      setMdfAuditMap(nextMap);
      try {
        safeLocalStorageSetItem("salges_mdf_audits_v1", JSON.stringify(nextMap));
      } catch {
        // ignore
      }

      const tempVal = parseFloat(mdfTempC);
      const isFailure = mdfStatus === "PANNE" || (!isNaN(tempVal) && tempVal >= 8);

      recordMdfAuditFromPda({
        clientCode: selectedClientForMdf.code || selectedClientForMdf.id,
        clientName: selectedClientForMdf.name,
        serial: mdfSerial.trim() || `MDF-${selectedClientForMdf.code}`,
        tempC: mdfTempC,
        status: mdfStatus,
        note: mdfNote,
      }).catch(() => {});

      if (isFailure) {
        const obs = `Audit MDF (${mdfSerial}): Temp=${mdfTempC}°C | Statut=${mdfStatus}${mdfNote ? ` - ${mdfNote}` : ""}`;
        setFrigoBreakdownCodes((prev) => {
          const next = new Set(prev);
          next.add(String(selectedClientForMdf.code));
          return next;
        });

        recordFrigoBreakdownFromPda({
          refClient: selectedClientForMdf.code || selectedClientForMdf.id,
          clientNom: selectedClientForMdf.name,
          clientTel: selectedClientForMdf.phone || "",
          clientAdresse: selectedClientForMdf.address || "",
          secteur: selectedClientForMdf.sector?.name || "",
          vendeur: seller?.full_name || seller?.seller_code || "",
          obsFrigo: obs,
          latitude: selectedClientForMdf.latitude || undefined,
          longitude: selectedClientForMdf.longitude || undefined,
        }).catch(() => {});

        fetch("/api/telegram/alert", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: `🚨 Alerte Audit Frigo MDF (${mdfTempC}°C) — ${selectedClientForMdf.name}`,
            type: "AUDIT_FRIGO_MDF",
            severity: "warning",
            agency: agency?.name || agency?.code || "-",
            user: seller?.full_name || seller?.seller_code || "-",
            message: `Client: ${selectedClientForMdf.name} (#${selectedClientForMdf.code})\nN° Série MDF: ${mdfSerial}\nTempérature: ${mdfTempC}°C\nStatut: ${mdfStatus}\nNote: ${mdfNote || "-"}`,
          }),
        }).catch(() => {});

        toast.warning(
          isAr
            ? `تم تسجيل عطل/إنذار حرارة للثلاجة (${mdfTempC}°C) وإبلاغ مصلحة الصيانة ❄️`
            : `Alerte maintenance MDF (${mdfTempC}°C) transmise ❄️`
        );
      } else {
        toast.success(
          isAr
            ? `تم حفظ فحص ثلاجة دانون (${mdfTempC}°C — ${mdfStatus}) بنجاح ❄️`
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
      className="min-h-screen bg-[#c8d0d8] text-zinc-900 font-sans flex flex-col justify-between"
    >
      <div className="flex-1 flex flex-col">
        <PdaHeader
          title={
            activeFilter === "TODAY"
              ? isAr
                ? "جولة اليوم والتوجيه (GPS)"
                : "Tournée du jour (GPS)"
              : undefined
          }
          subtitle={`${agency?.name || "Agence"} — ${seller?.seller_code || "Vendeur"}`}
          backHref="/"
          actions={
            <>
              <ViewModeToggle viewMode={viewMode} onToggle={() => toggleViewMode()} isAr={isAr} />
              <button
                type="button"
                onClick={() => setShowData(!showData)}
                className="flex h-8 w-8 items-center justify-center rounded-xl bg-white/15 hover:bg-white/25 border border-white/15 text-white transition active:scale-95 cursor-pointer"
                title={isAr ? "إخفاء/إظهار البيانات" : "Masquer/Afficher données"}
              >
                {showData ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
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
            <div className="max-w-lg mx-auto w-full grid grid-cols-5 text-xs font-medium">
              <button
                type="button"
                onClick={() => setActiveFilter("ALL")}
                className={`py-2 px-1 text-center transition flex flex-col items-center gap-0.5 cursor-pointer ${
                  activeFilter === "ALL"
                    ? "bg-white text-[#0059b3] font-bold shadow-xs"
                    : "text-white/80 hover:bg-white/10"
                }`}
              >
                <span>{isAr ? "الكل" : "Tous"}</span>
                <span className="text-[10px] opacity-80">({counters.all})</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveFilter("TODAY")}
                className={`py-2 px-1 text-center transition flex flex-col items-center gap-0.5 relative cursor-pointer ${
                  activeFilter === "TODAY"
                    ? "bg-white text-amber-700 font-bold shadow-xs"
                    : "text-white/80 hover:bg-white/10"
                }`}
              >
                <span className="flex items-center gap-1">
                  <span>{isAr ? "اليوم" : "Aujourd'hui"}</span>
                  {counters.today > 0 && (
                    <span className="w-2 h-2 rounded-full bg-amber-400 animate-ping" />
                  )}
                </span>
                <span className="text-[10px] font-bold">({counters.today})</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveFilter("OVERDUE")}
                className={`py-2 px-1 text-center transition flex flex-col items-center gap-0.5 cursor-pointer ${
                  activeFilter === "OVERDUE"
                    ? "bg-white text-red-600 font-bold shadow-xs"
                    : "text-white/80 hover:bg-white/10"
                }`}
              >
                <span className="flex items-center gap-1">
                  <span>{isAr ? "متأخر" : "En retard"}</span>
                  {counters.overdue > 0 && (
                    <span className="w-1.5 h-1.5 rounded-full bg-red-400" />
                  )}
                </span>
                <span className="text-[10px] font-bold">({counters.overdue})</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveFilter("VISITED")}
                className={`py-2 px-1 text-center transition flex flex-col items-center gap-0.5 cursor-pointer ${
                  activeFilter === "VISITED"
                    ? "bg-white text-emerald-700 font-bold shadow-xs"
                    : "text-white/80 hover:bg-white/10"
                }`}
              >
                <span>{isAr ? "تمت زيارتهم" : "Visités"}</span>
                <span className="text-[10px] font-bold">({counters.visited})</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveFilter("CLOSED")}
                className={`py-2 px-1 text-center transition flex flex-col items-center gap-0.5 cursor-pointer ${
                  activeFilter === "CLOSED"
                    ? "bg-white text-rose-700 font-bold shadow-xs"
                    : "text-white/80 hover:bg-white/10"
                }`}
              >
                <span>{isAr ? "مغلق" : "Fermés"}</span>
                <span className="text-[10px] font-bold">({counters.closed})</span>
              </button>
            </div>
          }
        />

        {/* Search & Sector Filter Area */}
        <div className="p-2.5 space-y-2 bg-[#eef1f4]">
          {/* Row 1: SCAN Button + Search Input */}
          <div className="flex items-stretch gap-2">
            <button
              type="button"
              onClick={() => setShowQrScanner(true)}
              className="w-24 shrink-0 rounded-xl bg-[#0059b3] hover:bg-[#004a99] text-white font-semibold text-sm shadow-xs flex items-center justify-center cursor-pointer"
            >
              {isAr ? "مسح QR" : "SCAN"}
            </button>

            <div className="flex-1 rounded-xl border border-zinc-200/90 bg-white px-3.5 py-2.5 shadow-2xs flex items-center gap-2.5">
              <Search className="h-4 w-4 text-zinc-700 shrink-0 stroke-[2.2]" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={isAr ? "الاسم، العنوان، القطاع، الكود..." : "Nom, Adr, Sect, Code..."}
                className="w-full text-sm text-zinc-800 placeholder:text-zinc-600 outline-none bg-transparent"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  className="text-zinc-400 hover:text-zinc-600"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Row 2: GPS Distance Sort Button + Secteurs Selector */}
          <div className="flex items-stretch gap-2">
            <button
              type="button"
              onClick={handleSortByGps}
              className={`w-24 shrink-0 rounded-xl py-2 flex flex-col items-center justify-center shadow-2xs cursor-pointer transition ${
                sortByDistance
                  ? "bg-sky-600 text-white font-bold ring-2 ring-sky-300"
                  : "bg-[#9ca5ad] hover:bg-[#8b949c] text-white/90"
              }`}
              title={isAr ? "ترتيب الزبائن حسب القرب الجغرافي" : "Trier par proximité GPS"}
            >
              {locatingGps ? (
                <Loader2 className="h-4 w-4 animate-spin text-white" />
              ) : (
                <MapPin className="h-4 w-4 fill-white/80" />
              )}
              <span className="text-[9px] mt-0.5 font-semibold">
                {sortByDistance ? (isAr ? "الأقرب ✓" : "Proches ✓") : isAr ? "ترتيب GPS" : "Tri GPS"}
              </span>
            </button>

            <div className="flex-1 rounded-xl border border-zinc-200/90 bg-white px-3.5 pt-2 pb-2.5 shadow-2xs flex items-center">
              <select
                value={selectedSector}
                onChange={(e) => {
                  const val = e.target.value;
                  setSelectedSector(val);
                  if (val === "today") {
                    setFilterTodaySectorsOnly(true);
                  } else if (val === "all") {
                    setFilterTodaySectorsOnly(false);
                  } else {
                    setFilterTodaySectorsOnly(false);
                  }
                }}
                className="w-full border-b border-zinc-600 pb-1 text-sm text-zinc-800 bg-transparent outline-none appearance-none cursor-pointer font-semibold"
              >
                {hasTodayScheduledSectors && (
                  <option value="today" className="font-bold text-amber-700 bg-amber-50">
                    ⭐ {isAr ? `قطاعات اليوم (${todayActiveSectorsList.length})` : `Secteurs du jour (${todayActiveSectorsList.length})`}
                  </option>
                )}

                {/* Today's active sectors */}
                {availableSectors
                  .filter((sec) => {
                    const clean = sec.replace(/\s+/g, " ").trim().toLowerCase();
                    return todayActiveSectorNames.has(clean);
                  })
                  .map((sec) => (
                    <option key={`today-${sec}`} value={sec} className="font-bold text-emerald-700">
                      ⭐ {sec} ({isAr ? "اليوم" : "Aujourd'hui"})
                    </option>
                  ))}

                {/* Separator */}
                {hasTodayScheduledSectors && (
                  <option disabled className="text-zinc-400">
                    ──────────────
                  </option>
                )}

                {/* Other vendor sectors */}
                {availableSectors
                  .filter((sec) => {
                    const clean = sec.replace(/\s+/g, " ").trim().toLowerCase();
                    return !todayActiveSectorNames.has(clean);
                  })
                  .map((sec) => {
                    const clean = sec.replace(/\s+/g, " ").trim();
                    const sched = sectorScheduleMap[sec] || sectorScheduleMap[clean];
                    const daysLabel = getSectorDaySummary(sched, isAr);
                    return (
                      <option key={sec} value={sec}>
                        {sec} {daysLabel ? `(${daysLabel})` : ""}
                      </option>
                    );
                  })}

                <option disabled className="text-zinc-400">
                  ──────────────
                </option>
                <option value="all">
                  {isAr ? "🌐 جميع القطاعات (عرض الكل)" : "🌐 Tous les secteurs (Tout afficher)"}
                </option>
              </select>
            </div>
          </div>

          {/* Row 3: Quick Filter for Today's Scheduled Sectors */}
          {hasTodayScheduledSectors && (
            <div
              className={`flex items-center justify-between rounded-xl px-3 py-1.5 text-xs shadow-2xs border transition ${
                selectedSector === "today" || filterTodaySectorsOnly
                  ? "bg-amber-50/95 border-amber-300 text-amber-950"
                  : "bg-slate-100 border-slate-300 text-slate-800"
              }`}
            >
              <div className="flex items-center gap-1.5 font-semibold">
                <span className="text-sm">📅</span>
                <span>
                  {selectedSector === "today" || filterTodaySectorsOnly
                    ? isAr
                      ? `جولة اليوم: ${todayActiveSectorsList.join(" + ")}`
                      : `Tournée du jour: ${todayActiveSectorsList.join(" + ")}`
                    : isAr
                    ? "معروض: جميع القطاعات بدون حصر"
                    : "Affichage: Tous les secteurs"}
                </span>
                <span className="text-[10px] bg-white/80 px-1.5 py-0.5 rounded font-mono border border-amber-200">
                  ({filteredList.length} {isAr ? "زبون" : "clients"})
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (selectedSector === "today" || filterTodaySectorsOnly) {
                    setSelectedSector("all");
                    setFilterTodaySectorsOnly(false);
                  } else {
                    setSelectedSector("today");
                    setFilterTodaySectorsOnly(true);
                  }
                }}
                className={`px-2.5 py-1 rounded-lg text-xs font-bold transition cursor-pointer shadow-xs ${
                  selectedSector === "today" || filterTodaySectorsOnly
                    ? "bg-amber-600 hover:bg-amber-700 text-white"
                    : "bg-white hover:bg-slate-50 text-slate-700 border border-slate-300"
                }`}
              >
                {selectedSector === "today" || filterTodaySectorsOnly
                  ? isAr
                    ? "عرض جميع القطاعات"
                    : "Voir tous les secteurs"
                  : isAr
                  ? "حصر على قطاعات اليوم ⭐"
                  : "Limiter à aujourd'hui ⭐"}
              </button>
            </div>
          )}
        </div>

        {/* Client Cards List */}
        {showData ? (
          <div className="flex-1 overflow-y-auto px-2.5 pb-6 space-y-2.5">
            {/* Closed Shops Info Banner */}
          {!loading && activeFilter === "CLOSED" && (
            <div className="rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-xs text-rose-900 flex items-center justify-between gap-2 shadow-2xs">
              <div className="flex items-center gap-2 font-bold">
                <Lock className="w-4 h-4 text-rose-600 shrink-0" />
                <span>
                  {isAr
                    ? "قائمة المحلات المغلقة — مفصولة عن الجولة اليومية والتقييمات"
                    : "Magasins fermés — séparés des clients actifs et de la tournée"}
                </span>
              </div>
              <span className="font-mono font-bold bg-white px-2 py-0.5 rounded border border-rose-200">
                {filteredList.length}
              </span>
            </div>
          )}

          {/* Tournée Progress, Coverage & Hit Rate KPI Banner */}
          {!loading && activeFilter !== "CLOSED" && filteredList.length > 0 && (
            <div className="rounded-xl border border-sky-200 bg-gradient-to-r from-sky-50 via-blue-50/70 to-indigo-50/60 p-2.5 shadow-2xs space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <Compass className="w-4 h-4 text-sky-600 shrink-0" />
                    <span className="text-xs font-bold text-slate-900">
                      {isAr
                        ? `مسار الجولة اليومية (${counters.visited}/${counters.totalScheduledToday} منجز)`
                        : `Tournée du jour (${counters.visited}/${counters.totalScheduledToday} visités)`}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-600 mt-0.5 truncate">
                    {isAr
                      ? `${filteredList.filter((i) => i.client.latitude && i.client.longitude).length} زبون بـ GPS • بيع: ${counters.salesVisits} | بدون بيع: ${counters.noSaleVisits}`
                      : `${filteredList.filter((i) => i.client.latitude && i.client.longitude).length} GPS • Ventes: ${counters.salesVisits} | Non-Vente: ${counters.noSaleVisits}`}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={openMultiStopTourneeRoute}
                  className="shrink-0 px-2.5 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white font-bold text-[11px] shadow-xs flex items-center gap-1 cursor-pointer transition"
                >
                  <Navigation className="w-3.5 h-3.5" />
                  <span>{isAr ? "خريطة المسار" : "Itinéraire"}</span>
                </button>
              </div>

              {/* Phase 11: Taux de Couverture & Hit Rate KPI Mini-Cards */}
              <div className="grid grid-cols-2 gap-2 pt-1 border-t border-sky-200/70">
                <div className="rounded-lg bg-white/80 border border-sky-200/80 px-2.5 py-1.5 flex items-center justify-between">
                  <div>
                    <p className="text-[10px] font-semibold text-slate-500">
                      {isAr ? "نسبة التغطية" : "Taux de Couverture"}
                    </p>
                    <p className="text-xs font-extrabold text-sky-800 font-mono">
                      {counters.coveragePct}%{" "}
                      <span className="text-[10px] font-normal text-slate-500">
                        ({counters.visited}/{counters.totalScheduledToday})
                      </span>
                    </p>
                  </div>
                  <div className="w-8 h-8 rounded-full bg-sky-100 text-sky-700 flex items-center justify-center text-[10px] font-extrabold">
                    {counters.coveragePct}%
                  </div>
                </div>

                <div className="rounded-lg bg-white/80 border border-emerald-200/80 px-2.5 py-1.5 flex items-center justify-between">
                  <div>
                    <p className="text-[10px] font-semibold text-slate-500">
                      {isAr ? "نسبة النجاح" : "Hit Rate (Succès)"}
                    </p>
                    <p className="text-xs font-extrabold text-emerald-700 font-mono">
                      {counters.hitRatePct}%{" "}
                      <span className="text-[10px] font-normal text-slate-500">
                        ({counters.salesVisits}/{counters.visited || 0})
                      </span>
                    </p>
                  </div>
                  <div className="w-8 h-8 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center text-[10px] font-extrabold">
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
                    ? "لا يوجد أي محل مصنف كمغلق نهائياً حالياً."
                    : "Aucun magasin fermé actuellement."
                  : activeFilter === "OVERDUE"
                  ? isAr
                    ? "ممتاز! لا يوجد أي زبون متأخر عن موعد زيارته."
                    : "Aucun client en retard."
                  : activeFilter === "TODAY"
                  ? isAr
                    ? "لا توجد زيارات متبقية مبرمجة لليوم."
                    : "Toutes les visites du jour sont traitées."
                  : isAr
                  ? "جرب تغيير كلمات البحث أو تصفية القطاع."
                  : "Essayez de modifier votre recherche."}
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
                          <p className="text-[10px] text-zinc-500 truncate">
                            {client.sector?.name || "-"}
                          </p>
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
                          <button
                            type="button"
                            onClick={(e) => openGpsNavigation(e, client)}
                            className="p-1 rounded-lg bg-sky-50 text-sky-700 border border-sky-200 hover:bg-sky-100 cursor-pointer"
                            title="GPS"
                          >
                            <Navigation className="h-3.5 w-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <>
              {/* Group clients by sector */}
              <div className="space-y-2">
                {(() => {
                  const bySector = new Map<string, { client: Client; eval: typeof filteredList[number]["eval"] }[]>();
                  filteredList.forEach((item) => {
                    const sectorName = item.client.sector?.name || (isAr ? "بدون قطاع" : "Sans secteur");
                    const bucket = bySector.get(sectorName) || [];
                    bucket.push(item);
                    bySector.set(sectorName, bucket);
                  });
                  return Array.from(bySector.entries()).map(([sectorName, items]) => {
                    const isExpanded = expandedSector === sectorName;
                    return (
                      <section key={sectorName} className="space-y-1.5">
                        {/* Sector Header Card */}
                        <div
                          onClick={() =>
                            setExpandedSector(
                              expandedSector === sectorName ? null : sectorName
                            )
                          }
                          className="px-2.5 py-1.5 rounded-lg border border-zinc-200/80 bg-gradient-to-r from-zinc-50 via-slate-50/50 to-zinc-100 shadow-sm flex items-center justify-between gap-2 cursor-pointer active:scale-[0.98] transition"
                        >
                          <div className="flex items-center gap-2">
                            <Landmark className="w-4 h-4 text-[#e66712] shrink-0" />
                            <span className="text-xs font-bold text-[#5b4a3b] truncate">
                              {sectorName}
                            </span>
                            <span className="text-[10px] font-mono text-zinc-500 bg-white px-1.5 py-0.5 rounded border border-zinc-200">
                              {items.length}
                            </span>
                          </div>
                          <span className="text-[10px] font-medium text-[#e66712] bg-orange-50/50 px-1.5 py-0.5 rounded border border-orange-200">
                            {isAr ? " secteur" : " Secteur"}
                          </span>
                          <ChevronRight
                            className={`w-4 h-4 shrink-0 transition-transform duration-200 ${isExpanded ? "rotate-90 text-zinc-500" : "text-zinc-400"}`}
                          />
                        </div>

                        {/* Clients within this sector */}
                        {isExpanded && (
                          <div className="space-y-1 animate-in fade-in slide-in-from-top-2 duration-200">
                            {items.map(({ client, eval: ev }) => {
                              let stripBgClass = "bg-slate-700 text-white";
                              let cardBorderClass = "border-zinc-200/90 bg-white";

                              const clientIsClosed = isClosedClient(client);
                              if (clientIsClosed) {
                                stripBgClass = "bg-rose-800 text-white";
                                cardBorderClass = "border-rose-300 bg-rose-50/40";
                              } else if (ev.isVisitedToday) {
                                stripBgClass = "bg-emerald-600 text-white";
                                cardBorderClass = "border-emerald-500 bg-emerald-50/30 ring-1 ring-emerald-500/20";
                              } else if (ev.isOverdue) {
                                stripBgClass = "bg-red-600 text-white";
                                cardBorderClass = "border-red-400 bg-red-50/40 ring-1 ring-red-400/30";
                              } else if (ev.isScheduledToday) {
                                stripBgClass = "bg-amber-500 text-slate-950 font-bold";
                                cardBorderClass = "border-amber-400 bg-amber-50/20";
                              }

                              const distance =
                                userLocation && client.latitude != null && client.longitude != null
                                  ? calculateDistanceKm(userLocation.lat, userLocation.lng, client.latitude, client.longitude)
                                  : null;

                              return (
                                <div
                                  key={client.id}
                                  onClick={() => {
                                    if (longPressTriggeredRef.current) {
                                      longPressTriggeredRef.current = false;
                                      return;
                                    }
                                    if (revealedActionsClientId === client.id) {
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
                                  className={`rounded-xl border p-2.5 shadow-2xs flex flex-col gap-2 cursor-pointer active:scale-[0.99] transition ${cardBorderClass}`}
                                >
                              <div className="flex items-center gap-3">
                                {/* Left Gray Image Placeholder Square */}
                                <div className="h-16 w-16 shrink-0 rounded-lg bg-[#dfe3e8] flex items-center justify-center text-zinc-800 relative">
                                  <ImageIcon className="h-6 w-6 stroke-[2]" />
                                  {ev.isVisitedToday && (
                                    <div className="absolute -top-1 -right-1 bg-emerald-600 text-white rounded-full p-0.5 shadow-xs">
                                      <CheckCircle2 className="w-3.5 h-3.5" />
                                    </div>
                                  )}
                                  {ev.isOverdue && (
                                    <div className="absolute -top-1 -right-1 bg-red-600 text-white rounded-full p-0.5 shadow-xs animate-bounce">
                                      <AlertTriangle className="w-3.5 h-3.5" />
                                    </div>
                                  )}
                                </div>

                                {/* Right Client Info */}
                                <div className="min-w-0 flex-1 space-y-1">
                                  {/* Name Header Strip with Dynamic Color */}
                                  <div className={`px-2 py-0.5 rounded-xs flex items-center justify-between gap-1.5 ${stripBgClass}`}>
                                    <div className="flex items-center gap-1.5 min-w-0">
                                      <p className="truncate text-[15px] font-semibold leading-tight">
                                        {client.name}
                                      </p>
                                      {(frigoBreakdownCodes.has(String(client.code)) ||
                                        (client.notes && (client.notes.includes("ثلاجة") || client.notes.toLowerCase().includes("frigo")))) && (
                                        <span
                                          className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-bold bg-cyan-100 text-cyan-900 border border-cyan-300 shrink-0 shadow-2xs"
                                          title={isAr ? "ثلاجة دانون معطلة في هذا المحل" : "Panne frigo Danone signalée"}
                                        >
                                          <Snowflake className="w-2.5 h-2.5 text-cyan-600 animate-pulse" />
                                          <span>{isAr ? "ثلاجة عاطلة" : "Frigo HS"}</span>
                                        </span>
                                      )}
                                    </div>
                                    <span className="text-[10px] font-mono shrink-0 opacity-90">
                                      #{client.code}
                                    </span>
                                  </div>

                                  {client.last_visit_at && (
                                    <p className="text-[11px] text-zinc-500 px-0.5">
                                      {isAr ? "زرت منذ" : "Visité il y a"}{" "}
                                      {Math.max(0, Math.floor((Date.now() - new Date(client.last_visit_at).getTime()) / 86400000))}{" "}
                                      {isAr ? "يوم" : "jours"}
                                    </p>
                                  )}

                                  {/* Note Line (Address hidden on mobile cards - visible on desktop/office only) */}
                                  <p
                                    dir="auto"
                                    className="truncate text-[13px] text-[#8c7a6b] px-0.5 leading-snug"
                                  >
                                    {client.notes || `Code: ${client.code}`}
                                  </p>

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
                                            <MessageCircle className="w-3.5 h-3.5 text-[#25D366]" />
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
                        )}
                      </section>
                    );
                  });
                })()}
              </div>
            </>
          )}
        </div>
        ) : (
          <div className="flex-1 overflow-y-auto px-2.5 pb-6 space-y-2.5">
            <div className="p-8 text-center text-zinc-500">
              <EyeOff className="w-12 h-12 mx-auto mb-4" />
              <h2 className="text-xl font-bold mb-2">
                {isAr ? "قائمة الزبناء مخفية" : "Client List Hidden"}
              </h2>
              <p className="text-zinc-400 mb-4">
                {isAr
                  ? "تم إخفاء قائمة الزبناء. اضغط الزر مرة أخرى لعرض القائمة."
                  : "Client list is hidden. Tap the button again to show the list."}
              </p>
            </div>
          </div>
        )}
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
            className="w-full sm:max-w-md bg-white rounded-t-2xl sm:rounded-2xl p-4 space-y-3 shadow-2xl max-h-[85vh] overflow-y-auto"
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
                  <p className="text-xs text-slate-500 font-semibold">{selectedClientForMdf.name}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedClientForMdf(null)}
                className="text-slate-400 hover:text-slate-600 p-1"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="text-[11px] font-bold text-slate-700 block mb-1">
                  {isAr ? "الرقم التسلسلي للثلاجة" : "N° Série MDF"}
                </label>
                <input
                  type="text"
                  value={mdfSerial}
                  onChange={(e) => setMdfSerial(e.target.value)}
                  className="w-full text-xs p-2 rounded-lg border border-slate-300 font-mono"
                  placeholder="MDF-DN-..."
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
                    id: "CONCURRENTS" as const,
                    ar: "⚠️ وجود منتجات منافسة داخل ثلاجة دانون",
                    fr: "⚠️ Présence produits concurrents",
                  },
                  {
                    id: "NETTOYAGE" as const,
                    ar: "🧹 تحتاج تنظيف أو إعادة ترتيب الواجهة",
                    fr: "🧹 Besoin nettoyage / réorganisation",
                  },
                  {
                    id: "PANNE" as const,
                    ar: "🚨 عاطلة / لا تبرد (طلب تدخل تقني مستعجل)",
                    fr: "🚨 En panne / Ne refroidit pas (SAV Urgent)",
                  },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setMdfStatus(opt.id)}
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

            <div>
              <label className="text-xs font-semibold text-slate-600 block mb-1">
                {isAr ? "ملاحظة تقنية (اختياري):" : "Observation technique :"}
              </label>
              <input
                type="text"
                value={mdfNote}
                onChange={(e) => setMdfNote(e.target.value)}
                placeholder={isAr ? "مثال: صوت في المحرك، باب الثلاجة لا يغلق جيداً..." : "Ex: Joint de porte usé, thermostat..."}
                className="w-full text-xs p-2 rounded-lg border border-slate-300"
              />
            </div>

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
