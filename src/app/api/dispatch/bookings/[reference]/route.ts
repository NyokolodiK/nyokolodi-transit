import { NextResponse } from "next/server";
import { sendBookingConfirmed } from "@/lib/email";
import { recordToBookingNotification } from "@/lib/confirm-booking";
import { isDispatchRequestAuthorized } from "@/lib/dispatch/auth";
import { updateDispatchBooking } from "@/lib/dispatch/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function PATCH(
  request: Request,
  context: { params: { reference: string } }
) {
  if (!isDispatchRequestAuthorized(request)) {
    return NextResponse.json({ error: "Not authenticated." }, { status: 401 });
  }

  let body: Record<string, unknown>;
  try {
    const parsed: unknown = await request.json();
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
    }
    body = parsed as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  const result = await updateDispatchBooking(
    {
      reference: context.params.reference,
      patch: {
        status: body.status,
        driverName: body.driverName,
        driverPhone: body.driverPhone,
        vehicleRegistration: body.vehicleRegistration,
        dispatchNotes: body.dispatchNotes,
      },
    },
    {
      notifyConfirmed: async (record) =>
        sendBookingConfirmed(recordToBookingNotification(record)),
    }
  );

  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }

  return NextResponse.json({
    ok: true,
    booking: result.booking,
    ...(result.notificationSent !== undefined
      ? { notificationSent: result.notificationSent }
      : {}),
    ...(result.notificationError
      ? { notificationError: result.notificationError }
      : {}),
  });
}
