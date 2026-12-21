import Image from "next/image";
import systecLogo from "@/app/labels/systec-logo.png";
import { APP_NAME } from "@/lib/theme";

/** Logo PNG is transparent with blue/gray artwork, so it sits on a light bar with no fill. */
export function BrandLockup({ compact = false }: { compact?: boolean }) {
  return (
    <span className="flex min-w-0 items-center gap-3">
      <Image
        src={systecLogo}
        alt="SysTec, LLC — I.T. Business Solutions"
        unoptimized
        className={`h-auto ${compact ? "w-[7.5rem]" : "w-[9.5rem]"}`}
      />
      <span className={`font-semibold tracking-tight text-brand-navy ${compact ? "text-sm" : "text-[15px]"}`}>
        {APP_NAME}
      </span>
    </span>
  );
}

export function BrandMark({ className = "h-12 w-auto" }: { className?: string }) {
  return (
    <Image
      src={systecLogo}
      alt="SysTec, LLC — I.T. Business Solutions"
      unoptimized
      className={className}
    />
  );
}
