/**
 * محرك جدولة وتتبع وتقييم الزبائن الموحد (SALGES Smart Visit & Evaluation Engine)
 * يدمج منطق جدولة الزيارات مع منطق CONTROL VENTES.accdb (استعلامات r00, R00JourdeVisite, DernierVisite_Mis, CalculateDistance)
 * يعمل في الخلفية لتغذية الشاشات الحالية دون إضافة أي شاشة جديدة.
 */

export type VisitFrequencyCode =
  | 'DAILY_EXCEPT_REST'
  | 'THREE_DAYS_MWF'
  | 'THREE_DAYS_TTS'
  | 'TWO_DAYS_MON_THU'
  | 'TWO_DAYS_TUE_FRI'
  | 'TWO_DAYS_WED_SAT'
  | 'ONE_DAY_WEEKLY'
  | 'CUSTOM_DAYS'

export type DayOfWeek = 0 | 1 | 2 | 3 | 4 | 5 | 6

export type ClientVisitVisualStatus =
  | 'VISITED_TODAY'
  | 'OVERDUE'
  | 'DUE_TODAY'
  | 'REST_DAY'
  | 'UPCOMING'

export interface VisitScheduleConfig {
  frequency: VisitFrequencyCode
  customDays?: DayOfWeek[]
  sellerRestDay?: DayOfWeek
}

/**
 * مؤشرات تقييم مسحوبات الزبون الشهرية المطابقة لاستعلام [r00] و [F_Clients_Analyses]
 */
export interface ClientR00Evaluation {
  mois: string        // Format([Date],"yyyymm")
  nbj: number         // JoursOuvrablesMoisSansVendredi([Date])
  deriveCaJour: number // Round((Sum(TTC hors 1040)/NBJ)/50)*50
  uhtPackSem: number  // Round(Sum(QT 1040)/NBJ/6*7)
  raibiSem: number    // Round(Sum(QT 1160)/NBJ/6*7)
  lpUniteJour: number // Fix(Sum(QT 1010)/NBJ)
  fddUniteMois: number // Fix(Sum(QT 1400))
  frequanceHebdo: number // Abs([lundi]+[mardi]+[mercredi]+[jeudi]+[Vendredi]+[Samedi]+[Dimanche])
}

export interface ClientVisitEvaluation {
  status: ClientVisitVisualStatus
  isScheduledToday: boolean
  isVisitedToday: boolean
  isOverdue: boolean
  daysSinceLastVisit: number | null
  overdueDays: number
  maxAllowedGapDays: number
  frequance: number
  dernierVisitec: string
  periodeDays: number
  distanceKmFromDepot: number
  gpsLink: string
  scheduledDaysLabelsAr: string[]
  scheduledDaysLabelsFr: string[]
  statusLabelAr: string
  statusLabelFr: string
  badgeColorClass: string
  cardBorderClass: string
  r00Evaluation?: ClientR00Evaluation
}

export const DAY_NAMES_AR: Record<DayOfWeek, string> = {
  0: 'الأحد',
  1: 'الإثنين',
  2: 'الثلاثاء',
  3: 'الأربعاء',
  4: 'الخميس',
  5: 'الجمعة',
  6: 'السبت',
}

export const DAY_NAMES_FR: Record<DayOfWeek, string> = {
  0: 'Dimanche',
  1: 'Lundi',
  2: 'Mardi',
  3: 'Mercredi',
  4: 'Jeudi',
  5: 'Vendredi',
  6: 'Samedi',
}

export const VISIT_FREQUENCY_OPTIONS: Array<{
  value: VisitFrequencyCode
  labelAr: string
  labelFr: string
  defaultDays: DayOfWeek[]
  maxGapDays: number
}> = [
  {
    value: 'DAILY_EXCEPT_REST',
    labelAr: 'يومياً (ما عدا يوم الراحة - 6 أيام)',
    labelFr: 'Quotidien (6j/7 sauf repos)',
    defaultDays: [1, 2, 3, 4, 5, 6],
    maxGapDays: 1,
  },
  {
    value: 'THREE_DAYS_MWF',
    labelAr: 'يوم ويوم لا (3 أيام: الإثنين - الأربعاء - الجمعة)',
    labelFr: '3 Jours/Sem (Lun - Mer - Ven)',
    defaultDays: [1, 3, 5],
    maxGapDays: 2,
  },
  {
    value: 'THREE_DAYS_TTS',
    labelAr: 'يوم ويوم لا (3 أيام: الثلاثاء - الخميس - السبت)',
    labelFr: '3 Jours/Sem (Mar - Jeu - Sam)',
    defaultDays: [2, 4, 6],
    maxGapDays: 2,
  },
  {
    value: 'TWO_DAYS_MON_THU',
    labelAr: 'يومان أسبوعياً (الإثنين - الخميس)',
    labelFr: '2 Jours/Sem (Lun - Jeu)',
    defaultDays: [1, 4],
    maxGapDays: 4,
  },
  {
    value: 'TWO_DAYS_TUE_FRI',
    labelAr: 'يومان أسبوعياً (الثلاثاء - الجمعة)',
    labelFr: '2 Jours/Sem (Mar - Ven)',
    defaultDays: [2, 5],
    maxGapDays: 4,
  },
  {
    value: 'TWO_DAYS_WED_SAT',
    labelAr: 'يومان أسبوعياً (الأربعاء - السبت)',
    labelFr: '2 Jours/Sem (Mer - Sam)',
    defaultDays: [3, 6],
    maxGapDays: 4,
  },
  {
    value: 'ONE_DAY_WEEKLY',
    labelAr: 'يوم واحد أسبوعياً',
    labelFr: '1 Jour/Semaine (Hebdomadaire)',
    defaultDays: [3],
    maxGapDays: 7,
  },
  {
    value: 'CUSTOM_DAYS',
    labelAr: 'أيام مخصصة',
    labelFr: 'Jours personnalisés',
    defaultDays: [1, 3, 5],
    maxGapDays: 3,
  },
]

// إحداثيات المستودع المرجعية المعتمدة في F_Clients_REGION بالناظور
export const SALGES_DEPOT_REF_COORDS = {
  lat: 35.165578,
  lng: -2.958782,
} as const

/**
 * يطابق دالة Access: JoursOuvrablesMoisSansVendredi([Date]) في استعلام r00
 */
export function joursOuvrablesMoisSansVendredi(dateInput?: string | Date | null): number {
  const dt = dateInput ? new Date(dateInput) : new Date()
  const safeDate = Number.isNaN(dt.getTime()) ? new Date() : dt
  const year = safeDate.getFullYear()
  const month = safeDate.getMonth()
  const daysInMonth = new Date(year, month + 1, 0).getDate()

  let count = 0
  for (let d = 1; d <= daysInMonth; d++) {
    if (new Date(year, month, d).getDay() !== 5) {
      count++
    }
  }
  return count > 0 ? count : 26
}

/**
 * يطابق دالة Access: CreateMapsLink00([XLatitude],[YLatitude])
 */
export function createMapsLink00(
  xLat?: number | string | null,
  yLng?: number | string | null
): string {
  const lat = Number(String(xLat ?? '').replace(',', '.'))
  const lng = Number(String(yLng ?? '').replace(',', '.'))
  if (!lat || !lng || Number.isNaN(lat) || Number.isNaN(lng)) return ''
  return `https://www.google.com/maps?q=${lat},${lng}`
}

/**
 * يطابق دالة Access: CalculateDistance(35.165578, -2.958782, [XLatitude], [YLatitude])
 */
export function calculateDistanceFromDepot(
  xLat?: number | string | null,
  yLng?: number | string | null
): number {
  const lat2 = Number(String(xLat ?? '').replace(',', '.'))
  const lon2 = Number(String(yLng ?? '').replace(',', '.'))
  if (!lat2 || !lon2 || Number.isNaN(lat2) || Number.isNaN(lon2)) return 9999

  const toRad = (deg: number) => (deg * Math.PI) / 180
  const R = 6371
  const dLat = toRad(lat2 - SALGES_DEPOT_REF_COORDS.lat)
  const dLon = toRad(lon2 - SALGES_DEPOT_REF_COORDS.lng)
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(SALGES_DEPOT_REF_COORDS.lat)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2)
  return Number((R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))).toFixed(4))
}

/**
 * يطابق استعلام [R00JourdeVisite] و [R00JourdeVisite_mis]:
 * يستنتج أيام الزيارة الفعلية للزبون من فواتير مبيعاته (إذا تكررت الفاتورة > 1 في نفس اليوم من الأسبوع)
 */
export function inferVisitDaysFromSalesHistory(
  sales: Array<{ date: string; document?: string }>,
  referenceDate: Date = new Date()
): DayOfWeek[] {
  if (!sales || sales.length === 0) return []

  const prevMonth = new Date(referenceDate.getFullYear(), referenceDate.getMonth() - 1, 1)
  const targetYm = `${prevMonth.getFullYear()}${String(prevMonth.getMonth() + 1).padStart(2, '0')}`

  const docsByDay: Record<DayOfWeek, Set<string>> = {
    0: new Set(),
    1: new Set(),
    2: new Set(),
    3: new Set(),
    4: new Set(),
    5: new Set(),
    6: new Set(),
  }

  for (const s of sales) {
    const dt = new Date(s.date)
    if (Number.isNaN(dt.getTime())) continue
    const ym = `${dt.getFullYear()}${String(dt.getMonth() + 1).padStart(2, '0')}`
    if (ym === targetYm) {
      const day = dt.getDay() as DayOfWeek
      docsByDay[day].add(s.document || s.date)
    }
  }

  // إذا لم توجد مبيعات في الشهر السابق، نفحص إجمالي سجل المبيعات المتاح
  const hasPrevMonthData = Object.values(docsByDay).some((set) => set.size > 0)
  if (!hasPrevMonthData) {
    for (const s of sales) {
      const dt = new Date(s.date)
      if (Number.isNaN(dt.getTime())) continue
      const day = dt.getDay() as DayOfWeek
      docsByDay[day].add(s.document || s.date)
    }
  }

  // TRANSFORM IIf(Count([Document])>1,-1,0) باستثناء الجمعة كما في R00JourdeVisite_mis
  const activeDays: DayOfWeek[] = []
  ;([1, 2, 3, 4, 6, 0] as DayOfWeek[]).forEach((day) => {
    if (docsByDay[day].size > 1) {
      activeDays.push(day)
    }
  })

  return activeDays
}

/**
 * يطابق استعلام [r00] لتقييم مسحوبات الزبون الشهرية:
 * Derivé ca/j, UHTpack/SEM, Raibi, LP u/JOUR, FDD u/MOIS
 */
export function evaluateClientR00Metrics(
  sales: Array<{
    date: string
    famille?: string
    codeArticle?: string
    designation?: string
    qt: number
    ttc: number
  }>,
  targetYearMonth?: string
): ClientR00Evaluation {
  const now = new Date()
  const defaultYm =
    targetYearMonth || `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}`
  const nbj = joursOuvrablesMoisSansVendredi(now)

  let deriveTtcSum = 0
  let uhtQtSum = 0
  let raibiQtSum = 0
  let lpQtSum = 0
  let fddQtSum = 0
  const activeDaysSet = new Set<number>()

  for (const s of sales) {
    const dt = new Date(s.date)
    if (!Number.isNaN(dt.getTime())) {
      const ym = `${dt.getFullYear()}${String(dt.getMonth() + 1).padStart(2, '0')}`
      if (targetYearMonth && ym !== targetYearMonth) continue
      activeDaysSet.add(dt.getDay())
    }

    const fam = `${s.famille || ''} ${s.codeArticle || ''} ${s.designation || ''}`.toUpperCase()
    const qt = Number(s.qt || 0)
    const ttc = Number(s.ttc || 0)

    const isUht1040 = fam.includes('1040') || fam.includes('LAIT UHT SALIM')
    const isRaibi1160 = fam.includes('1160') || fam.includes('JAMILA GRENADINE')
    const isLp1010 = fam.includes('1010') || fam.includes('LP SALIM ELO 47CL')
    const isFdd1400 = fam.includes('1400') || fam.includes('CDL 96P')

    if (!isUht1040) {
      deriveTtcSum += ttc
    } else {
      uhtQtSum += qt
    }

    if (isRaibi1160) raibiQtSum += qt
    if (isLp1010) lpQtSum += qt
    if (isFdd1400) fddQtSum += qt
  }

  return {
    mois: defaultYm,
    nbj,
    deriveCaJour: Math.round(deriveTtcSum / nbj / 50) * 50,
    uhtPackSem: Math.round((uhtQtSum / nbj / 6) * 7),
    raibiSem: Math.round((raibiQtSum / nbj / 6) * 7),
    lpUniteJour: Math.trunc(lpQtSum / nbj),
    fddUniteMois: Math.trunc(fddQtSum),
    frequanceHebdo: activeDaysSet.size,
  }
}

/**
 * يستنتج أيام الزيارة تلقائياً من سجل المبيعات (R00JourdeVisite) أو من اسم القطاع/الملاحظات
 */
export function inferScheduleFromSectorOrNotes(
  sectorName?: string | null,
  notesOrAddress?: string | null,
  salesHistory?: Array<{ date: string; document?: string }>
): VisitScheduleConfig {
  if (salesHistory && salesHistory.length > 0) {
    const salesDays = inferVisitDaysFromSalesHistory(salesHistory)
    if (salesDays.length >= 6) {
      return { frequency: 'DAILY_EXCEPT_REST', customDays: salesDays }
    }
    if (salesDays.length > 0) {
      return { frequency: 'CUSTOM_DAYS', customDays: salesDays }
    }
  }

  const text = `${sectorName || ''} ${notesOrAddress || ''}`.toLowerCase()

  if (text.includes('mar-jeu-sam') || text.includes('ثلاثاء-خميس-سبت')) {
    return { frequency: 'THREE_DAYS_TTS', customDays: [2, 4, 6] }
  }
  if (text.includes('lun-mer-ven') || text.includes('اثنين-اربعاء-جمعة')) {
    return { frequency: 'THREE_DAYS_MWF', customDays: [1, 3, 5] }
  }

  const detectedDays: DayOfWeek[] = []
  if (text.includes('lun') || text.includes('الاثنين') || text.includes('الإثنين')) detectedDays.push(1)
  if (text.includes('mar') || text.includes('الثلاثاء')) detectedDays.push(2)
  if (text.includes('mer') || text.includes('الاربعاء') || text.includes('الأربعاء')) detectedDays.push(3)
  if (text.includes('jeu') || text.includes('الخميس')) detectedDays.push(4)
  if (text.includes('ven') || text.includes('الجمعة')) detectedDays.push(5)
  if (text.includes('sam') || text.includes('السبت')) detectedDays.push(6)

  if (detectedDays.length === 1) {
    return { frequency: 'ONE_DAY_WEEKLY', customDays: detectedDays }
  }
  if (detectedDays.length >= 2) {
    return { frequency: 'CUSTOM_DAYS', customDays: detectedDays }
  }

  return { frequency: 'THREE_DAYS_MWF', customDays: [1, 3, 5] }
}

export function getActiveVisitDays(config: VisitScheduleConfig): DayOfWeek[] {
  const restDay: DayOfWeek = config.sellerRestDay ?? 0
  let days: DayOfWeek[] = []

  switch (config.frequency) {
    case 'DAILY_EXCEPT_REST':
      days = ([0, 1, 2, 3, 4, 5, 6] as DayOfWeek[]).filter((d) => d !== restDay)
      break
    case 'THREE_DAYS_MWF':
      days = [1, 3, 5]
      break
    case 'THREE_DAYS_TTS':
      days = [2, 4, 6]
      break
    case 'TWO_DAYS_MON_THU':
      days = [1, 4]
      break
    case 'TWO_DAYS_TUE_FRI':
      days = [2, 5]
      break
    case 'TWO_DAYS_WED_SAT':
      days = [3, 6]
      break
    case 'ONE_DAY_WEEKLY':
    case 'CUSTOM_DAYS':
      days = config.customDays && config.customDays.length > 0 ? config.customDays : [3]
      break
  }

  return days.filter((d) => d !== restDay)
}

export function getMaxAllowedGapDays(frequency: VisitFrequencyCode, activeDaysCount: number): number {
  if (frequency === 'DAILY_EXCEPT_REST' || activeDaysCount >= 6) return 1
  if (activeDaysCount === 3) return 2
  if (activeDaysCount === 2) return 4
  if (activeDaysCount === 1) return 7
  return 3
}

/**
 * الدالة الرئيسية لتقييم حالة زيارة الزبون وتحديث مؤشراته (تغذي الشاشات الحالية مباشرة)
 */
export function evaluateClientVisitStatus(params: {
  lastVisitIso?: string | null
  maxSaleDateIso?: string | null
  notesOrAddress?: string | null
  sectorName?: string | null
  xLatitude?: number | string | null
  yLatitude?: number | string | null
  schedule?: Partial<VisitScheduleConfig>
  salesHistory?: Array<{
    date: string
    document?: string
    famille?: string
    codeArticle?: string
    designation?: string
    qt: number
    ttc: number
  }>
  now?: Date
}): ClientVisitEvaluation {
  const now = params.now || new Date()
  const todayDay = now.getDay() as DayOfWeek
  const inferred = inferScheduleFromSectorOrNotes(
    params.sectorName,
    params.notesOrAddress,
    params.salesHistory
  )

  const config: VisitScheduleConfig = {
    frequency: params.schedule?.frequency || inferred.frequency,
    customDays: params.schedule?.customDays || inferred.customDays,
    sellerRestDay: params.schedule?.sellerRestDay ?? 0,
  }

  const activeDays = getActiveVisitDays(config)
  const frequance = activeDays.length
  const isRestDay = todayDay === (config.sellerRestDay ?? 0)
  const isScheduledToday = !isRestDay && activeDays.includes(todayDay)

  // تطبيق منطق DernierVisite_Mis: أخذ أحدث تاريخ بين الزيارة المسجلة وأحدث فاتورة مبيعات (MaxDeDate)
  let effectiveLastVisitIso = params.lastVisitIso || null
  if (params.maxSaleDateIso) {
    if (!effectiveLastVisitIso || params.maxSaleDateIso > effectiveLastVisitIso) {
      effectiveLastVisitIso = params.maxSaleDateIso
    }
  }

  // تطبيق منطق R00LocalisationsClients: Nz([DernierVisite], Date()-30)
  const thirtyDaysAgoIso = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000)
    .toISOString()
    .split('T')[0]
  const dernierVisitec = effectiveLastVisitIso
    ? effectiveLastVisitIso.split('T')[0]
    : thirtyDaysAgoIso

  let explicitDaysFromNote: number | null = null
  const noteMatch = String(params.notesOrAddress || '').match(/منذ\s+(\d+)\s*يوم/)
  if (noteMatch && noteMatch[1]) {
    explicitDaysFromNote = parseInt(noteMatch[1], 10)
  }

  let daysSinceLastVisit: number | null = explicitDaysFromNote
  let isVisitedToday = false

  if (effectiveLastVisitIso) {
    const lastDate = new Date(effectiveLastVisitIso)
    if (!Number.isNaN(lastDate.getTime())) {
      const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
      const startOfLast = new Date(
        lastDate.getFullYear(),
        lastDate.getMonth(),
        lastDate.getDate()
      ).getTime()
      const diffDays = Math.round((startOfToday - startOfLast) / (1000 * 60 * 60 * 24))
      daysSinceLastVisit = Math.max(0, diffDays)
      isVisitedToday = diffDays === 0
    }
  }

  // Periode = DateDiff("d", Nz([DernierVisite], Date()-30), Date())
  const periodeDays = daysSinceLastVisit !== null ? daysSinceLastVisit : 30

  const maxAllowedGapDays = getMaxAllowedGapDays(config.frequency, activeDays.length)
  const effectiveMaxGap =
    todayDay === (((config.sellerRestDay ?? 0) + 1) % 7) ? maxAllowedGapDays + 1 : maxAllowedGapDays

  const isOverdue =
    !isVisitedToday && daysSinceLastVisit !== null && daysSinceLastVisit > effectiveMaxGap

  const overdueDays =
    isOverdue && daysSinceLastVisit !== null
      ? Math.max(1, daysSinceLastVisit - maxAllowedGapDays)
      : 0

  const scheduledDaysLabelsAr = activeDays.map((d) => DAY_NAMES_AR[d])
  const scheduledDaysLabelsFr = activeDays.map((d) => DAY_NAMES_FR[d])
  const distanceKmFromDepot = calculateDistanceFromDepot(params.xLatitude, params.yLatitude)
  const gpsLink = createMapsLink00(params.xLatitude, params.yLatitude)
  const r00Evaluation = params.salesHistory
    ? evaluateClientR00Metrics(params.salesHistory)
    : undefined

  if (isVisitedToday) {
    return {
      status: 'VISITED_TODAY',
      isScheduledToday,
      isVisitedToday: true,
      isOverdue: false,
      daysSinceLastVisit: 0,
      overdueDays: 0,
      maxAllowedGapDays,
      frequance,
      dernierVisitec,
      periodeDays: 0,
      distanceKmFromDepot,
      gpsLink,
      scheduledDaysLabelsAr,
      scheduledDaysLabelsFr,
      statusLabelAr: 'تمت الزيارة اليوم ✓',
      statusLabelFr: 'Visité aujourd’hui ✓',
      badgeColorClass: 'bg-emerald-600 text-white',
      cardBorderClass: 'border-emerald-500 bg-emerald-50/40 ring-1 ring-emerald-500/30',
      r00Evaluation,
    }
  }

  if (isOverdue) {
    return {
      status: 'OVERDUE',
      isScheduledToday,
      isVisitedToday: false,
      isOverdue: true,
      daysSinceLastVisit,
      overdueDays,
      maxAllowedGapDays,
      frequance,
      dernierVisitec,
      periodeDays,
      distanceKmFromDepot,
      gpsLink,
      scheduledDaysLabelsAr,
      scheduledDaysLabelsFr,
      statusLabelAr: `متأخر منذ ${daysSinceLastVisit} يوم ⚠️`,
      statusLabelFr: `En retard (${daysSinceLastVisit}j) ⚠️`,
      badgeColorClass: 'bg-red-600 text-white animate-pulse',
      cardBorderClass: 'border-red-500 bg-red-50/50 ring-1 ring-red-500/40',
      r00Evaluation,
    }
  }

  if (isScheduledToday) {
    return {
      status: 'DUE_TODAY',
      isScheduledToday: true,
      isVisitedToday: false,
      isOverdue: false,
      daysSinceLastVisit,
      overdueDays: 0,
      maxAllowedGapDays,
      frequance,
      dernierVisitec,
      periodeDays,
      distanceKmFromDepot,
      gpsLink,
      scheduledDaysLabelsAr,
      scheduledDaysLabelsFr,
      statusLabelAr: 'مبرمج للزيارة اليوم 📅',
      statusLabelFr: 'À visiter aujourd’hui 📅',
      badgeColorClass: 'bg-amber-500 text-slate-950 font-bold',
      cardBorderClass: 'border-amber-400 bg-amber-50/30',
      r00Evaluation,
    }
  }

  return {
    status: isRestDay ? 'REST_DAY' : 'UPCOMING',
    isScheduledToday: false,
    isVisitedToday: false,
    isOverdue: false,
    daysSinceLastVisit,
    overdueDays: 0,
    maxAllowedGapDays,
    frequance,
    dernierVisitec,
    periodeDays,
    distanceKmFromDepot,
    gpsLink,
    scheduledDaysLabelsAr,
    scheduledDaysLabelsFr,
    statusLabelAr: isRestDay ? 'يوم راحة' : `الزيارة: ${scheduledDaysLabelsAr.join('، ')}`,
    statusLabelFr: isRestDay ? 'Jour de repos' : `Jours: ${scheduledDaysLabelsFr.join(', ')}`,
    badgeColorClass: 'bg-slate-600 text-white',
    cardBorderClass: 'border-slate-200 bg-white',
    r00Evaluation,
  }
}
