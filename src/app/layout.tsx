import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { ChangePasswordForm, FirstAdminSetupForm, SignInForm, SignOutButton } from "@/components/auth-forms";
import { BrandMark } from "@/components/brand";
import { Nav } from "@/components/nav";
import { can, countActivePasswordAdmins, currentViewer, isSelfHostedAuth, ROLE_LABELS } from "@/lib/auth";
import { countLowCars } from "@/lib/car-stock";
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
  const activeViewer = viewer?.active ? viewer : null;
  const selfHosted = isSelfHostedAuth();
  const needsSetup = !viewer && selfHosted ? (await countActivePasswordAdmins()) === 0 : false;
  const [low, openCheckouts, lowCars] = activeViewer
    ? await Promise.all([
        one<{ n: number }>(
          "select count(*)::int as n from items where not archived and quantity <= reorder_threshold",
        ),
        one<{ n: number }>("select count(*)::int as n from checkout_sessions where status = 'open'"),
        countLowCars(),
      ])
    : [null, null, 0];

  return (
    <html lang="en">
      <body className={`${geistSans.variable} ${geistMono.variable} font-sans`}>
        {activeViewer?.mustChangePassword ? (
          <main className="grid min-h-screen place-items-center bg-brand-navy px-6 py-10">
            <div className="card w-full max-w-sm p-8 text-center">
              <div className="mx-auto mb-4 w-48">
                <BrandMark className="h-auto w-full" />
              </div>
              <p className="text-xs font-semibold tracking-wide text-brand uppercase">{APP_NAME}</p>
              <h1 className="mt-2 text-lg font-semibold text-slate-900">Set a new password</h1>
              <p className="mt-2 text-sm text-brand-gray">
                This account was created or reset by an admin. Choose a new password before using Stockroom.
              </p>
              <ChangePasswordForm />
              <SignOutButton variant="card" />
            </div>
          </main>
        ) : activeViewer ? (
          <>
            <Nav
              user={{ name: activeViewer.name, role: ROLE_LABELS[activeViewer.role] }}
              lowCount={low?.n ?? 0}
              lowCarCount={lowCars ?? 0}
              openCheckoutCount={openCheckouts?.n ?? 0}
              canCheckout={can(activeViewer, "checkout")}
              canSignOut={activeViewer.authMethod === "session"}
            />
            <div className="lg:pl-60">
              {activeViewer.preview && (
                <div className="no-print bg-amber-100 px-6 py-2 text-center text-sm text-amber-900">
                  Preview build: everything is read-only here so test clicks never touch live stock.
                </div>
              )}
              <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">{children}</main>
            </div>
          </>
        ) : viewer && !viewer.active ? (
          <main className="grid min-h-screen place-items-center bg-brand-navy px-6">
            <div className="card w-full max-w-sm p-8 text-center">
              <div className="mx-auto mb-4 w-48">
                <BrandMark className="h-auto w-full" />
              </div>
              <p className="text-xs font-semibold tracking-wide text-brand uppercase">{APP_NAME}</p>
              <h1 className="mt-2 text-lg font-semibold text-slate-900">Account deactivated</h1>
              <p className="mt-2 text-sm text-brand-gray">
                Your Stockroom account ({viewer.email || viewer.name}) is deactivated. Ask an admin to restore your access.
              </p>
              {viewer.authMethod === "session" && <SignOutButton variant="card" />}
            </div>
          </main>
        ) : selfHosted ? (
          <main className="grid min-h-screen place-items-center bg-brand-navy px-6 py-10">
            <div className="card w-full max-w-sm p-8 text-center">
              <div className="mx-auto mb-4 w-48">
                <BrandMark className="h-auto w-full" />
              </div>
              <p className="text-xs font-semibold tracking-wide text-brand uppercase">{APP_NAME}</p>
              <h1 className="mt-2 text-lg font-semibold text-slate-900">
                {needsSetup ? "Create first admin account" : "Sign in to Stockroom"}
              </h1>
              <p className="mt-2 text-sm text-brand-gray">
                {needsSetup
                  ? "Set up the initial admin account for this self-hosted Stockroom instance."
                  : "Enter your Stockroom email and password to continue."}
              </p>
              {needsSetup ? <FirstAdminSetupForm /> : <SignInForm />}
            </div>
          </main>
        ) : (
          <main className="grid min-h-screen place-items-center bg-brand-navy px-6">
            <div className="card w-full max-w-sm p-8 text-center">
              <div className="mx-auto mb-4 w-48">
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
