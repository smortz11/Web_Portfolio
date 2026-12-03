deployment testing
deployment testing 2
deployment testing 3

## HackRedCon HID demo

The demo uses the portfolio's Next.js App Router. Deploy it through the existing
Next.js host with HTTPS termination. The public routes are
`POST https://<portfolio-domain>/api/hid-demo` and
`https://<portfolio-domain>/hid-demo`. The checkout does not identify the public
domain or hosting provider. A static export cannot run these routes.

The app has no shared datastore in its tracked configuration. Configure a shared
[Upstash Redis REST database](https://upstash.com/docs/redis/features/restapi)
for all instances of the deployment. Use a separate database for previews if
you enable the demo there. Set these server-side runtime environment variables
in the host, or in an ignored `.env.local` for local development.

| Variable | Value |
| --- | --- |
| `HID_DEMO_ENABLED` | Optional override. Defaults to the `hidDemoEnabledByDefault` setting in `lib/hid-demo.ts`. Set to `false` to disable or `true` to enable. |
| `HID_DEMO_REDIS_REST_URL` | The Redis database's HTTPS REST endpoint. |
| `HID_DEMO_REDIS_REST_TOKEN` | The database's write-capable REST token. Keep it in the host's secret settings. |

The endpoint accepts only the literal fixture below. The database stores the
latest reception timestamp for 24 hours and an expiring counter shared across
all instances. The first 10 POST attempts in each 10-second window are
processed, including invalid attempts. Further attempts return `429` with
`Retry-After`. The display reconstructs the fixture from application constants.

The code defaults to enabled for HackRedCon. To disable the demo in code,
set `hidDemoEnabledByDefault` to `false` and redeploy. If the host has an
explicit `HID_DEMO_ENABLED` override, set it to `false` and apply the host's
configuration update. Both routes return `404` when disabled. The latest
receipt expires automatically.

### PowerShell smoke test

After enabling the demo, replace the placeholder URL with the portfolio's HTTPS
origin. The test posts only literal fabricated values.

```powershell
$portfolioOrigin = 'https://<portfolio-domain>'
$fixture = @{
    demo_id = 'hackredcon-2026'
    computer_name = 'DEMO-LAPTOP'
    username = 'DemoUser'
    environment = 'Conference-Lab'
    demo_api_key = 'FAKE-KEY-12345'
} | ConvertTo-Json -Compress

$receipt = Invoke-RestMethod -Method Post -Uri "$portfolioOrigin/api/hid-demo" `
    -ContentType 'application/json' -Body $fixture
if ($receipt.success -ne $true -or -not [datetimeoffset]::Parse($receipt.receivedAt)) {
    throw 'Expected a successful demo receipt with a timestamp.'
}
$receipt
```

Open or refresh `/hid-demo` and check that the five fixture values and UTC
timestamp match the receipt. After disabling the demo, repeat the POST and
visit the display URL to confirm both return `404`.
