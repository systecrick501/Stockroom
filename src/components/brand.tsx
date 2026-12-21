import Image from "next/image";
import systecLogo from "@/app/labels/systec-logo.png";
import { APP_NAME } from "@/lib/theme";

export function BrandLockup({ compact = false }: { compact?: boolean }) {
  return (
    <span className="flex min-w-0 flex-col gap-1.5">
      <span className={`grid place-items-center overflow-hidden rounded-md bg-black px-1.5 py-1 ${compact ? "w-[7.25rem]" : "w-[8.75rem]"}`}>
        <Image
          src={systecLogo}
          alt="SysTec, LLC — I.T. Business Solutions"
          unoptimized
          className="h-auto w-full"
        />
      </span>
      <span className={`font-semibold tracking-tight text-white ${compact ? "text-sm" : "text-[15px]"}`}>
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
