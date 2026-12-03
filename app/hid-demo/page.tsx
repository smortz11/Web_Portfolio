import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { GeometricBackground } from "@/components/geometric-bg"
import { Nav } from "@/components/nav"
import { demoPayload, getLatestDemoReceipt, hidDemoEnabled } from "@/lib/hid-demo"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"
export const metadata: Metadata = {
  title: "HackRedCon HID Demo | Andrew Swartz",
  robots: { index: false, follow: false },
}

const fields = {
  demo_id: "Demo ID",
  computer_name: "Computer name",
  username: "Username",
  environment: "Environment",
  demo_api_key: "Fabricated API key",
} satisfies Record<keyof typeof demoPayload, string>

export default function HidDemoPage() {
  if (!hidDemoEnabled()) notFound()

  let receivedAt: string | null = null
  let status = "Waiting for a demonstration submission."
  try {
    receivedAt = getLatestDemoReceipt()
  } catch {
    status = "Demo receipts are temporarily unavailable."
  }

  return (
    <>
      <GeometricBackground />
      <Nav />
      <main className="relative z-10 mx-auto max-w-4xl px-6 pb-16 pt-24">
        <header className="mb-8 border-b border-border pb-8">
          <h1 className="text-3xl font-medium tracking-tight sm:text-4xl">HackRedCon HID Demo</h1>
          <p className="mt-3 text-muted-foreground">Controlled simulation using a fixed, fabricated payload.</p>
        </header>
        <section className="rounded-lg border border-border bg-card p-6 text-card-foreground sm:p-8">
          <h2 className="mb-4 text-xl font-medium">Latest demonstration receipt</h2>
          {receivedAt ? (
            <dl className="divide-y divide-border">
              <div className="grid gap-1 py-3 sm:grid-cols-2">
                <dt className="text-muted-foreground">Received (UTC)</dt>
                <dd><time className="font-mono" dateTime={receivedAt}>{receivedAt}</time></dd>
              </div>
              {Object.entries(demoPayload).map(([key, value]) => (
                <div className="grid gap-1 py-3 sm:grid-cols-2" key={key}>
                  <dt className="text-muted-foreground">{fields[key as keyof typeof fields]}</dt>
                  <dd className="font-mono">{value}</dd>
                </div>
              ))}
            </dl>
          ) : <p className="text-muted-foreground">{status}</p>}
          <a href="/hid-demo" className="mt-5 inline-block font-medium text-primary underline underline-offset-4">
            Refresh receipt
          </a>
        </section>
      </main>
    </>
  )
}
