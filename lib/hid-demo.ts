import "server-only"
import { isAbsolute } from "node:path"
import { DatabaseSync } from "node:sqlite"
import { z } from "zod"

export const demoPayload = {
  demo_id: "hackredcon-2026",
  computer_name: "DEMO-LAPTOP",
  username: "DemoUser",
  environment: "Conference-Lab",
  demo_api_key: "FAKE-KEY-12345",
} as const

export const demoSchema = z.object({
  demo_id: z.literal(demoPayload.demo_id),
  computer_name: z.literal(demoPayload.computer_name),
  username: z.literal(demoPayload.username),
  environment: z.literal(demoPayload.environment),
  demo_api_key: z.literal(demoPayload.demo_api_key),
}).strict()

const windowMs = 10_000
const maxAttempts = 10
const receiptTtlMs = 24 * 60 * 60 * 1000
const hidDemoEnabledByDefault = true

let database: DatabaseSync | undefined

export function hidDemoEnabled() {
  const enabled = process.env.HID_DEMO_ENABLED
  return enabled === undefined ? hidDemoEnabledByDefault : enabled === "true"
}

function getDatabase() {
  if (database) return database

  const path = process.env.HID_DEMO_SQLITE_PATH
  if (!path || !isAbsolute(path)) {
    throw new Error("HID_DEMO_SQLITE_PATH must be an absolute file path")
  }

  const connection = new DatabaseSync(path)
  try {
    connection.exec(`
      PRAGMA busy_timeout = 1000;

      CREATE TABLE IF NOT EXISTS hid_demo_rate_limit (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        window_ends_at INTEGER NOT NULL,
        attempts INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS hid_demo_receipt (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        received_at TEXT NOT NULL,
        expires_at INTEGER NOT NULL
      );
    `)
  } catch (error) {
    connection.close()
    throw error
  }

  database = connection
  return connection
}

export function checkDemoRateLimit() {
  const now = Date.now()
  // A single write serializes competing requests across connections.
  const row = getDatabase().prepare(`
    INSERT INTO hid_demo_rate_limit (id, window_ends_at, attempts)
    VALUES (1, ?, 1)
    ON CONFLICT (id) DO UPDATE SET
      attempts = CASE WHEN window_ends_at <= ? THEN 1 ELSE MIN(attempts + 1, ?) END,
      window_ends_at = CASE WHEN window_ends_at <= ? THEN excluded.window_ends_at ELSE window_ends_at END
    RETURNING attempts, window_ends_at
  `).get(now + windowMs, now, maxAttempts + 1, now) as { attempts: number; window_ends_at: number }

  return row.attempts > maxAttempts ? Math.max(1, Math.ceil((row.window_ends_at - now) / 1000)) : 0
}

export function recordDemoReceipt(receivedAt: string) {
  getDatabase().prepare(`
    INSERT INTO hid_demo_receipt (id, received_at, expires_at)
    VALUES (1, ?, ?)
    ON CONFLICT (id) DO UPDATE SET
      received_at = excluded.received_at, expires_at = excluded.expires_at
    WHERE excluded.received_at > hid_demo_receipt.received_at
  `).run(receivedAt, Date.parse(receivedAt) + receiptTtlMs)
}

export function getLatestDemoReceipt() {
  const connection = getDatabase()
  const now = Date.now()
  const row = connection.prepare(`
    SELECT received_at FROM hid_demo_receipt WHERE id = 1 AND expires_at > ?
  `).get(now)

  if (!row) {
    connection.prepare("DELETE FROM hid_demo_receipt WHERE id = 1 AND expires_at <= ?").run(now)
    return null
  }

  return z.string().datetime().parse(row.received_at)
}
