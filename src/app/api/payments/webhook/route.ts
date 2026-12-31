import { NextResponse } from "next/server";
import { sendBookingConfirmed } from "@/lib/email";
import { recordToBookingNotification } from "@/lib/confirm-booking";
import { processPaymentWebhook } from "@/lib/payments/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const rawBody = await request.text();
  const signature = request.headers.get("x-paystack-signature") ?? "";

  const result = await processPaymentWebhook(rawBody, signature);
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }

  if (
    result.handled &&
    result.fullyPaid &&
    !result.alreadyProcessed &&
    result.record?.customer_email
  ) {
    const email = await sendBookingConfirmed(
      recordToBookingNotification(result.record)
    ).catch((error) => ({
      ok: false,
      error: error instanceof Error ? error.message : "Confirmation email failed.",
    }));
    if (!email.ok) {
      console.error("[payments] Customer confirmation email failed:", email.error);
    }
  }

  return NextResponse.json({
    ok: true,
    handled: result.handled,
    ...(result.fullyPaid !== undefined ? { fullyPaid: result.fullyPaid } : {}),
  });
}
