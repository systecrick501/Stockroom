"use client";

import { useEffect, useState } from "react";

/**
 * QR code linking to a Stockroom page. Built in the browser because behind hosting proxies the
 * server only sees an internal host, not the address people open.
 */
export function QrCode({ path, origin, className }: { path: string; origin: string | null; className: string }) {
  const [svg, setSvg] = useState("");
  useEffect(() => {
    let current = true;
    void import("bwip-js/browser").then(({ qrcode, drawingSVG }) => {
      const text = `${origin ?? window.location.origin}${path}`;
      const image = qrcode({ bcid: "qrcode", text, scale: 3, paddingwidth: 0, paddingheight: 0 }, drawingSVG());
      if (current) setSvg(image);
    });
    return () => { current = false; };
  }, [path, origin]);
  return <div className={className} data-qr-path={path} dangerouslySetInnerHTML={{ __html: svg }} />;
}
