import { NextResponse } from "next/server"
import { checkDemoRateLimit, demoSchema, hidDemoEnabled, recordDemoReceipt } from "@/lib/hid-demo"

const maxBodyBytes = 2048
export const runtime = "nodejs"

function failure(status: number, error: string, headers?: Record<string, string>) {
  return NextResponse.json({ success: false, error }, {
    status,
    headers: { "Cache-Control": "no-store", ...headers },
  })
}

export async function POST(request: Request) {
  if (!hidDemoEnabled()) return failure(404, "The HID demo is disabled.")
  const receivedAt = new Date().toISOString()

  try {
    const retryAfter = checkDemoRateLimit()
    if (retryAfter > 0) {
      return failure(429, "Demo submission limit reached. Try again shortly.", {
        "Retry-After": String(retryAfter),
      })
    }
  } catch {
    return failure(503, "The demo is temporarily unavailable.")
  }

  if (Number(request.headers.get("content-length")) > maxBodyBytes) {
    return failure(413, "Request body must be at most 2 KB.")
  }
  const mediaType = request.headers.get("content-type")?.split(";")[0].trim().toLowerCase()
  if (mediaType !== "application/json" || !request.body) {
    return failure(415, "Send an application/json request body.")
  }

  const reader = request.body.getReader()
  const decoder = new TextDecoder("utf-8", { fatal: true })
  let size = 0
  let body = ""
  let payload: unknown
  try {
    while (true) {
      const { value, done } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > maxBodyBytes) {
        void reader.cancel().catch(() => {})
        return failure(413, "Request body must be at most 2 KB.")
      }
      body += decoder.decode(value, { stream: true })
    }
    payload = JSON.parse(body + decoder.decode())
  } catch {
    void reader.cancel().catch(() => {})
    return failure(400, "Request body must be valid UTF-8 JSON.")
  } finally {
    reader.releaseLock()
  }

  if (!demoSchema.safeParse(payload).success) {
    return failure(400, "Use the five exact HackRedCon fixture fields and values, with no additional fields.")
  }

  try {
    recordDemoReceipt(receivedAt)
  } catch {
    return failure(503, "The demo receipt could not be saved. Try again shortly.")
  }
  return NextResponse.json({ success: true, receivedAt }, {
    headers: { "Cache-Control": "no-store" },
  })
}
