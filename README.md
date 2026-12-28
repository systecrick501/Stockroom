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

The app listens on http://localhost:3000 and stores data in the `stockroom-pg` volume. Device photos are files in the `stockroom-photos` volume. The container runs
`scripts/migrate.mjs` on start, then the Next.js standalone server. Change `POSTGRES_PASSWORD` before any
shared deploy. Set `STOCKROOM_ENCRYPTION_KEY` in `.env` to connect Halo or NinjaOne from Settings.
Label QR codes link to the address you print from; set `STOCKROOM_PUBLIC_URL` to fix it.

**Sign-in:** Grok Build hosting injects a verified identity header; Stockroom never sees a password there.
Local `npm run dev` simulates Dev Viewer. Self-hosted Docker has no Grok Build gate, so Compose sets
`STOCKROOM_SELF_HOSTED=1`, which enables built-in email/password sign-in with database-backed `HttpOnly`
sessions. On a fresh Docker deploy with no active admin yet, opening the app shows a one-time **Create
first admin account** form. Once signed in, admins can create accounts with passwords, assign roles, reset
passwords, and deactivate accounts from **Accounts** (`/accounts`), and any user can sign out from the
sidebar footer. A newly created account, or an account whose password an admin reset, must set a new
password on the next sign-in before the rest of Stockroom is available. The first admin chooses their
own password during setup and is not asked to change it. Do not unset `STOCKROOM_SELF_HOSTED=1` on a reachable host: without it, every visitor
would be treated as the local dev admin.

Grok Build publish still uses `npm run build` and `next start`. `output: "standalone"` only adds the
smaller server bundle the Dockerfile copies.

## Features

- **Items**: SKU, barcode, category, location, quantity, reorder threshold/quantity, cost, supplier, archive.
  Each SKU stays one catalog item. Quantity is split between the warehouse and each car. Existing quantities stay in the warehouse until someone transfers them.
- **Low stock**: per-item thresholds use total on-hand (warehouse plus cars). Each car also has its own low-stock threshold, default 2. A car is flagged when an item on that car is at or below the car threshold, even if the item still looks fine overall. Inventory managers and admins set the car threshold on the car page.
- **Cars**: one stock location per car. Technicians can transfer units from the warehouse onto a car, or back. A transfer changes the warehouse and car counts and leaves total on-hand unchanged. It is not a checkout or a stock-out. **Restock car** moves several warehouse items onto one car in a single save. Print the restock list, then scan each item barcode before the transfer is saved. After check-in, if the job used car stock and that car is short, Stockroom suggests a restock for the car. **Consolidate stock** moves several items from one car back to the warehouse. Each line is recorded as a transfer. If any line asks for more than that place has, the whole save is refused and nothing moves.
- **Stock movements**: every stock in / out / transfer / count adjustment records who, why, ticket/PO reference, and optionally the customer
  and customer device the stock went to. Quantities change only through movements. Warehouse adjustments stay with Inventory Managers and Admins. A manager car count can set the counted car quantity and records missing units as used.
- **Scan**: camera scanning of barcodes and QR codes (needs HTTPS, e.g. the published app), plus manual / USB scanner entry.
  Matches item barcode or SKU, device asset tag or serial; record movements right from the result.
- **Technician checkout**: Staff and admins start an onsite job or other checkout, then scan a barcode or SKU or type an item name (re-scan adds quantity),
  then process the batch. Stock can come from the warehouse or a car. Stock-out movements stay linked to the open session. On return, unused items are scanned or
  quantities adjusted; check-in writes stock-in movements for returns to the place they came from, records the remainder as used, and closes the
  session. If a technician used car stock without a checkout, check-in lists the remaining items on that car so they can be added. Used units come off the car, and any shortfall is taken from the warehouse at that moment. After check-in, if car stock was used and the car is at or below its threshold, a printable restock list is suggested. Read-only users can view sessions. Checkout stays in Stockroom and never writes to HaloPSA or NinjaOne.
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
- **Accounts & roles**: Admin, Inventory Manager, Technician, and Read-only. Technicians can run checkout/check-in, transfer stock to a car, restock a car, consolidate car stock,
  and create/manage customer assets, but cannot create or edit stock items. Admins manage roles, passwords
  (in self-hosted Docker mode), and account deactivation on `/accounts`. The preview build is always read-only.
- **Reports**: stock value by category/location, most used items, stock issued by customer; CSV exports.
- **Read API**: Admins create per-user API keys in Settings. A Grok bot sends `Authorization: Bearer <key>`.
  The key uses that account's role. Read-only keys can read inventory and cannot change data. Writes are not
  part of this API. See **Read API** below.

## Read API

Grok bots and other callers authenticate with a Stockroom API key:

```bash
curl -H "Authorization: Bearer $STOCKROOM_API_KEY" http://localhost:3000/api/items
```

Admins create and revoke keys under **Settings → API keys**. Each key belongs to one Stockroom account and
uses that account's current role. The full key is shown once; Stockroom stores only a SHA-256 hash. A revoked
key is rejected immediately. Inventory Managers, Technicians, and Read-only users cannot create, list, or
revoke keys.

The key can call the same read routes a signed-in user can:

| Path | What it returns |
| --- | --- |
| `GET /api/me` | The key's account id, name, email, and role |
| `GET /api/items` | Items, including warehouse quantity. `?low=1`, `?margin=1`, `?q=`, `?category=`, `?location=` |
| `GET /api/items/:id` | One item plus warehouse and car quantities |
| `GET /api/low-stock` | Items at or below reorder threshold |
| `GET /api/cars` and `GET /api/cars/:id` | Cars and stock on a car |
| `GET /api/locations` and `GET /api/categories` | Stock locations and categories |
| `GET /api/devices` and `GET /api/devices/:id` | Customer devices, including asset tag and hostname |
| `GET /api/customers` and `GET /api/customers/:id` | Customers and their devices |
| `GET /api/checkout` and `GET /api/checkout/:id` | Checkout sessions and lines |
| `GET /api/movements` and `GET /api/items/:id/movements` | Stock movement history |
| `GET /api/lookup?code=` | Local barcode, SKU, or asset-tag match |
| `GET /api/export/:report` | CSV reports the signed-in role can already export |

Each item includes `customer_price` and a yes/no `below_margin` flag. The flag is true when customer price is
under the margin alert (default 20% above unit cost). `GET /api/items?margin=1` lists those items. Low-stock
alerts stay available with `GET /api/low-stock` and `GET /api/items?low=1`.

Unit cost is included only when the key's role can manage items, matching the signed-in UI. Read-only and
Technician keys never receive unit cost or the margin percent. Responses never include password hashes,
integration secrets, or API key hashes. Existing write routes stay permission-checked: a Read-only key is
refused. This change does not add write endpoints for bots.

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
- **Search NinjaOne** checks hardware serial numbers using the computer-systems report, requesting at most
  5,000 rows.
  Incomplete results show a warning. Each device lookup shows up to ten exact matches and links back
  to local devices by provider ID. These searches never write to either service.

## Device integrations

Both are optional, read-only, and connected by an admin under **Settings**:

1. Enter the instance URL, client ID and client secret, then **Connect**. Stockroom checks them with the
   provider before saving and turns on read-only access.
2. **Choose organizations / clients** and pick a Stockroom customer for each one you want, or create one.
   Everything else stays *Not connected* and is never saved or shown in scan lookups.
3. **Sync** when ready. **Pause** stops all calls; **Disconnect** deletes the saved credentials.

The client secret is stored as AES-256-GCM ciphertext and is never sent back to the browser. The key comes from
`STOCKROOM_ENCRYPTION_KEY` (32+ characters, `openssl rand -hex 32`), which production needs before it will save a
connection. Local `npm run dev` generates one in the git-ignored `.stockroom-key`. Losing or changing the key means
reconnecting. Pointing a connection at a different instance clears its company and device links.

The environment variables below still work and take precedence over a connection saved in Settings.

### HaloPSA (`src/lib/halo.ts`)

| Variable | Value |
| --- | --- |
| `HALO_BASE_URL` | Your Halo URL, e.g. `https://yourco.halopsa.com` |
| `HALO_CLIENT_ID` / `HALO_CLIENT_SECRET` | From an API application using "Client ID and Secret (Services)" |
| `HALO_TENANT` | Tenant name (Halo-hosted instances) |

OAuth client credentials against `{HALO_BASE_URL}/auth/token?tenant=…` (scope `all`; grant the application
only `read:customers` and `read:assets`). When Halo is read-only, sync, scan lookup and updates run only for enabled mappings
with a unique ID; missing or ambiguous IDs fail closed. Unmapped Halo clients and assets are not imported.
Halo's `key_field` is stored as the device hostname. Halo has no write path in Stockroom.

### NinjaOne (`src/lib/ninja.ts`)

| Variable | Value |
| --- | --- |
| `NINJA_BASE_URL` | Instance URL or region: `app.ninjarmm.com` (US), `us2`, `eu`, `ca`, `oc` |
| `NINJA_CLIENT_ID` / `NINJA_CLIENT_SECRET` | From an "API Services (machine-to-machine)" client app |

OAuth client credentials against `{base}/ws/oauth/token` with the `monitoring` scope only. Sync and lookup cover
connected organizations; other organizations and devices are not imported. Devices match by NinjaOne ID, then serial
number, then hostname. New devices get the next asset tag. A linked device keeps its Stockroom customer while on loan.

NinjaOne setup: Administration → Apps → API → Client App IDs → Add (platform *API Services*, scope *Monitoring*,
grant type *Client Credentials*).

Asset tag write-back to a NinjaOne custom field is on hold: `NINJA_WRITES_AVAILABLE` in `src/lib/integration-mode.ts`
is `false`, which blocks the opt-in, the write calls and the management scope. Turning it on also needs the
*Management* scope and a **Text** device custom field with API permission **Read/Write**.
