/**
 * Canonical Client Field Normalizer
 * Synchronizes synonymous fields across CONTROL VENTES.accdb, YCOM,
 * SALGES_Desktop, and SALGES_pos to prevent silent balance/status drift.
 */
export function normalizeCanonicalClientRecord<T extends Record<string, any>>(raw: T): T {
  if (!raw || typeof raw !== 'object') return raw

  const rawBalance = raw.soldeActuel ?? raw.balance ?? raw.solde ?? 0
  const canonicalBalance = Number(rawBalance) || 0

  const rawCasiers = raw.soldeCasiers ?? raw.casiers_balance ?? 0
  const canonicalCasiers = Number(rawCasiers) || 0

  const isClosed =
    raw.statutMagasin === 'FERME' ||
    raw.shop_status === 'FERME' ||
    raw.active === false ||
    raw.is_active === false

  const lastVisit = raw.last_visit_at ?? raw.dernierVisite

  const rawPrixType = String(raw.prixType ?? raw.prix_type ?? 'detail').toLowerCase()
  const canonicalPrixType = rawPrixType.includes('gros') ? 'gros' : 'detail'

  const normalized: Record<string, any> = {
    ...raw,
    soldeActuel: canonicalBalance,
    solde: canonicalBalance,
    balance: canonicalBalance,
    soldeCasiers: canonicalCasiers,
    casiers_balance: canonicalCasiers,
    statutMagasin: isClosed ? 'FERME' : 'ACTIF',
    shop_status: isClosed ? 'FERME' : 'ACTIF',
    active: !isClosed,
    is_active: !isClosed,
    prixType: canonicalPrixType,
    prix_type: canonicalPrixType,
  }

  if (lastVisit !== undefined && lastVisit !== null && String(lastVisit).trim() !== '') {
    normalized.last_visit_at = lastVisit
    normalized.dernierVisite = lastVisit
  }

  return normalized as T
}
