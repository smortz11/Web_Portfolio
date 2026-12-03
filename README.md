deployment testing
deployment testing 2
deployment testing 3

## HackRedCon HID demo

The single Next.js instance in the Proxmox LXC uses Node's built-in SQLite.
Node 24 is the verified runtime. The demo requires no new npm dependency or
database service. Its only persisted payload data is the timestamp of the
latest successful submission.

### Identify the production service

In the Proxmox host shell, identify the container ID, then enter it.

```sh
pct list
pct enter <CTID>
```

Inside the LXC, inspect the active service and release directory. The repository
does not contain the systemd unit or the production deployment script.

```sh
unit=aswartz-landing.service
systemctl show "$unit" -p FragmentPath -p DropInPaths -p WorkingDirectory -p MainPID -p User -p Group -p DynamicUser -p ExecStart -p StateDirectory
pid=$(systemctl show "$unit" --property=MainPID --value)
ps -p "$pid" -o pid,euser,egroup,comm
readlink -f "/proc/$pid/cwd"
readlink -f "/proc/$pid/exe"
systemctl cat "$unit"
```

Keep the unit output local if it contains credentials. Identify the Node binary
used by the service, including its launcher if ExecStart starts a wrapper.
Check that binary with `/absolute/path/to/node --version`. Use Node 24 to build
and run the release. If an upgrade is needed, install Node 24 using the LXC's
existing Node installation method and ensure the unit launches it. The Node
version in an interactive shell can differ from the systemd runtime.

### Deploy and configure SQLite

Deploy the four changed files via the existing release process. If the release
directory is a Git checkout and there is no deploy script, you can transfer a
patch instead. From the development checkout, create it with
`git diff --binary --output=hid-demo-sqlite.patch HEAD -- README.md lib/hid-demo.ts app/api/hid-demo/route.ts app/hid-demo/page.tsx`.
Copy the patch to the Proxmox host, then run
`pct push <CTID> /path/on/host/hid-demo-sqlite.patch /tmp/hid-demo-sqlite.patch`.
In the LXC release checkout, run `git status --short`, verify the expected
baseline, and run `git apply --check /tmp/hid-demo-sqlite.patch` followed by
`git apply /tmp/hid-demo-sqlite.patch` as the deploy user.

As root inside the LXC, create a service drop-in. systemd creates
`/var/lib/aswartz` on start with the service's configured ownership and mode
`0750`. If that directory already exists, check its ownership and contents
first. systemd can change ownership beneath an existing state directory if its
owner differs from the unit's configured user and group.

```sh
install -d -m 0755 /etc/systemd/system/aswartz-landing.service.d
cat > /etc/systemd/system/aswartz-landing.service.d/50-hid-demo-sqlite.conf <<'EOF'
[Service]
StateDirectory=aswartz
StateDirectoryMode=0750
Environment="HID_DEMO_ENABLED=true"
Environment="HID_DEMO_SQLITE_PATH=/var/lib/aswartz/hid-demo.sqlite"
UnsetEnvironment=HID_DEMO_REDIS_REST_URL HID_DEMO_REDIS_REST_TOKEN
EOF
systemctl daemon-reload
```

If the unit uses `EnvironmentFile=`, check the files identified by
`systemctl cat` for stale values of `HID_DEMO_ENABLED` and
`HID_DEMO_SQLITE_PATH`. Remove or align those values because an environment
file takes precedence over `Environment=`.

Run the build as the existing deploy user in the identified release directory,
with the same Node 24 installation that the service uses. If dependencies need
restoring and the checkout uses npm, run
`npm ci --legacy-peer-deps --no-audit --no-fund`. For an in-place build, stop
the service first so it does not read a partially rebuilt `.next` directory.

```sh
# As root
systemctl stop aswartz-landing.service

# In the release directory, as the existing deploy user
npm run build

# As root, after a successful build
systemctl restart aswartz-landing.service
systemctl is-active aswartz-landing.service
journalctl -u aswartz-landing.service -n 40 --no-pager
```

SQLite needs no network port. The first 10 POST attempts in each 10-second
window are processed, including invalid attempts. A single atomic SQLite
statement updates the counter. Further attempts return `429` with
`Retry-After`. The dashboard reads the latest timestamp from the same file and
stops displaying it after 24 hours.

After HackRedCon, set `HID_DEMO_ENABLED=false` in the effective service
environment, run `systemctl daemon-reload`, and restart
`aswartz-landing.service`. Both routes return `404`.

### PowerShell smoke test

After enabling the demo, post the fabricated fixture to the production origin.

```powershell
$portfolioOrigin = 'https://aswartz.org'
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
