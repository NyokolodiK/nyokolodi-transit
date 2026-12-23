import { NextResponse } from "next/server";
import {
  getWhatsAppConfig,
  getWhatsAppVerifyToken,
  parseWebhookPayload,
  verifySignature,
  verifyWebhookSubscription,
} from "@/lib/whatsapp";
import { handleInboundMessage } from "@/lib/whatsapp-assistant";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Meta webhook verification handshake. */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);

  const challenge = verifyWebhookSubscription({
    mode: searchParams.get("hub.mode"),
    token: searchParams.get("hub.verify_token"),
    challenge: searchParams.get("hub.challenge"),
    verifyToken: getWhatsAppVerifyToken(),
  });

  if (challenge === null) {
    return new NextResponse("Forbidden", { status: 403 });
  }

  return new NextResponse(challenge, { status: 200 });
}

/** Inbound customer messages from the WhatsApp Cloud API. */
export async function POST(request: Request) {
  const config = getWhatsAppConfig();
  if (!config) {
    return new NextResponse("WhatsApp is not configured.", { status: 503 });
  }

  if (!config.appSecret) {
    return new NextResponse(
      "WhatsApp webhook signature verification is not configured.",
      { status: 503 }
    );
  }

  const raw = await request.text();
  const signature = request.headers.get("x-hub-signature-256");
  if (!verifySignature(raw, signature, config.appSecret)) {
    return new NextResponse("Invalid signature.", { status: 401 });
  }

  let payload: unknown;
  try {
    payload = JSON.parse(raw);
  } catch {
    return new NextResponse("Invalid payload.", { status: 400 });
  }

  for (const message of parseWebhookPayload(payload)) {
    try {
      await handleInboundMessage(message);
    } catch (error) {
      // Acknowledge anyway: Meta retries non-200 responses, which would
      // duplicate side effects for the messages that did succeed.
      console.error("[whatsapp] Failed to handle message", message.id, error);
    }
  }

  return NextResponse.json({ ok: true });
}
