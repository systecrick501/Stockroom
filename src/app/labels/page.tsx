import Image from "next/image";
import Link from "next/link";
import { PrintButton } from "@/components/print-button";
import { QrCode } from "@/components/qr-code";
import { Card, PageHeader } from "@/components/ui";
import { assetTagOrderSql } from "@/lib/asset-tag-order";
import { can, pageViewer } from "@/lib/auth";
import { sql } from "@/lib/db";
import { barcodeSvg, configuredOrigin, getSupportContact, printedHostname, type SupportContact } from "@/lib/labels";
import systecLogo from "./systec-logo.png";

type CustomerAsset = { id: number; hostname: string };
type Label = { key: string; code: string; path: string; title: string; subtitle: string; caption: string; customerAsset?: CustomerAsset };

function ids(value: string | string[] | undefined): number[] {
  return [value ?? ""]
    .flat()
    .join(",")
    .split(",")
    .map(Number)
    .filter((n) => Number.isInteger(n) && n > 0)
    .slice(0, 500);
}

const PRINT_CSS = {
  sheet: `@page { size: letter; margin: 0.5in 0.1875in; } .label-grid { grid-template-columns: repeat(3, 2.625in); gap: 0 0.125in; } .label { height: 1in; }`,
  roll: `@page { size: 2.25in 1.25in; margin: 0; } .label-grid { display: block !important; } .label { width: 2.25in; height: 1.25in; } .label + .label { break-before: page; }`,
} as const;

export default async function LabelsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const viewer = await pageViewer();
  const sp = await searchParams;
  const itemIds = ids(sp.items);
  const deviceIds = ids(sp.devices);
  const format = sp.format === "qr" || sp.format === "barcode" ? sp.format : "both";
  const layout = sp.layout === "roll" ? "roll" : "sheet";
  const copies = Math.min(Math.max(Number(sp.copies) || 1, 1), 20);

  const [items, devices] = await Promise.all([
    itemIds.length
      ? sql<{ id: number; sku: string; name: string; barcode: string | null; location: string | null }>(
          `select i.id, i.sku, i.name, i.barcode, l.name as location from items i
           left join locations l on l.id = i.location_id where i.id = any($1::int[]) order by i.name`,
          [itemIds],
        )
      : [],
    deviceIds.length
      ? sql<{ id: number; asset_tag: string; make: string; model: string; hostname: string; customer_asset: boolean }>(
          `select id, asset_tag, make, model, hostname, customer_id is not null as customer_asset
           from devices where id = any($1::int[]) order by ${assetTagOrderSql("asset_tag")}`,
          [deviceIds],
        )
      : [],
  ]);

  const origin = configuredOrigin();
  const labels: Label[] = [
    ...items.map((i) => ({
      key: `i${i.id}`,
      code: i.barcode || i.sku,
      path: `/items/${i.id}`,
      title: i.name,
      subtitle: i.sku,
      caption: i.location ?? "",
    })),
    ...devices.map((d) => ({
      key: `d${d.id}`,
      code: d.asset_tag,
      path: `/devices/${d.id}`,
      title: d.asset_tag,
      subtitle: [d.make, d.model].filter(Boolean).join(" "),
      customerAsset: d.customer_asset ? { id: d.id, hostname: d.hostname.trim() } : undefined,
      caption: "",
    })),
  ].flatMap((l) => Array.from({ length: copies }, (_, n) => ({ ...l, key: `${l.key}-${n}` })));

  if (labels.length === 0) return <LabelPicker />;
  const contact = devices.some((device) => device.customer_asset) ? await getSupportContact() : null;

  const query = (patch: Record<string, string>) => {
    const p = new URLSearchParams();
    if (itemIds.length) p.set("items", itemIds.join(","));
    if (deviceIds.length) p.set("devices", deviceIds.join(","));
    p.set("format", format);
    p.set("layout", layout);
    p.set("copies", String(copies));
    for (const [k, v] of Object.entries(patch)) p.set(k, v);
    return `/labels?${p}`;
  };
  const pill = (active: boolean) =>
    `rounded-md px-2.5 py-1 text-sm ${active ? "bg-white shadow-sm text-slate-900" : "text-slate-500 hover:text-slate-800"}`;

  return (
    <>
      <style>{`@media print { ${PRINT_CSS[layout]} main { padding: 0 !important; max-width: none !important; } .lg\\:pl-60 { padding-left: 0 !important; } }`}</style>
      <div className="no-print">
        <PageHeader
          title="Print labels"
          description={`${labels.length} label${labels.length === 1 ? "" : "s"}. Scanning a QR code opens the item or device in Stockroom; barcodes also work on the Scan page.`}
          actions={<><Link href="/labels" className="btn-ghost">Choose others</Link><PrintButton /></>}
        />
        {contact && !contact.phone && !contact.address && (
          <p className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            Customer tags will print with the SysTec logo but no support contact details.{" "}
            {can(viewer, "admin")
              ? <Link href="/settings#support-contact" className="font-medium underline">Add Systec contact info</Link>
              : "Ask an admin to add Systec contact info in Settings."}
          </p>
        )}
        <div className="mb-6 flex flex-wrap items-center gap-4 text-sm">
          <div className="flex gap-1 rounded-lg bg-slate-100 p-1">
            <Link className={pill(format === "both")} href={query({ format: "both" })}>QR + barcode</Link>
            <Link className={pill(format === "qr")} href={query({ format: "qr" })}>QR only</Link>
            <Link className={pill(format === "barcode")} href={query({ format: "barcode" })}>Barcode only</Link>
          </div>
          <div className="flex gap-1 rounded-lg bg-slate-100 p-1">
            <Link className={pill(layout === "sheet")} href={query({ layout: "sheet" })}>Letter sheet (30-up, Avery 5160)</Link>
            <Link className={pill(layout === "roll")} href={query({ layout: "roll" })}>Label printer 2.25″ × 1.25″</Link>
          </div>
          <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
            <span className="px-2 text-slate-500">Copies</span>
            {[1, 2, 3, 5].map((n) => <Link key={n} className={pill(copies === n)} href={query({ copies: String(n) })}>{n}</Link>)}
          </div>
        </div>
      </div>

      <div className="label-grid grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {labels.map((l) => {
          const qr = format !== "barcode";
          const bar = format !== "qr" ? barcodeSvg(l.code) : null;
          if (l.customerAsset && contact) {
            return (
              <CustomerTag key={l.key} code={l.code} asset={l.customerAsset} canEdit={can(viewer, "manage_assets")}
                path={qr ? l.path : null} origin={origin} bar={bar} contact={contact} layout={layout} />
            );
          }
          return (
            <div key={l.key} className="label flex items-center gap-3 overflow-hidden rounded-lg border border-dashed border-slate-300 bg-white p-2.5 break-inside-avoid print:gap-2 print:border-transparent print:p-1.5">
              {qr && <QrCode path={l.path} origin={origin} className="size-[0.8in] shrink-0 print:size-[0.65in] [&>svg]:size-full" />}
              <div className="min-w-0 flex-1 print:leading-tight">
                <div className="line-clamp-2 text-[11px] leading-tight font-semibold text-slate-900 print:text-[10px]">{l.title}</div>
                <div className="line-clamp-2 font-mono text-[9px] text-slate-600">{l.subtitle}</div>
                {bar && <div className="mt-1 h-[0.32in] print:mt-0.5 print:h-[0.23in] [&>svg]:size-full" dangerouslySetInnerHTML={{ __html: bar }} />}
                <div className="truncate font-mono text-[9px] text-slate-800">{l.code}</div>
                {l.caption && <div className="truncate text-[8px] text-slate-500">{l.caption}</div>}
              </div>
            </div>
          );
        })}
      </div>
    </>
  );
}

function CustomerTag({ code, asset, canEdit, path, origin, bar, contact, layout }: {
  code: string;
  asset: CustomerAsset;
  canEdit: boolean;
  path: string | null;
  origin: string | null;
  bar: string | null;
  contact: SupportContact;
  layout: keyof typeof PRINT_CSS;
}) {
  const dimensions = layout === "roll" ? "h-[1.25in] w-[2.25in] gap-x-2" : "h-[1in] w-[2.625in] gap-x-4";
  const name = printedHostname(asset.hostname);
  return (
    <div className={`label ${dimensions} grid max-w-full grid-cols-[minmax(0,max-content)_minmax(0,max-content)] place-content-center break-inside-avoid items-center gap-y-1 rounded-md border border-dashed border-slate-300 bg-white px-1.5 py-[3px] text-center leading-none text-black print:border-transparent`}>
      <div className="flex min-w-0 max-w-[1.28in] flex-col items-center gap-0.5">
        {/* Keep the original resolution and load even offscreen copies before printing. */}
        <Image src={systecLogo} alt="SysTec, LLC — I.T. Business Solutions" unoptimized loading="eager"
          className="h-auto w-[1.16in]" />
        {contact.phone && <div className="text-[10px] font-semibold tabular-nums">{contact.phone}</div>}
        {contact.address && (
          <div className="max-w-full font-[Arial,sans-serif] text-[8.5px] [overflow-wrap:anywhere]">{contact.address}</div>
        )}
      </div>
      <div className={`flex min-w-0 max-w-[0.9in] flex-col items-center gap-0.5 ${path && bar ? "row-span-2" : ""}`}>
        <span className={`font-mono font-bold break-all ${code.length > 10 ? "text-[8px]" : "text-[12px]"}`}>{code}</span>
        {name ? (
          <div title={asset.hostname} className="max-w-full font-mono text-[9px] font-semibold break-all">
            {name}
          </div>
        ) : canEdit && (
          <Link href={`/devices/${asset.id}/edit#hostname`} className="no-print text-[9px] font-medium text-indigo-700 underline">
            Add computer name
          </Link>
        )}
        {path && <QrCode path={path} origin={origin} className="mt-0.5 size-[0.54in] [&>svg]:size-full" />}
      </div>
      {bar && (
        <div className={`h-[0.25in] [contain:inline-size] [&>svg]:size-full ${path ? "" : "col-span-2"}`} dangerouslySetInnerHTML={{ __html: bar }} />
      )}
    </div>
  );
}

async function LabelPicker() {
  const [items, devices] = await Promise.all([
    sql<{ id: number; sku: string; name: string }>("select id, sku, name from items where not archived order by name"),
    sql<{ id: number; asset_tag: string; hostname: string; customer_name: string | null }>(
      `select d.id, d.asset_tag, d.hostname, c.name as customer_name from devices d
       left join customers c on c.id = d.customer_id where d.status <> 'retired' order by ${assetTagOrderSql("d.asset_tag")}`,
    ),
  ]);
  return (
    <>
      <PageHeader title="Print labels" description="Pick items and customer devices to print QR / barcode labels for." />
      <form action="/labels" className="grid gap-6 lg:grid-cols-2">
        <LabelChoices name="items" title="Stock items" rows={items.map((i) => ({ id: i.id, label: i.name, sub: i.sku }))} />
        <LabelChoices name="devices" title="Customer asset tags" rows={devices.map((d) => ({ id: d.id, label: d.asset_tag, sub: `${d.hostname.trim() || "No hostname"} · ${d.customer_name ?? "Our stock"}` }))} />
        <div className="lg:col-span-2"><button className="btn-primary">Preview labels</button></div>
      </form>
    </>
  );
}

function LabelChoices({ name, title, rows }: { name: string; title: string; rows: { id: number; label: string; sub: string }[] }) {
  return (
    <Card title={title} padded={false}>
      <div className="max-h-[28rem] divide-y divide-slate-100 overflow-y-auto">
        {rows.map((r) => (
          <label key={r.id} className="flex cursor-pointer items-center gap-3 px-5 py-2.5 hover:bg-slate-50">
            <input type="checkbox" name={name} value={r.id} className="h-4 w-4 accent-indigo-600" />
            <span className="min-w-0">
              <span className="block truncate text-sm font-medium">{r.label}</span>
              <span className="block truncate text-xs text-slate-500">{r.sub}</span>
            </span>
          </label>
        ))}
      </div>
    </Card>
  );
}
