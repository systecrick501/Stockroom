import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { BrandMark } from "@/components/brand";
import { Nav } from "@/components/nav";
import { currentViewer, ROLE_LABELS } from "@/lib/auth";
import { one } from "@/lib/db";
import { APP_NAME, APP_TITLE } from "@/lib/theme";
import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: APP_TITLE,
  description: "Inventory, stock movements and customer asset tracking",
};

export const dynamic = "force-dynamic";

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const viewer = await currentViewer();
  const low = viewer
    ? await one<{ n: number }>(
        "select count(*)::int as n from items where not archived and quantity <= reorder_threshold",
      )
    : null;

  return (
    <html lang="en">
      <body className={`${geistSans.variable} ${geistMono.variable} font-sans`}>
        {viewer ? (
          <>
            <Nav user={{ name: viewer.name, role: ROLE_LABELS[viewer.role] }} lowCount={low?.n ?? 0} />
            <div className="lg:pl-60">
              {viewer.preview && (
                <div className="no-print bg-amber-100 px-6 py-2 text-center text-sm text-amber-900">
                  Preview build: everything is read-only here so test clicks never touch live stock.
                </div>
              )}
              <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">{children}</main>
            </div>
          </>
        ) : (
          <main className="grid min-h-screen place-items-center bg-brand-navy px-6">
            <div className="card w-full max-w-sm p-8 text-center">
              <div className="mx-auto mb-4 grid w-48 place-items-center rounded-lg bg-black px-3 py-2">
                <BrandMark className="h-auto w-full" />
              </div>
              <p className="text-xs font-semibold tracking-wide text-brand uppercase">{APP_NAME}</p>
              <h1 className="mt-2 text-lg font-semibold text-slate-900">Sign in required</h1>
              <p className="mt-2 text-sm text-brand-gray">
                Open this app from its Grok Build link while signed in to see your inventory.
              </p>
            </div>
          </main>
        )}
      </body>
    </html>
  );
}
