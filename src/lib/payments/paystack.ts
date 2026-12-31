import { createHmac, timingSafeEqual } from "node:crypto";
import type { PaymentConfig } from "./config";
import type {
  InitializePaymentInput,
  InitializePaymentResult,
  PaymentProvider,
  PaymentWebhookEvent,
} from "./provider";

interface PaystackInitializeResponse {
  status?: boolean;
  message?: string;
  data?: {
    authorization_url?: string;
    access_code?: string;
    reference?: string;
  };
}

export function verifyPaystackSignature(
  rawBody: string,
  signature: string,
  secret: string
): boolean {
  if (!rawBody || !signature || !secret) return false;
  const expected = createHmac("sha512", secret)
    .update(rawBody)
    .digest("hex");
  const expectedBuf = Buffer.from(expected, "utf8");
  const actualBuf = Buffer.from(signature.trim().toLowerCase(), "utf8");
  if (expectedBuf.length !== actualBuf.length) return false;
  return timingSafeEqual(expectedBuf, actualBuf);
}

export function parsePaystackWebhook(rawBody: string): PaymentWebhookEvent | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawBody);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== "object") return null;
  const event = parsed as {
    event?: unknown;
    data?: {
      reference?: unknown;
      amount?: unknown;
      status?: unknown;
    };
  };
  const data = event.data;
  if (!data || typeof data !== "object") return null;
  const providerReference =
    typeof data.reference === "string" ? data.reference : undefined;
  const amountCents =
    typeof data.amount === "number" && Number.isFinite(data.amount)
      ? data.amount
      : undefined;
  const status = typeof data.status === "string" ? data.status : undefined;

  if (event.event === "charge.success" && status === "success") {
    return {
      type: "payment_succeeded",
      providerReference,
      amountCents,
      status,
    };
  }
  if (
    event.event === "charge.failed" ||
    event.event === "transaction.failed" ||
    status === "failed"
  ) {
    return {
      type: "payment_failed",
      providerReference,
      amountCents,
      status,
    };
  }
  return { type: "ignored", providerReference, amountCents, status };
}

export class PaystackProvider implements PaymentProvider {
  readonly id = "paystack";

  async initialize(
    input: InitializePaymentInput,
    config: PaymentConfig
  ): Promise<InitializePaymentResult> {
    try {
      const response = await fetch("https://api.paystack.co/transaction/initialize", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${config.secretKey}`,
        },
        body: JSON.stringify({
          email: input.email,
          amount: input.amountCents,
          currency: input.currency,
          reference: input.reference,
          callback_url: input.callbackUrl,
          metadata: {
            booking_reference: input.metadata.bookingReference,
            payment_kind: input.metadata.kind,
          },
        }),
      });

      const payload = (await response.json().catch(() => ({}))) as PaystackInitializeResponse;
      if (!response.ok || !payload.status || !payload.data?.authorization_url) {
        return {
          ok: false,
          error: payload.message || `Payment provider returned ${response.status}.`,
        };
      }
      return { ok: true, authorizationUrl: payload.data.authorization_url };
    } catch (error) {
      return {
        ok: false,
        error:
          error instanceof Error ? error.message : "Could not reach payment provider.",
      };
    }
  }

  verifyWebhook(
    rawBody: string,
    signature: string,
    config: PaymentConfig
  ): boolean {
    return verifyPaystackSignature(rawBody, signature, config.webhookSecret);
  }

  parseWebhook(rawBody: string): PaymentWebhookEvent | null {
    return parsePaystackWebhook(rawBody);
  }
}

export const paystackProvider = new PaystackProvider();
