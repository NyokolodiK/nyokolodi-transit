import { NextResponse } from "next/server";
import { initiateOnlinePayment } from "@/lib/payments/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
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

  const result = await initiateOnlinePayment({
    reference: typeof body.reference === "string" ? body.reference : "",
    kind: typeof body.kind === "string" ? body.kind : "",
  });

  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }

  return NextResponse.json({
    ok: true,
    authorizationUrl: result.authorizationUrl,
    paymentReference: result.paymentReference,
    amountCents: result.amountCents,
    kind: result.kind,
  });
}
