import type { PaymentConfig } from "./config";
import type { PaymentKind } from "./policy";

export interface InitializePaymentInput {
  email: string;
  amountCents: number;
  currency: string;
  reference: string;
  callbackUrl: string;
  metadata: {
    bookingReference: string;
    kind: PaymentKind;
  };
}

export interface InitializePaymentResult {
  ok: boolean;
  authorizationUrl?: string;
  error?: string;
}

export interface PaymentWebhookEvent {
  type: "payment_succeeded" | "payment_failed" | "ignored";
  providerReference?: string;
  amountCents?: number;
  status?: string;
}

/**
 * Payment providers implement this tiny boundary so the booking domain never
 * depends on a specific gateway SDK, payload shape or signing scheme.
 */
export interface PaymentProvider {
  readonly id: string;
  initialize(
    input: InitializePaymentInput,
    config: PaymentConfig
  ): Promise<InitializePaymentResult>;
  verifyWebhook(
    rawBody: string,
    signature: string,
    config: PaymentConfig
  ): boolean;
  parseWebhook(rawBody: string): PaymentWebhookEvent | null;
}
