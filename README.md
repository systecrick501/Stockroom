# Stockroom – inventory & customer asset tracking

The display name and Systec colors live in `src/lib/theme.ts` and `src/app/globals.css`. Keep the
name Stockroom until a new one is chosen; change `APP_NAME` there when it is.

Inventory system for an IT / MSP shop: stock items, low-stock alerts, a full stock movement log, barcode/QR
scanning and labels, customer device asset tags, reports with CSV export, and HaloPSA + NinjaOne integrations.

Stack: Next.js 15 (App Router, TypeScript), Tailwind CSS 4, Postgres (PGlite locally), `bwip-js` for labels,
`@zxing/browser` for camera scanning. Sign-in is Grok Build's app sign-in; roles are managed in the app.

## Run locally

```bash
npm install
npm run dev        # http://localhost:3000, uses an embedded PGlite database in .pglite/
npm test           # offline barcode, label and provider contract tests
```

Migrations in `migrations/` run automatically (locally on first query, in production during `npm run build`).
`002_seed_demo.sql` loads demo data. Delete `.pglite/` to reset local data.

Locally the viewer is simulated from `cursor/identity.dev.ts` (an invented admin). Never edit `cursor/identity.ts`.

When `DATABASE_URL` is set, Stockroom talks to standard Postgres through `pg` and does not use PGlite.
Grok Build publish sets `DATABASE_URL` for the app database. Docker Compose does the same with `postgres:16-alpine`.

## Run with Docker

```bash
cp .env.example .env    # optional; Compose has the same defaults
docker compose up --build
```

The app listens on http://localhost:3000 and stores data in the `stockroom-pg` volume. The container runs
`scripts/migrate.mjs` on start, then the Next.js standalone server. Change `POSTGRES_PASSWORD` before any
shared deploy. Halo and NinjaOne stay optional: put their env vars in `.env` if you want those lookups.

**Sign-in:** Grok Build hosting injects a verified identity header; Stockroom never sees a password there.
Local `npm run dev` simulates Dev Viewer. Self-hosted Docker has no Grok Build gate, so Compose sets
`STOCKROOM_SELF_HOSTED=1`, which enables built-in email/password sign-in with database-backed `HttpOnly`
sessions. On a fresh Docker deploy with no active admin yet, opening the app shows a one-time **Create
first admin account** form. Once signed in, admins can create accounts with passwords, assign roles, reset
passwords, and deactivate accounts from **Accounts** (`/accounts`), and any user can sign out from the
sidebar footer. Do not unset `STOCKROOM_SELF_HOSTED=1` on a reachable host: without it, every visitor
would be treated as the local dev admin.

Grok Build publish still uses `npm run build` and `next start`. `output: "standalone"` only adds the
smaller server bundle the Dockerfile copies.

## Features

- **Items**: SKU, barcode, category, location, quantity, reorder threshold/quantity, cost, supplier, archive.
- **Low stock**: per-item thresholds, dashboard alerts, suggested order quantities, reorder CSV.
- **Stock movements**: every stock in / out / count adjustment records who, why, ticket/PO reference, and optionally the customer
  and customer device the stock went to. Quantities change only through movements.
- **Scan**: camera scanning of barcodes and QR codes (needs HTTPS, e.g. the published app), plus manual / USB scanner entry.
  Matches item barcode or SKU, device asset tag or serial; record movements right from the result.
- **Technician checkout**: Staff and admins start an onsite job or other checkout, then scan a barcode or SKU or type an item name (re-scan adds quantity),
  then process the batch. Stock-out movements stay linked to the open session. On return, unused items are scanned or
  quantities adjusted; check-in writes stock-in movements for returns, records the remainder as used, and closes the
  session. Read-only users can view sessions. Checkout stays in Stockroom and never writes to HaloPSA or NinjaOne.
- **Labels**: QR + Code 128 labels for items and asset tags; Avery 5160 letter sheets or 2.25″×1.25″ label printers.
  Devices assigned to a customer print the **SysTec, LLC logo**, the computer name and the existing asset ID,
  not the customer's name or contact details. The computer name comes from **Computer name (hostname)**,
  omitting the DNS suffix and shortening names over 23 characters in the middle. If missing, staff can
  use **Add computer name** in the preview. An admin can set a phone and/or support email or website under **Settings → Systec
  support contact**. Blank fields are omitted. Both codes still encode only the asset ID; stock items and
  unassigned devices retain their inventory labels.
- **Customer devices**: asset tags (auto-numbered, configurable prefix), customer, status (active, in repair, in stock,
  loaned, retired), warranty, full history timeline including parts used. When a device is retired, staff can
  optionally record **Replaced by** (an existing device for the same customer, or a newly created one). The
  successor shows **Replaces**, both histories log the link, and the devices list and CSV include those asset
  tags. Replacement links stay in Stockroom and are never written to HaloPSA or NinjaOne.
- **Accounts & roles**: Admin, Inventory Manager, Technician, and Read-only. Technicians can run checkout/check-in
  and create/manage customer assets, but cannot create or edit stock items. Admins manage roles, passwords
  (in self-hosted Docker mode), and account deactivation on `/accounts`. The preview build is always read-only.
- **Reports**: stock value by category/location, most used items, stock issued by customer; CSV exports.

## Scanner API lookups

Camera, USB and typed scans first use `GET /api/lookup?code=…` for local matches only. UPC-A and its
zero-prefixed EAN-13 are equivalent for barcode matching. The camera stops on a successful decode to let
the operator review the result. A lookup never saves a record or starts a sync.

Staff and admins can explicitly request a second lookup from Scan. `POST /api/lookup` takes JSON
`{ "source": "product" | "halo" | "ninja", "code": "…" }` from the signed-in app:

- **Look up product** appears for unknown, check-digit-valid GTIN-8, UPC-A, EAN-13 or GTIN-14 codes.
  Only that number goes to [UPCitemdb's free endpoint](https://www.upcitemdb.com/wp/docs/main/development/plan/).
  No key needed; its IP-based limits are 100 requests/day and 6 lookups/minute. Exact matches prefill
  name, description, barcode and an editable suggested SKU. Check the details and choose **Create item**
  to save. No prices are imported. Manual entry stays available on a miss, quota limit or outage.
- **Search HaloPSA** checks the first 100 asset search results for an exact inventory number, serial
  or key-field match. Which serial fields Halo returns depends on the asset type and application access.
- **Search NinjaOne** checks hardware serial numbers and the configured tag field using the computer-systems
  and custom-fields reports, requesting at most 5,000 rows per report and excluding secure values.
  Incomplete results show a warning. Each device lookup shows up to ten exact matches and links back
  to local devices by provider ID. These searches never write to either service.

## Device integrations

Both are optional and start **disabled**. An admin switches each one to **read-only** under Settings
before test, sync or scan lookup can run. NinjaOne asset-tag writes need a separate opt-in after
read-only is on. Without credentials the app still works; Settings shows whether each secret name is set.

Jake enters Halo and NinjaOne credentials himself in the secure App Secrets form
([Apps → App Secrets](https://cursor.com/t/29959337/dashboard/apps/security/secrets)). Stockroom never
stores those values in the database, never logs them, and never reads them back into Settings. This
agent never receives the values. Local preview cannot see published app secrets, so local stays
unconfigured unless the same names exist in the local environment outside the app.

### HaloPSA (`src/lib/halo.ts`)

| Variable | Value |
| --- | --- |
| `HALO_BASE_URL` | Your Halo URL, e.g. `https://yourco.halopsa.com` |
| `HALO_CLIENT_ID` / `HALO_CLIENT_SECRET` | From an API application using "Client ID and Secret (Services)" |
| `HALO_TENANT` | Tenant name (Halo-hosted instances) |

OAuth client credentials against `{HALO_BASE_URL}/auth/token?tenant=…` (scope `all`). Admins map Stockroom
customers to Halo clients under **Settings → Company mappings** by name and ID. Halo is opted in per customer
and starts unmapped. When Halo is read-only, sync, scan lookup and updates run only for enabled mappings
with a unique ID; missing or ambiguous IDs fail closed. Unmapped Halo clients and assets are not imported.
Halo's `key_field` is stored as the device hostname. Halo has no write path in Stockroom.

### NinjaOne (`src/lib/ninja.ts`)

| Variable | Value |
| --- | --- |
| `NINJA_BASE_URL` | Instance URL or region: `app.ninjarmm.com` (US), `us2`, `eu`, `ca`, `oc` |
| `NINJA_CLIENT_ID` / `NINJA_CLIENT_SECRET` | From an "API Services (machine-to-machine)" client app |

OAuth client credentials against `{base}/ws/oauth/token` with scopes `monitoring management`. NinjaOne mappings
are independent of Halo and also start unmapped. When NinjaOne is read-only, sync and lookup run only for
enabled mappings with a unique organization ID. Unmapped organizations and devices are not imported. Devices
still match by NinjaOne ID, then serial number, then hostname. New in-scope devices get the next asset tag.
Write-back uses `PATCH /v2/device/{id}/custom-fields` and the custom field named in Settings (default `assetTag`),
and only after an admin opts in to NinjaOne writes.

NinjaOne setup: Administration → Apps → API → Client App IDs → Add (platform *API Services*, scopes *Monitoring* and
*Management*, grant type *Client Credentials*). Then Administration → Devices → Global Custom Fields → add a **Text**
field whose API name matches the Settings value, with API permission **Read/Write**.
