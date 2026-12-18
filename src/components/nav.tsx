"use client";

import {
  ArrowLeftRight,
  BarChart3,
  Boxes,
  Building2,
  LayoutDashboard,
  Laptop,
  Menu,
  ScanLine,
  Settings,
  Tags,
  X,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";

const LINKS = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard },
  { href: "/items", label: "Items", icon: Boxes },
  { href: "/movements", label: "Movements", icon: ArrowLeftRight },
  { href: "/scan", label: "Scan", icon: ScanLine },
  { href: "/labels", label: "Labels", icon: Tags },
  { href: "/devices", label: "Customer devices", icon: Laptop },
  { href: "/customers", label: "Customers", icon: Building2 },
  { href: "/reports", label: "Reports", icon: BarChart3 },
  { href: "/settings", label: "Settings", icon: Settings },
];

export function Nav({ user, lowCount }: { user: { name: string; role: string }; lowCount: number }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const active = (href: string) => (href === "/" ? pathname === "/" : pathname.startsWith(href));

  const links = (
    <nav className="flex flex-col gap-0.5">
      {LINKS.map(({ href, label, icon: Icon }) => (
        <Link
          key={href}
          href={href}
          onClick={() => setOpen(false)}
          className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition ${
            active(href) ? "bg-white/10 text-white" : "text-slate-400 hover:bg-white/5 hover:text-slate-100"
          }`}
        >
          <Icon className="h-4 w-4" />
          <span className="flex-1">{label}</span>
          {href === "/items" && lowCount > 0 && (
            <span className="rounded-full bg-amber-400/20 px-1.5 text-xs text-amber-300">{lowCount}</span>
          )}
        </Link>
      ))}
    </nav>
  );

  const brand = (
    <Link href="/" className="flex items-center gap-2.5 px-3">
      <span className="grid h-8 w-8 place-items-center rounded-lg bg-indigo-500 text-white">
        <Boxes className="h-4.5 w-4.5" />
      </span>
      <span className="text-[15px] font-semibold tracking-tight text-white">Stockroom</span>
    </Link>
  );

  const footer = (
    <div className="mt-auto rounded-lg bg-white/5 px-3 py-2.5">
      <div className="truncate text-sm font-medium text-slate-100">{user.name}</div>
      <div className="text-xs text-slate-400">{user.role}</div>
    </div>
  );

  return (
    <>
      <aside className="no-print fixed inset-y-0 left-0 z-30 hidden w-60 flex-col gap-6 bg-slate-900 px-3 py-5 lg:flex">
        {brand}
        {links}
        {footer}
      </aside>
      <div className="no-print sticky top-0 z-30 flex items-center justify-between bg-slate-900 px-4 py-3 lg:hidden">
        {brand}
        <button aria-label="Open menu" className="text-slate-300" onClick={() => setOpen(true)}>
          <Menu className="h-5 w-5" />
        </button>
      </div>
      {open && (
        <div className="no-print fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-slate-950/50" onClick={() => setOpen(false)} />
          <aside className="absolute inset-y-0 left-0 flex w-64 flex-col gap-6 bg-slate-900 px-3 py-5">
            <div className="flex items-center justify-between">
              {brand}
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
