"use client";

import { useState, useEffect, useMemo, useCallback, useDeferredValue } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { useViewMode } from "@/components/common/ViewModeToggle";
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
  recordFrigoBreakdownFromPda,
  getActiveFrigoBreakdowns,
  recordFrigoAuditAndBreakdownFromPda,
  getMdfFieldInspectionBootstrap,
  type MdfFieldInspectionBootstrap,
} from "@/lib/actions/mdf";
import {
  buildMdfWhatsAppReportMessage,
  buildResponsableMdfWhatsAppUrl,
  extractFridgeCodeFromText,
  resolveMdfMapsLink,
} from "@/lib/mdf-whatsapp";
import {
  buildClientBalanceWhatsAppMessage,
  getWhatsAppUrl,
} from "@/lib/whatsapp";
import {
  evaluateClientVisitStatus,
  type VisitFrequencyCode,
  type DayOfWeek,
} from "@/lib/visit-scheduler";
import {
  safeLocalStorageSetItem,
} from "@/lib/safe-storage";
import {
  captureCurrentPosition,
  recordFieldGpsPing,
  evaluateGeofence,
  DEFAULT_GEOFENCE_RADIUS_M,
  buildGpsPingEvent,
} from "@/lib/fleet/gps-ping-reporter";
import { logFieldAuditEvent } from "@/lib/audit/field-audit-reporter";
import { getTodayLocalDate } from "@/lib/date-range";
import {
  getScheduledSectorsForDate,
  normalizeSectorKey,
  type SectorScheduleLike,
} from "@/lib/route-history-map";
import type { Client } from "@/lib/types/sales";
import {
  NO_SALE_REASONS,
  buildMultiStopTourneeMapsUrl,
  computePosClientsCounters,
  filterAndSortPosClients,
  groupPosClientsForDisplay,
  mergeSectorSchedules,
  resolveInitialFilterTab,
  resolveMdfEffectiveProblem,
  type EvaluatedPosClient,
  type MdfAuditRecord,
  type PosMdfStatus,
  type VisitFilterType,
} from "@/lib/clients/pos-clients-utils";

export function usePosClientsController() {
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
  const deferredSearchQuery = useDeferredValue(searchQuery);
  const [sectorScheduleMap, setSectorScheduleMap] = useState<Record<string, SectorScheduleInfo>>({});
  const [mergedSectorSchedules, setMergedSectorSchedules] = useState<SectorScheduleLike[]>([]);
  const [activeFilter, setActiveFilter] = useState<VisitFilterType>(() =>
    resolveInitialFilterTab(filterParam)
  );
  const [showQrScanner, setShowQrScanner] = useState(false);
  const [viewMode, toggleViewMode] = useViewMode("clients_list", "cards");

  // GPS Tournée & Proximity State
  const [userLocation, setUserLocation] = useState<{ lat: number; lng: number } | null>(null);
  const [sortByDistance, setSortByDistance] = useState(false);
  const [locatingGps, setLocatingGps] = useState(false);
  const [calibratingClientId, setCalibratingClientId] = useState<string | null>(null);
  const [revealedActionsClientId, setRevealedActionsClientId] = useState<string | null>(null);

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
  const [mdfStatus, setMdfStatus] = useState<PosMdfStatus>("CONFORME");
  const [mdfProblemType, setMdfProblemType] = useState<string>("");
  const [mdfNote, setMdfNote] = useState<string>("");
  const [mdfGpsLink, setMdfGpsLink] = useState<string>("");
  const [mdfLat, setMdfLat] = useState<number | null>(null);
  const [mdfLng, setMdfLng] = useState<number | null>(null);
  const [locatingMdfGps, setLocatingMdfGps] = useState(false);
  const [mdfSendWa, setMdfSendWa] = useState<boolean>(true);
  const [submittingMdf, setSubmittingMdf] = useState(false);
  const [mdfBootstrap, setMdfBootstrap] = useState<MdfFieldInspectionBootstrap | null>(null);
  const [mdfAuditMap, setMdfAuditMap] = useState<Record<string, MdfAuditRecord>>({});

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
        const merged = mergeSectorSchedules(secJson?.customAffectations, sched);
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
  const clientsWithEvaluation: EvaluatedPosClient[] = useMemo(() => {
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
          frequency:
            secSched && secSched.activeDays.length > 0
              ? "CUSTOM_DAYS"
              : ((c.visit_frequency as VisitFrequencyCode) || undefined),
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
  const counters = useMemo(
    () => computePosClientsCounters(clientsWithEvaluation, todayDate),
    [clientsWithEvaluation, todayDate]
  );

  // Filter and sort clients using deferred search query for smooth PDA typing
  const filteredList = useMemo(
    () =>
      filterAndSortPosClients(clientsWithEvaluation, {
        activeFilter,
        searchQuery: deferredSearchQuery,
        sortByDistance,
        userLocation,
        todayDate,
      }),
    [clientsWithEvaluation, deferredSearchQuery, activeFilter, sortByDistance, userLocation, todayDate]
  );

  const displaySections = useMemo(
    () => groupPosClientsForDisplay(filteredList, activeFilter, isAr, todayDate),
    [filteredList, activeFilter, isAr, todayDate]
  );

  const handleSortByGps = useCallback(() => {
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
  }, [sortByDistance, isAr]);

  const openGpsNavigation = useCallback((e: React.MouseEvent, client: Client) => {
    e.stopPropagation();
    if (client.latitude && client.longitude) {
      const url = `https://www.google.com/maps/dir/?api=1&destination=${client.latitude},${client.longitude}`;
      window.open(url, "_blank");
    } else {
      const q = encodeURIComponent(
        `${client.name} ${client.address || client.sector?.name || "Nador"}`
      );
      const url = `https://www.google.com/maps/search/?api=1&query=${q}`;
      window.open(url, "_blank");
    }
  }, []);

  const handleCalibrateClientGps = useCallback(
    async (e: React.MouseEvent, client: Client) => {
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
            logFieldAuditEvent({
              actionType: "CLIENT_EDITED",
              sellerCode: seller?.seller_code || "UNKNOWN",
              sellerName: seller?.full_name || null,
              agencyCode: agency?.code || null,
              entityType: "client",
              entityId: client.id,
              summary: `GPS calibré pour ${client.name}`,
              metadata: { latitude: lat, longitude: lng, source: "pos" },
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
    },
    [isAr]
  );

  const handlePointageClientGps = useCallback(
    async (e: React.MouseEvent, client: Client) => {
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

            // Evaluate geofence against client coordinates
            const geofenceResult = evaluateGeofence(
              lat,
              lng,
              client.latitude || lat,
              client.longitude || lng,
              DEFAULT_GEOFENCE_RADIUS_M
            );

            // Record CLIENT_POINTAGE event to fleet tracking
            const pingEvent = buildGpsPingEvent(
              seller?.seller_code || "UNKNOWN",
              seller?.full_name || "Unknown Seller",
              null,
              agency?.code || "",
              "CLIENT_POINTAGE",
              lat,
              lng,
              {
                accuracy_m: null,
                speed_kmh: null,
                client_code: client.code || "",
                client_name: client.name || "",
                geofence_distance_m: geofenceResult.distanceMeters,
                geofence_status: geofenceResult.status,
                source: "PDA",
                isOffline: false,
                recorded_at: new Date(),
              }
            );

            if (pingEvent) {
              recordFieldGpsPing(pingEvent);
            }

            // Update client GPS location
            await updateClientGpsLocation({
              clientId: client.id,
              latitude: lat,
              longitude: lng,
            });

            logFieldAuditEvent({
              actionType: "CLIENT_EDITED",
              sellerCode: seller?.seller_code || "UNKNOWN",
              sellerName: seller?.full_name || null,
              agencyCode: agency?.code || null,
              entityType: "client",
              entityId: client.id,
              summary: `Pointage GPS pour ${client.name}`,
              metadata: {
                latitude: lat,
                longitude: lng,
                geofence_status: geofenceResult.status,
                geofence_distance_m: geofenceResult.distanceMeters,
                source: "pos_pointage",
              },
            });

            setClients((prev) =>
              prev.map((c) => (c.id === client.id ? { ...c, latitude: lat, longitude: lng } : c))
            );
            toast.success(
              isAr
                ? `تم تسجيل نقطة زيارة "${client.name}" (${lat.toFixed(4)}, ${lng.toFixed(4)}) 📍`
                : `Client pointage GPS enregistré pour ${client.name} 📍`
            );
          } catch {
            toast.error(isAr ? "تعذر تسجيل نقطة الزيارة" : "Erreur pointage GPS");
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
    },
    [isAr]
  );

  const openMultiStopTourneeRoute = useCallback(() => {
    const url = buildMultiStopTourneeMapsUrl(filteredList, userLocation);
    if (!url) {
      toast.info(
        isAr
          ? "لا يوجد زبائن بإحداثيات GPS في القائمة الحالية لإنشاء المسار"
          : "Aucun client avec coordonnées GPS dans la liste actuelle"
      );
      return;
    }
    window.open(url, "_blank");
  }, [filteredList, userLocation, isAr]);

  const handleScan = useCallback(
    async (decodedText: string) => {
      setShowQrScanner(false);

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

      setSearchQuery(decodedText);
      toast.info(
        isAr
          ? "لم يتم العثور على الزبون في قاعدة البيانات الكاملة، جاري البحث في القائمة الحالية..."
          : "Client non trouvé dans la base complète, recherche dans la liste courante..."
      );
    },
    [isAr, router]
  );

  const handleClientClick = useCallback(
    (client: Client) => {
      router.push(`/sales/new?clientId=${encodeURIComponent(client.id)}`);
    },
    [router]
  );

  const handleEditClient = useCallback(
    (e: React.MouseEvent, client: Client) => {
      e.stopPropagation();
      router.push(`/clients/${encodeURIComponent(client.id)}/edit`);
    },
    [router]
  );

  const handleToggleActions = useCallback((clientId: string) => {
    setRevealedActionsClientId((prev) => (prev === clientId ? null : clientId));
  }, []);

  const handleCloseActions = useCallback(() => {
    setRevealedActionsClientId(null);
  }, []);

  const handleWhatsAppBalance = useCallback(
    (e: React.MouseEvent, client: Client) => {
      e.stopPropagation();
      const msg = buildClientBalanceWhatsAppMessage(
        client,
        seller?.full_name || seller?.seller_code,
        isAr
      );
      window.open(getWhatsAppUrl(client.phone, msg), "_blank");
    },
    [seller?.full_name, seller?.seller_code, isAr]
  );

  const handleOpenVisitModal = useCallback((e: React.MouseEvent, client: Client) => {
    e.stopPropagation();
    setSelectedClientForVisit(client);
    setVisitReasonAr(NO_SALE_REASONS[0].labelAr);
    setCustomReasonNote("");
    setMarkAsPermanentlyClosed(false);
  }, []);

  const handleToggleShopStatusFromPos = useCallback(
    async (e: React.MouseEvent, client: Client, nextStatus: "ACTIF" | "FERME") => {
      e.stopPropagation();
      try {
        await updateClientShopStatus({
          clientId: client.id,
          shopStatus: nextStatus,
          reason: nextStatus === "FERME" ? "Magasin fermé signalé depuis POS" : null,
        });
        logFieldAuditEvent({
          actionType: "CLIENT_EDITED",
          sellerCode: seller?.seller_code || "UNKNOWN",
          sellerName: seller?.full_name || null,
          agencyCode: agency?.code || null,
          entityType: "client",
          entityId: client.id,
          summary: `Statut du magasin du client ${client.name} mis à jour: ${nextStatus}`,
          metadata: {
            client_code: client.code || null,
            shop_status: nextStatus,
            source: "pos",
          },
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
    },
    [isAr, loadClients]
  );

  const handleConfirmNoSaleVisit = useCallback(async () => {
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

      // Record VISIT GPS ping to fleet tracking
      if (lat !== undefined && lng !== undefined) {
        const pingEvent = buildGpsPingEvent(
          seller?.seller_code || "UNKNOWN",
          seller?.full_name || "Unknown Seller",
          null,
          agency?.code || "",
          "VISIT",
          lat,
          lng,
          {
            accuracy_m: null,
            speed_kmh: null,
            client_code: selectedClientForVisit.code || "",
            client_name: selectedClientForVisit.name || "",
            geofence_distance_m: null,
            geofence_status: "UNKNOWN",
            source: "PDA",
            isOffline: false,
            recorded_at: new Date(),
          }
        );
        if (pingEvent) {
          recordFieldGpsPing(pingEvent);
        }
      }

      logFieldAuditEvent({
        actionType: "CLIENT_EDITED",
        sellerCode: seller?.seller_code || "UNKNOWN",
        sellerName: seller?.full_name || null,
        agencyCode: agency?.code || null,
        entityType: "client",
        entityId: selectedClientForVisit.id,
        summary: `Visite sans vente enregistrée (${finalReason})`,
        metadata: { outcome: "NO_SALE", reason: finalReason, gps_lat: lat ?? null, gps_lng: lng ?? null },
      });

      if (markAsPermanentlyClosed) {
        await updateClientShopStatus({
          clientId: selectedClientForVisit.id,
          shopStatus: "FERME",
          reason: finalReason,
        });
      }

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
  }, [
    selectedClientForVisit,
    customReasonNote,
    visitReasonAr,
    markAsPermanentlyClosed,
    seller?.seller_code,
    seller?.full_name,
    agency?.name,
    agency?.code,
    isAr,
    loadClients,
  ]);

  const handleOpenMdfModal = useCallback(
    (e: React.MouseEvent, client: Client) => {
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
      setMdfStatus((existing?.status as PosMdfStatus) || "CONFORME");
      setMdfProblemType(existing?.problemType || "");
      setMdfNote("");
      setMdfLat(initialLat);
      setMdfLng(initialLng);
      setMdfGpsLink(initialGpsLink);
      setMdfSendWa(mdfBootstrap?.autoSendOnSave !== false);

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
    },
    [mdfAuditMap, mdfBootstrap, userLocation, seller?.seller_code, seller?.full_name]
  );

  const handleCaptureMdfGps = useCallback(() => {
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
        toast.error(
          isAr ? "تعذر التقاط إشارة GPS، تأكد من تفعيل الموقع" : "Impossible d'obtenir le signal GPS"
        );
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  }, [isAr, selectedClientForMdf]);

  const handleConfirmMdfAudit = useCallback(async () => {
    if (!selectedClientForMdf) return;
    setSubmittingMdf(true);

    try {
      const targetClient = selectedClientForMdf;
      const nowDate = new Date().toISOString().split("T")[0];
      const cleanCodeFrigo = mdfCodeFrigo.trim();
      const cleanSerial = mdfSerial.trim() || (cleanCodeFrigo ? "" : `MDF-${targetClient.code}`);
      const { effectiveProblem, hasProblem } = resolveMdfEffectiveProblem({
        mdfStatus,
        mdfProblemType,
        mdfNote,
        mdfTempC,
      });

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

      logFieldAuditEvent({
        actionType: "CLIENT_EDITED",
        sellerCode: seller?.seller_code || "UNKNOWN",
        sellerName: seller?.full_name || null,
        agencyCode: agency?.code || null,
        entityType: "client",
        entityId: targetClient.id,
        summary: `Audit MDF pour ${targetClient.name} (${mdfStatus})`,
        metadata: {
          client_code: targetClient.code || null,
          fridge_code: cleanCodeFrigo || null,
          status: mdfStatus,
          temp_c: mdfTempC,
          problem: effectiveProblem || null,
        },
      });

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
  }, [
    selectedClientForMdf,
    mdfCodeFrigo,
    mdfSerial,
    mdfStatus,
    mdfProblemType,
    mdfNote,
    mdfTempC,
    seller?.full_name,
    seller?.seller_code,
    agency?.name,
    agency?.code,
    mdfBootstrap,
    mdfGpsLink,
    mdfLat,
    mdfLng,
    mdfSendWa,
    mdfAuditMap,
    isAr,
  ]);

  return {
    router,
    isAr,
    isAuthenticated,
    mounted,
    loading,
    todayDate,
    searchQuery,
    setSearchQuery,
    activeFilter,
    setActiveFilter,
    showQrScanner,
    setShowQrScanner,
    viewMode,
    toggleViewMode,
    userLocation,
    sortByDistance,
    locatingGps,
    calibratingClientId,
    revealedActionsClientId,
    counters,
    filteredList,
    displaySections,
    frigoBreakdownCodes,
    mdfAuditMap,
    mdfBootstrap,
    // Quick Visit Modal state
    selectedClientForVisit,
    setSelectedClientForVisit,
    visitReasonAr,
    setVisitReasonAr,
    customReasonNote,
    setCustomReasonNote,
    markAsPermanentlyClosed,
    setMarkAsPermanentlyClosed,
    submittingVisit,
    // MDF Audit Modal state
    selectedClientForMdf,
    setSelectedClientForMdf,
    mdfCodeFrigo,
    setMdfCodeFrigo,
    mdfSerial,
    setMdfSerial,
    mdfTempC,
    setMdfTempC,
    mdfStatus,
    setMdfStatus,
    mdfProblemType,
    setMdfProblemType,
    mdfNote,
    setMdfNote,
    mdfGpsLink,
    setMdfGpsLink,
    locatingMdfGps,
    mdfSendWa,
    setMdfSendWa,
    submittingMdf,
    // Stable handlers
    handleSortByGps,
    openGpsNavigation,
    handleCalibrateClientGps,
    openMultiStopTourneeRoute,
    handleScan,
    handleClientClick,
    handleEditClient,
    handleToggleActions,
    handleCloseActions,
    handleWhatsAppBalance,
    handleOpenVisitModal,
    handleToggleShopStatusFromPos,
    handleConfirmNoSaleVisit,
    handleOpenMdfModal,
    handleCaptureMdfGps,
    handleConfirmMdfAudit,
  };
}

export type PosClientsController = ReturnType<typeof usePosClientsController>;
