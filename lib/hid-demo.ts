import "server-only"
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

const latestKey = "hid-demo:hackredcon-2026:latest"
const limitKey = "hid-demo:hackredcon-2026:rate"
const windowSeconds = 10
const hidDemoEnabledByDefault = true

export function hidDemoEnabled() {
  const enabled = process.env.HID_DEMO_ENABLED
  return enabled === undefined ? hidDemoEnabledByDefault : enabled === "true"
}

async function redis(command: (string | number)[]): Promise<unknown> {
  const endpoint = process.env.HID_DEMO_REDIS_REST_URL
  const token = process.env.HID_DEMO_REDIS_REST_TOKEN
  if (!endpoint || !token || new URL(endpoint).protocol !== "https:") {
    throw new Error("Demo storage is unavailable")
  }

  const response = await fetch(endpoint, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(command),
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(3000),
  })
  const data = response.ok ? await response.json() : null
  if (!data || data.error || !Object.hasOwn(data, "result")) {
    throw new Error("Demo storage is unavailable")
  }
  return data.result
}

export async function checkDemoRateLimit() {
  const retryAfter = await redis([
    "EVAL",
    `local count = redis.call("INCR", KEYS[1])
     if count == 1 then redis.call("EXPIRE", KEYS[1], ARGV[1]) end
     if count <= 10 then return 0 end
     return math.max(1, redis.call("TTL", KEYS[1]))`,
    1, limitKey, windowSeconds,
  ])
  if (typeof retryAfter !== "number") throw new Error("Invalid rate limit result")
  return retryAfter
}

export async function recordDemoReceipt(receivedAt: string) {
  const result = await redis([
    "EVAL",
    `local latest = redis.call("GET", KEYS[1])
     if not latest or latest < ARGV[1] then
       redis.call("SET", KEYS[1], ARGV[1], "EX", 86400)
     end
     return 1`,
    1, latestKey, receivedAt,
  ])
  if (result !== 1) throw new Error("Could not record demo receipt")
}

export async function getLatestDemoReceipt() {
  const result = await redis(["GET", latestKey])
  return z.string().datetime().nullable().parse(result)
}
