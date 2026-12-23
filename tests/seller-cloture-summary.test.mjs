import test from "node:test"
import assert from "node:assert/strict"

import {
  computeSellerClotureSummary,
} from "@/lib/summary/cloture-summary-utils"

import {
  normalizeTextForThermal,
  generateClotureZTicketText,
  generateClotureZTicketCommands,
} from "@/lib/print/thermalPrinter"

const baseSales = [
  {
    id: "s1",
    total: 5000,
    grossTotal: 5500,
    discount: 300,
    exchangeTotal: 200,
    paymentMethod: "ESPECE",
    regAmount: 5000,
  },
  {
    id: "s2",
    total: 3000,
    grossTotal: 3000,
    discount: 0,
    exchangeTotal: 0,
    paymentMethod: "CHEQ/EFF",
    regAmount: 3000,
  },
  {
    id: "s3",
    total: 2000,
    grossTotal: 2000,
    discount: 0,
    exchangeTotal: 0,
    paymentMethod: "CREDIT",
    regAmount: 0,
  },
]

test("seller-cloture-summary: computes the eight unified lines", () => {
  const result = computeSellerClotureSummary({
    date: "2026-12-23",
    sales: baseSales,
    collections: [{ amount: 700, paymentMethod: "ESPECE" }],
    expenses: [{ amount: 400 }],
    localExpenses: [{ amount: 100 }],
    offlineSalesCount: 0,
    offlineCollectionsCount: 0,
    resultat: 7200,
    hideRevenue: false,
  })

  assert.equal(result.venteBrute, 10500)
  assert.equal(result.reductions, 500)
  assert.equal(result.venteNet, 10000)
  assert.equal(result.especes, 5000)
  assert.equal(result.collectionsEspeces, 700)
  assert.equal(result.cheques, 3000)
  assert.equal(result.credits, 2000)
  assert.equal(result.depenses, 500)
  assert.equal(result.recette, 5200) // 5000 + 700 - 500
  assert.equal(result.resultat, 7200)
  assert.equal(result.difference, 2000) // surplus
  assert.equal(result.balanceStatus, "SURPLUS")
  assert.equal(result.pendingOfflineCount, 0)
  assert.equal(result.hasPendingOffline, false)
})

test("seller-cloture-summary: BALANCED when difference is 0.00", () => {
  const result = computeSellerClotureSummary({
    date: "2026-12-23",
    sales: baseSales,
    collections: [],
    expenses: [{ amount: 500 }],
    offlineSalesCount: 0,
    offlineCollectionsCount: 0,
    resultat: 4500, // recette = 5000 + 0 - 500 = 4500 -> difference 0 -> BALANCED
  })

  assert.equal(result.recette, 4500)
  assert.equal(result.balanceStatus, "BALANCED")
  assert.equal(result.difference, 0)
})

test("seller-cloture-summary: SHORTAGE when resultat < recette", () => {
  const result = computeSellerClotureSummary({
    date: "2026-12-23",
    sales: baseSales,
    collections: [],
    expenses: [{ amount: 500 }],
    offlineSalesCount: 0,
    offlineCollectionsCount: 0,
    resultat: 4400, // recette 4500 -> difference -100 -> SHORTAGE
  })
  assert.equal(result.balanceStatus, "SHORTAGE")
  assert.equal(result.difference, -100)
})

test("seller-cloture-summary: offline queue warning is raised", () => {
  const result = computeSellerClotureSummary({
    date: "2026-12-23",
    sales: baseSales,
    collections: [],
    expenses: [],
    offlineSalesCount: 3,
    offlineCollectionsCount: 2,
    resultat: 5000,
  })
  assert.equal(result.pendingOfflineCount, 5)
  assert.equal(result.hasPendingOffline, true)
})

test("seller-cloture-summary: hides revenue when hideRevenue is set (UI concern, data kept)", () => {
  const input = {
    date: "2026-12-23",
    sales: baseSales,
    collections: [],
    expenses: [],
    offlineSalesCount: 0,
    offlineCollectionsCount: 0,
    resultat: 5000,
  }
  const revealed = computeSellerClotureSummary({ ...input, hideRevenue: false })
  const hidden = computeSellerClotureSummary({ ...input, hideRevenue: true })
  assert.equal(hidden.hideRevenue, true)
  // raw data preserved for server/desktop sync
  assert.equal(hidden.venteBrute, revealed.venteBrute)
  assert.equal(hidden.recette, revealed.recette)
  assert.equal(hidden.venteBrute, 10500)
})

test("thermal-printer: normalizeTextForThermal strips non-ASCII and emoji", () => {
  assert.equal(normalizeTextForThermal("SALGES"), "SALGES")
  assert.equal(normalizeTextForThermal("Café 100,50 DH"), "Caf 100,50 DH")
  assert.equal(normalizeTextForThermal("Ticket Z 🖨️"), "Ticket Z")
  assert.equal(normalizeTextForThermal("Clôture Vendeur"), "Cl ture Vendeur")
})

test("thermal-printer: generateClotureZTicketText produces clean 32-col ASCII Z-Ticket", () => {
  const text = generateClotureZTicketText({
    sellerCode: "105",
    sellerName: "SAID KENCHOUR",
    agencyName: "Nador Centre",
    date: "23/12/2026",
    time: "14:30:00",
    ticketNumber: "CLZ-23122026",
    venteBrute: 10500,
    reductions: 500,
    venteNet: 10000,
    especes: 5000,
    collectionsEspeces: 700,
    cheques: 3000,
    credits: 2000,
    depenses: 500,
    recette: 5200,
    resultat: 5200,
    difference: 0,
    balanceStatus: "BALANCED",
    billetageCounts: { b200: 2, b100: 0, b50: 1, b20: 0, p10: 0, p5: 0, p2: 0, p1: 0, p05: 0 },
    pendingOfflineCount: 0,
  })

  const lines = text.split("\n")

  // Header branding SALGES (no legacy names)
  assert.ok(lines.some((line) => line.includes("SALGES")), "missing SALGES header")
  assert.ok(!text.includes("Central Danone"), "legacy header must not appear")
  assert.ok(!text.includes("Dépositaire"), "legacy header must not appear")

  // 32-char width enforcement
  for (const line of lines) {
    assert.ok(line.length <= 32, `line exceeds 32 chars: ${JSON.stringify(line)}`)
  }

  // Required content present
  assert.ok(text.includes("VENTE BRUTE"))
  assert.ok(text.includes("VENTE NET"))
  assert.ok(text.includes("ESPECES"))
  assert.ok(text.includes("CHEQUES/EFF"))
  assert.ok(text.includes("CREDITS"))
  assert.ok(text.includes("DEPENSES"))
  assert.ok(text.includes("RECETTE A LIVRER"))
  assert.ok(text.includes("RESULTAT REEL"))
  assert.ok(text.includes("DIFFERENCE"))
  assert.ok(text.includes("BILLETAGE TRESORERIE"))
  assert.ok(text.includes("200 DH x 2 ="))
  assert.ok(text.includes("50 DH x 1 ="))
  assert.ok(text.includes("EMARGEMENT VENDEUR"))
  assert.ok(text.includes("EMARGEMENT CAISSE"))

  // Balanced -> EQUILIBRE
  assert.ok(text.includes("EQUILIBRE"))
})

test("thermal-printer: Z-Ticket colors shortage/surplus statut labels", () => {
  const shortage = generateClotureZTicketText({
    sellerCode: "105",
    sellerName: "SAID KENCHOUR",
    date: "23/12/2026",
    time: "14:30:00",
    ticketNumber: "CLZ-0001",
    venteBrute: 1000,
    reductions: 0,
    venteNet: 1000,
    especes: 800,
    collectionsEspeces: 0,
    cheques: 0,
    credits: 200,
    depenses: 100,
    recette: 700,
    resultat: 600,
    difference: -100,
    balanceStatus: "SHORTAGE",
    billetageCounts: {},
    pendingOfflineCount: 0,
  })
  assert.ok(shortage.includes("MANQUANT"))

  const surplus = generateClotureZTicketText({
    sellerCode: "105",
    sellerName: "SAID KENCHOUR",
    date: "23/12/2026",
    time: "14:30:00",
    ticketNumber: "CLZ-0002",
    venteBrute: 1000,
    reductions: 0,
    venteNet: 1000,
    especes: 800,
    collectionsEspeces: 0,
    cheques: 0,
    credits: 200,
    depenses: 100,
    recette: 700,
    resultat: 900,
    difference: 200,
    balanceStatus: "SURPLUS",
    billetageCounts: {},
    pendingOfflineCount: 0,
  })
  assert.ok(surplus.includes("EXCEDENT"))
})

test("thermal-printer: generateClotureZTicketCommands yields Uint8Array ESC/POS", () => {
  const cmds = generateClotureZTicketCommands({
    sellerCode: "105",
    sellerName: "SAID KENCHOUR",
    date: "23/12/2026",
    time: "14:30:00",
    ticketNumber: "CLZ-0003",
    venteBrute: 1000,
    reductions: 0,
    venteNet: 1000,
    especes: 800,
    collectionsEspeces: 0,
    cheques: 0,
    credits: 200,
    depenses: 100,
    recette: 700,
    resultat: 700,
    difference: 0,
    balanceStatus: "BALANCED",
    billetageCounts: {},
    pendingOfflineCount: 0,
  })
  assert.ok(cmds instanceof Uint8Array)
  assert.equal(cmds[0], 0x1b) // ESC
  assert.equal(cmds[1], 0x40) // ESC @ initialize
})
