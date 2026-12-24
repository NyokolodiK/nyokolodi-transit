"use client";

import { useEffect } from "react";
import { isWhatsAppClickPlacement } from "@/lib/whatsapp-clicks";

const CLICK_ENDPOINT = "/api/analytics/whatsapp-click";

export default function WhatsAppClickTracker() {
  useEffect(() => {
    const handleClick = (event: MouseEvent) => {
      if (event.defaultPrevented || !(event.target instanceof Element)) return;

      const link = event.target.closest<HTMLAnchorElement>(
        'a[href^="https://wa.me/"]'
      );
      const placement = link?.dataset.whatsappPlacement ?? "other";
      if (!link || !isWhatsAppClickPlacement(placement)) return;

      const body = JSON.stringify({ placement });
      try {
        if (
          typeof navigator.sendBeacon === "function" &&
          navigator.sendBeacon(
            CLICK_ENDPOINT,
            new Blob([body], { type: "application/json" })
          )
        ) {
          return;
        }
      } catch (error) {
        console.error("[analytics] Could not queue WhatsApp click", error);
      }

      void fetch(CLICK_ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body,
        keepalive: true,
      }).catch((error: unknown) => {
        console.error("[analytics] Could not record WhatsApp click", error);
      });
    };

    document.addEventListener("click", handleClick);
    return () => document.removeEventListener("click", handleClick);
  }, []);

  return null;
}
