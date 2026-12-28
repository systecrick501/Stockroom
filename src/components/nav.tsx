"use client";

import {
  BarChart3,
  Boxes,
  Building2,
  LayoutDashboard,
  Laptop,
  Menu,
  ScanLine,
  Settings,
  ClipboardCheck,
  Car,
  X,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useState } from "react";
import { BrandLockup } from "./brand";
import { SignOutButton } from "./auth-forms";

const LINKS = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard },
  { href: "/scan", label: "Scan", icon: ScanLine },
  { href: "/checkout", label: "Checkout", icon: ClipboardCheck },
  { href: "/cars", label: "Cars", icon: Car },
  { href: "/items", label: "Items", icon: Boxes },
  { href: "/devices", label: "Customer devices", icon: Laptop },
  { href: "/customers", label: "Customers", icon: Building2 },
  { href: "/reports", label: "Reports", icon: BarChart3 },
  { href: "/settings", label: "Settings", icon: Settings },
];

export function Nav({
  user,
  lowCount,
  lowCarCount = 0,
  openCheckoutCount = 0,
  canCheckout = false,
  canSignOut = false,
}: {
  user: { name: string; role: string };
  lowCount: number;
  lowCarCount?: number;
  openCheckoutCount?: number;
  canCheckout?: boolean;
  canSignOut?: boolean;
}) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [open, setOpen] = useState(false);
  const active = (href: string) => {
    if (href === "/") return pathname === "/";
    if (href === "/items") return pathname.startsWith("/items") || pathname.startsWith("/movements") || (pathname.startsWith("/labels") && !searchParams.get("devices"));
    if (href === "/devices") return pathname.startsWith("/devices") || (pathname.startsWith("/labels") && Boolean(searchParams.get("devices")) && !searchParams.get("items"));
    if (href === "/settings") return pathname.startsWith("/settings") || pathname.startsWith("/accounts");
    return pathname.startsWith(href);
  };

  const links = (
    <nav className="flex flex-col gap-0.5">
      {LINKS.map(({ href, label, icon: Icon }) => (
        <Link
          key={href}
          href={href}
          onClick={() => setOpen(false)}
          className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition ${
            active(href) ? "bg-brand text-white" : "text-slate-300 hover:bg-white/5 hover:text-white"
          }`}
        >
          <Icon className="h-4 w-4" />
          <span className="flex-1">{label}</span>
          {href === "/items" && lowCount > 0 && (
            <span className="rounded-full bg-amber-400/20 px-1.5 text-xs text-amber-300">{lowCount}</span>
          )}
          {href === "/cars" && lowCarCount > 0 && (
            <span className="rounded-full bg-amber-400/20 px-1.5 text-xs text-amber-300">{lowCarCount}</span>
          )}
          {href === "/checkout" && openCheckoutCount > 0 && (
            <span className="rounded-full bg-amber-400/20 px-1.5 text-xs text-amber-300">{openCheckoutCount}</span>
          )}
        </Link>
      ))}
    </nav>
  );

  const footer = (
    <div className="mt-auto rounded-lg bg-white/5 px-3 py-2.5">
      <div className="truncate text-sm font-medium text-slate-100">{user.name}</div>
      <div className="text-xs text-brand-gray">{user.role}</div>
      {canSignOut && <SignOutButton variant="sidebar" />}
    </div>
  );

  return (
    <>
      <header className="no-print sticky top-0 z-40 flex h-16 items-center justify-between border-b border-slate-200 bg-white px-4 lg:px-6">
        <Link href="/" className="min-w-0">
          <span className="lg:hidden"><BrandLockup compact /></span>
          <span className="hidden lg:inline-flex"><BrandLockup /></span>
        </Link>
        <div className="flex items-center gap-2">
          {canCheckout && (
            <Link href="/checkout/new" className="btn-primary py-1.5 text-xs sm:text-sm">
              <ClipboardCheck className="h-4 w-4" />
              <span>Checkout</span>
            </Link>
          )}
          <button
            aria-label="Open menu"
            className="text-brand-navy lg:hidden"
            onClick={() => setOpen(true)}
          >
            <Menu className="h-5 w-5" />
          </button>
        </div>
      </header>
      <aside className="no-print fixed top-16 bottom-0 left-0 z-30 hidden w-60 flex-col gap-6 bg-brand-navy px-3 py-5 lg:flex">
        {links}
        {footer}
      </aside>
      {open && (
        <div className="no-print fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-brand-navy/50" onClick={() => setOpen(false)} />
          <aside className="absolute inset-y-0 left-0 flex w-64 flex-col gap-6 bg-brand-navy px-3 py-5">
            <div className="flex items-center justify-between px-3">
              <span className="text-sm font-semibold text-white">Menu</span>
              <button aria-label="Close menu" className="text-slate-300" onClick={() => setOpen(false)}>
                <X className="h-5 w-5" />
              </button>
            </div>
            {links}
            {footer}
          </aside>
        </div>
      )}
    </>
  );
}
