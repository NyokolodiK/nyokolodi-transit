import { NextResponse } from "next/server";
import { processNotification } from "@/lib/booking-intake";
import type { NotificationPayload } from "@/lib/notification";
import { normalizePaymentMethod } from "@/lib/payment";
import type { PricingMode, QuoteLineItem } from "@/lib/pricing";
import { notifyCustomerOnWhatsApp } from "@/lib/whatsapp-notify";

type RawPayload = Record<string, unknown>;

function asString(value: unknown): string {
  if (value === undefined || value === null) return "";
  return String(value).trim();
}

function asNumber(value: unknown): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function asOptionalNumber(value: unknown): number | undefined {
  if (value === undefined || value === null || value === "") return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function asOptionalBoolean(value: unknown): boolean | undefined {
  if (typeof value === "boolean") return value;
  if (value === "true") return true;
  if (value === "false") return false;
  return undefined;
}

function asPricingMode(value: unknown): PricingMode | undefined {
  return value === "corridor" || value === "distance" ? value : undefined;
}

function asLineItems(value: unknown): QuoteLineItem[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const items = value
    .map((item): QuoteLineItem | null => {
      if (!item || typeof item !== "object") return null;
      const rawItem = item as Record<string, unknown>;
      const label = asString(rawItem.label);
      const display = asString(rawItem.display);
      const amount = asOptionalNumber(rawItem.amount);
      if (!label || !display || amount === undefined) return null;
      return {
        key: asString(rawItem.key) as QuoteLineItem["key"],
        label,
        amount,
        display,
      };
    })
    .filter((item): item is QuoteLineItem => Boolean(item));
  return items.length > 0 ? items : undefined;
}

function buildPayload(type: string, raw: RawPayload): NotificationPayload {
  if (type === "booking") {
    return {
      type: "booking",
      reference: asString(raw.reference),
      service: asString(raw.service),
      pickup: asString(raw.pickup),
      dropoff: asString(raw.dropoff),
      date: asString(raw.date),
      time: asString(raw.time),
      passengers: asNumber(raw.passengers),
      luggage: asNumber(raw.luggage),
      vehicle: asString(raw.vehicle),
      distanceKm: asOptionalNumber(raw.distanceKm),
      tripDistanceKm: asOptionalNumber(raw.tripDistanceKm),
      approachDistanceKm: asOptionalNumber(raw.approachDistanceKm),
      pricingMode: asPricingMode(raw.pricingMode),
      tripKm: asOptionalNumber(raw.tripKm),
      hubToPickupKm: asOptionalNumber(raw.hubToPickupKm),
      dropoffToHubKm: asOptionalNumber(raw.dropoffToHubKm),
      billableDeadheadKm: asOptionalNumber(raw.billableDeadheadKm),
      tripCost: asOptionalNumber(raw.tripCost),
      deadheadFee: asOptionalNumber(raw.deadheadFee),
      emptyReturnFee: asOptionalNumber(raw.emptyReturnFee),
      minFareApplied: asOptionalBoolean(raw.minFareApplied),
      actualVehicleKm: asOptionalNumber(raw.actualVehicleKm),
      costFloorPerKm: asOptionalNumber(raw.costFloorPerKm),
      operatingCostFloor: asOptionalNumber(raw.operatingCostFloor),
      costFloorAdjustment: asOptionalNumber(raw.costFloorAdjustment),
      costFloorApplied: asOptionalBoolean(raw.costFloorApplied),
      afterHoursFee: asOptionalNumber(raw.afterHoursFee),
      holidayFee: asOptionalNumber(raw.holidayFee),
      waitingFee: asOptionalNumber(raw.waitingFee),
      returnDiscount: asOptionalNumber(raw.returnDiscount),
      subtotalBeforeSurcharges: asOptionalNumber(raw.subtotalBeforeSurcharges),
      total: asOptionalNumber(raw.total),
      needsManualConfirmation: asOptionalBoolean(raw.needsManualConfirmation),
      lineItems: asLineItems(raw.lineItems),
      breakdown: asString(raw.breakdown) || undefined,
      hours: asOptionalNumber(raw.hours),
      fare: asString(raw.fare),
      paymentMethod: normalizePaymentMethod(asString(raw.paymentMethod)),
      flightNumber: asString(raw.flightNumber) || undefined,
      name: asString(raw.name),
      phone: asString(raw.phone),
      email: asString(raw.email),
    };
  }

  if (type === "quote") {
    return {
      type: "quote",
      quoteId: asString(raw.quoteId),
      companyName: asString(raw.companyName),
      contactName: asString(raw.contactName),
      phone: asString(raw.phone),
      email: asString(raw.email),
      serviceType: asString(raw.serviceType),
      vehicleType: asString(raw.vehicleType) || undefined,
      estimatedVehicles: asString(raw.estimatedVehicles),
      notes: asString(raw.notes),
    };
  }

  return {
    type: "contact",
    name: asString(raw.name),
    phone: asString(raw.phone),
    email: asString(raw.email),
    subject: asString(raw.subject) || "General Inquiry",
    message: asString(raw.message),
  };
}

export async function POST(request: Request) {
  let raw: RawPayload;
  try {
    raw = (await request.json()) as RawPayload;
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  const type = asString(raw?.type);

  if (type !== "booking" && type !== "quote" && type !== "contact") {
    return NextResponse.json({ error: "Unknown notification type." }, { status: 400 });
  }

  const payload = buildPayload(type, raw);
  const result = await processNotification(payload);

  if (!result.ok) {
    const status = result.error?.includes("not configured") ? 503 : 502;
    return NextResponse.json({ error: result.error }, { status });
  }

  // Business-initiated WhatsApp confirmation needs an approved template;
  // it is silently skipped when WhatsApp is not configured.
  const whatsapp = await notifyCustomerOnWhatsApp(payload, { mode: "template" });

  return NextResponse.json({
    ok: true,
    confirmationSent: result.confirmationSent,
    ...(result.confirmationSent
      ? {}
      : { confirmationError: result.confirmationError }),
    ...(whatsapp ? { whatsappSent: whatsapp.ok } : {}),
  });
}
