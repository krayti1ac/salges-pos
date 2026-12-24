import test from "node:test"
import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"

import {
  buildFieldAuditEvent,
  resolveAuditSeverity,
  isErofsError,
} from "@/lib/audit/field-audit-engine"
import {
  clearPendingAuditEvents,
  flushPendingAuditLogs,
  getPendingAuditEvents,
  logFieldAuditEvent,
} from "@/lib/audit/field-audit-reporter"

const rootDir = path.resolve(import.meta.dirname, "..")

const originalFetch = globalThis.fetch
const originalNavigator = globalThis.navigator

function setOnline(online) {
  Object.defineProperty(globalThis, "navigator", {
    value: { onLine: online },
    configurable: true,
  })
}

function setFetch(handler) {
  globalThis.fetch = handler
}

function installFetchResponse(status, payload) {
  setFetch(async () => ({
    ok: status >= 200 && status < 300,
    status,
    json: async () => payload,
  }))
}

test.beforeEach(() => {
  clearPendingAuditEvents()
  setOnline(false)
  setFetch(async () => ({
    ok: false,
    status: 500,
    json: async () => ({ ok: false }),
  }))
})

test.after(() => {
  globalThis.fetch = originalFetch
  Object.defineProperty(globalThis, "navigator", {
    value: originalNavigator,
    configurable: true,
  })
})

test("resolveAuditSeverity classifies critical, warning, and info events", () => {
  assert.equal(resolveAuditSeverity("SALE_DELETED", {}), "CRITICAL")
  assert.equal(resolveAuditSeverity("CART_CLEARED", { item_count: 3 }), "WARNING")
  assert.equal(resolveAuditSeverity("CART_CLEARED", { items: [1, 2, 3, 4] }), "WARNING")
  assert.equal(resolveAuditSeverity("CART_CLEARED", { item_count: 2 }), "INFO")
  assert.equal(resolveAuditSeverity("PRICE_OVERRIDE", {}), "WARNING")
  assert.equal(resolveAuditSeverity("CREDIT_LIMIT_BLOCKED", {}), "WARNING")
  assert.equal(resolveAuditSeverity("SALE_CREATED", {}), "INFO")
  assert.equal(resolveAuditSeverity("PAYMENT_RECORDED", {}), "INFO")
})

test("buildFieldAuditEvent generates unique ids and honors explicit ids", () => {
  const base = {
    sellerCode: "105",
    sellerName: "TEST SELLER",
    agencyCode: "AG-1",
    actionType: "SALE_CREATED",
    entityType: "sale",
    entityId: "sale-1",
    amount: "12.345",
    summary: "  Vente testée  ",
    metadata: { product_code: "A1" },
  }

  const first = buildFieldAuditEvent(base)
  const second = buildFieldAuditEvent(base)

  assert.notEqual(first.id, second.id)
  assert.equal(first.severity, "INFO")
  assert.equal(first.amount, 12.35)
  assert.equal(first.summary, "Vente testée")
  assert.equal(first.seller_code, "105")
  assert.equal(first.entity_type, "sale")
  assert.equal(first.is_offline, false)
  assert.equal(first.synced_at, null)
  assert.equal(first.metadata.product_code, "A1")

  const explicit = buildFieldAuditEvent({ ...base, id: "fixed-event-id" })
  assert.equal(explicit.id, "fixed-event-id")
})

test("buildFieldAuditEvent truncates summaries, redacts secrets, and normalizes timestamps", () => {
  const event = buildFieldAuditEvent({
    sellerCode: "105",
    actionType: "SALE_EDITED",
    summary: "x".repeat(1000),
    metadata: {
      password: "hunter2",
      authorization: "Bearer token",
      note: "keep me",
      nested: { token: "abc", ok: true },
    },
    occurredAt: "2026-12-25T10:00:00.000Z",
    isOffline: true,
  })

  assert.equal(event.summary.length, 500)
  assert.equal(event.metadata.password, "[REDACTED]")
  assert.equal(event.metadata.authorization, "[REDACTED]")
  assert.equal(event.metadata.nested.token, "[REDACTED]")
  assert.equal(event.metadata.nested.ok, true)
  assert.equal(event.occurred_at, "2026-12-25T10:00:00.000Z")
  assert.equal(event.is_offline, true)
  assert.equal(event.synced_at, null)
})

test("offline queue keeps events and deduplicates by id", async () => {
  setOnline(false)

  logFieldAuditEvent({
    sellerCode: "105",
    actionType: "SALE_CREATED",
    entityType: "sale",
    entityId: "sale-offline-1",
    summary: "Vente hors ligne",
    metadata: { offline: true },
  })
  logFieldAuditEvent({
    id: "same-id",
    sellerCode: "105",
    actionType: "CART_CLEARED",
    summary: "Premier",
    metadata: { item_count: 4 },
  })
  logFieldAuditEvent({
    id: "same-id",
    sellerCode: "105",
    actionType: "CART_CLEARED",
    summary: "Remplacé",
    metadata: { item_count: 4 },
  })

  const pending = getPendingAuditEvents()
  assert.equal(pending.length, 2)
  assert.equal(pending.some((event) => event.id === "same-id"), true)
  assert.equal(pending.find((event) => event.id === "same-id").summary, "Remplacé")
  assert.equal(pending.some((event) => event.action_type === "SALE_CREATED"), true)
})

test("flush sends pending events and clears only the delivered queue", async () => {
  setOnline(false)
  const sent = []

  setFetch(async (url, options) => {
    const body = JSON.parse(options.body)
    sent.push({ url, body })
    return {
      ok: true,
      status: 200,
      json: async () => ({ ok: true, received: body.events.map((event) => event.id), failed: [] }),
    }
  })

  logFieldAuditEvent({
    sellerCode: "105",
    actionType: "SALE_CREATED",
    entityType: "sale",
    entityId: "sale-1",
    summary: "Vente en ligne",
  })
  assert.equal(getPendingAuditEvents().length, 1)

  setOnline(true)
  const flushed = await flushPendingAuditLogs()

  assert.equal(flushed, true)
  assert.equal(sent.length, 1)
  assert.equal(sent[0].url, "/api/pos-audit-log")
  assert.equal(sent[0].body.events.length, 1)
  assert.equal(sent[0].body.events[0].action_type, "SALE_CREATED")
  assert.equal(getPendingAuditEvents().length, 0)
})

test("failed flush keeps the queue for retry and succeeds later", async () => {
  setOnline(false)

  logFieldAuditEvent({
    sellerCode: "105",
    actionType: "SALE_EDITED",
    entityType: "sale",
    entityId: "sale-retry",
    summary: "Modification à réessayer",
  })
  assert.equal(getPendingAuditEvents().length, 1)

  setOnline(true)
  installFetchResponse(500, { ok: false })
  assert.equal(await flushPendingAuditLogs(), false)
  assert.equal(getPendingAuditEvents().length, 1)

  installFetchResponse(200, { ok: true, received: 1, failed: [] })
  assert.equal(await flushPendingAuditLogs(), true)
  assert.equal(getPendingAuditEvents().length, 0)
})

test("EROFS failures are non-destructive and retain the queue", async () => {
  setOnline(false)

  logFieldAuditEvent({
    sellerCode: "105",
    actionType: "CLOTURE_SUBMITTED",
    entityType: "cloture",
    entityId: "cloture-2026-12-25",
    summary: "Clôture à réessayer",
  })

  setOnline(true)
  setFetch(async () => {
    const error = new Error("Read-only file system")
    error.code = "EROFS"
    throw error
  })

  assert.equal(await flushPendingAuditLogs(), false)
  assert.equal(getPendingAuditEvents().length, 1)
  assert.equal(isErofsError(null), false)
  assert.equal(isErofsError({ code: "EROFS" }), true)
  assert.equal(isErofsError(new Error("HTTP 507")), true)
})

test("partial server acknowledgement removes only received ids", async () => {
  setOnline(false)

  logFieldAuditEvent({
    id: "event-a",
    sellerCode: "105",
    actionType: "SALE_CREATED",
    summary: "A",
  })
  logFieldAuditEvent({
    id: "event-b",
    sellerCode: "105",
    actionType: "SALE_CREATED",
    summary: "B",
  })

  setOnline(true)
  setFetch(async () => ({
    ok: true,
    status: 200,
    json: async () => ({ ok: true, received: ["event-a"], failed: ["event-b"] }),
  }))

  assert.equal(await flushPendingAuditLogs(), false)
  const remaining = getPendingAuditEvents()
  assert.deepEqual(remaining.map((event) => event.id), ["event-b"])
})

test("pending queue is capped at 500 events and keeps the newest", () => {
  setOnline(false)

  for (let index = 0; index < 505; index += 1) {
    logFieldAuditEvent({
      sellerCode: "105",
      actionType: "SALE_CREATED",
      entityId: `sale-${index}`,
      summary: `Event ${index}`,
    })
  }

  const pending = getPendingAuditEvents()
  assert.equal(pending.length, 500)
  assert.equal(pending.some((event) => event.entity_id === "sale-0"), false)
  assert.equal(pending.some((event) => event.entity_id === "sale-504"), true)
})

test("audit API route follows the upsert and EROFS-safe contracts", () => {
  const routeSource = fs.readFileSync(
    path.join(rootDir, "app", "api", "pos-audit-log", "route.ts"),
    "utf8"
  )

  assert.match(routeSource, /pos_field_audit_log/)
  assert.match(routeSource, /onConflict: "id"/)
  assert.match(routeSource, /requireSellerSessionApi/)
  assert.match(routeSource, /EROFS/)
  assert.match(routeSource, /503/)
  assert.match(routeSource, /retryable: true/)
})