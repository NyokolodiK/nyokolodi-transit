import { NextResponse } from "next/server";
import { readJsonObject } from "@/lib/corporate/http";
import { readCorporateCookie } from "@/lib/corporate/security";
import { createCorporateBooking } from "@/lib/corporate/service";

export async function POST(request: Request) {
  const parsed = await readJsonObject(request);
  if (!parsed.ok) return parsed.response;
  const result = await createCorporateBooking({
    token: readCorporateCookie(request),
    ...parsed.body,
  });
  if (!result.ok) {
    return NextResponse.json(
      { ok: false, error: result.error },
      { status: result.status }
    );
  }
  return NextResponse.json(
    {
      ok: true,
      reference: result.reference,
      fare: result.fare,
      vehicle: result.vehicle,
      notificationSent: result.notificationSent,
      confirmationSent: result.confirmationSent,
      message: `Booking ${result.reference} received. Estimated all-in fare ${result.fare}.`,
    },
    { status: result.status }
  );
}
