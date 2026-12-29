import { NextResponse } from "next/server";
import { sendBookingReply } from "@/lib/email";
import { processBookingReply } from "@/lib/reply-booking";

function asString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

export async function POST(request: Request) {
  let body: Record<string, unknown>;
  try {
    const parsed: unknown = await request.json();
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return NextResponse.json(
        { ok: false, message: "Invalid request body." },
        { status: 400 }
      );
    }
    body = parsed as Record<string, unknown>;
  } catch {
    return NextResponse.json(
      { ok: false, message: "Invalid request body." },
      { status: 400 }
    );
  }

  const result = await processBookingReply(
    {
      reference: asString(body.reference),
      token: asString(body.token),
      subject: asString(body.subject),
      message: asString(body.message),
    },
    { sendReply: sendBookingReply }
  );

  return NextResponse.json(
    { ok: result.ok, message: result.message },
    { status: result.status }
  );
}
