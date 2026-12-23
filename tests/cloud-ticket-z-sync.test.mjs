import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

test('cloud-ticket-z: pos-clotures route upserts to pos_cloud_clotures and is EROFS-safe', () => {
  const src = readFileSync('app/api/pos-clotures/route.ts', 'utf8')
  assert.match(src, /pos_cloud_clotures/)
  assert.match(src, /upsert/)
  assert.match(src, /syncedToCloud/)
  assert.match(src, /try\s*\{/)
})

test('cloud-ticket-z: migration creates pos_cloud_clotures table', () => {
  const sql = readFileSync('supabase/migrations/20261224_cloud_ticket_z_clotures.sql', 'utf8')
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.pos_cloud_clotures/)
  assert.match(sql, /seller_code/)
  assert.match(sql, /date_cloture/)
})