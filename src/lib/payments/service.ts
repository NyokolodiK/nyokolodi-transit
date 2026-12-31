import { randomBytes } from "node:crypto";
import { getBookingByReference, type BookingRecord } from "../bookings-store";
import { getPaymentConfig, type PaymentConfig } from "./config";
import { paystackProvider } from "./paystack";
import {
  isValidPaymentStatus,
  paymentStatusAfterSettlement,
  quotePayment,
  resolveBookingTotalCents,
  type PaymentKind,
  type PaymentStatus,
} from "./policy";
import type { PaymentProvider } from "./provider";
import {
  getPaymentByProviderReference,
  insertPendingPayment,
  listPaidPaymentsForBooking,
  updateBookingPayment,
  updatePaymentRecord,
  type PaymentRecord,
} from "./store";

export type InitiatePaymentResult =
  | {
      ok: true;
      status: number;
      authorizationUrl: string;
      paymentReference: string;
      amountCents: number;
      kind: PaymentKind;
    }
  | { ok: false; status: number; error: string };

export interface PaymentServiceOptions {
  env?: Record<string, string | undefined>;
  fetchImpl?: typeof fetch;
  provider?: PaymentProvider;
}

function paymentKind(value: unknown): PaymentKind | null {
  return value === "deposit" || value === "balance" || value === "full"
    ? value
    : null;
}

function bookingPaymentStatus(record: BookingRecord): PaymentStatus {
  const value = (record as BookingRecord & { payment_status?: unknown })
    .payment_status;
  return isValidPaymentStatus(value) ? value : "unpaid";
}

function bookingPaidCents(record: BookingRecord): number {
  const value = (record as BookingRecord & { paid_cents?: unknown }).paid_cents;
  return typeof value === "number" && Number.isFinite(value) && value > 0
    ? Math.round(value)
    : 0;
}

export async function initiateOnlinePayment(
  input: { reference?: string; kind?: string },
  options: PaymentServiceOptions = {}
): Promise<InitiatePaymentResult> {
  const env = options.env ?? process.env;
  const config = getPaymentConfig(env);
  if (!config) {
    return {
      ok: false,
      status: 503,
      error: "Online payments are not configured yet. Please use EFT or cash.",
    };
  }

  const reference = (input.reference ?? "").trim();
  const kind = paymentKind(input.kind);
  if (!reference || !kind) {
    return {
      ok: false,
      status: 400,
      error: "A booking reference and valid payment type are required.",
    };
  }

  const stored = await getBookingByReference(reference, {
    env,
    fetchImpl: options.fetchImpl,
  });
  if (!stored.ok) {
    return { ok: false, status: 502, error: stored.error || "Could not load booking." };
  }
  if (!stored.data) {
    return { ok: false, status: 404, error: `Booking ${reference} was not found.` };
  }
  const booking = stored.data;
  if (booking.status === "cancelled") {
    return { ok: false, status: 409, error: "Cancelled bookings cannot be paid online." };
  }
  if (!booking.customer_email?.trim()) {
    return {
      ok: false,
      status: 400,
      error: "Add an email address to this booking before paying online.",
    };
  }

  const totalCents = resolveBookingTotalCents({
    fare: booking.fare,
    total: booking.pricing_breakdown?.total,
  });
  if (!totalCents) {
    return {
      ok: false,
      status: 400,
      error: "This booking does not have a payable fare yet. Please contact dispatch.",
    };
  }

  const status = bookingPaymentStatus(booking);
  if (status === "refunded") {
    return { ok: false, status: 409, error: "This booking has been refunded." };
  }
  const quote = quotePayment(
    totalCents,
    status,
    bookingPaidCents(booking),
    kind,
    config.depositPercent
  );
  if (quote.amountCents <= 0) {
    return { ok: false, status: 409, error: "This booking is already paid in full." };
  }

  const providerReference = `${reference}-${quote.kind.toUpperCase()}-${Date.now().toString(
    36
  ).toUpperCase()}-${randomBytes(4).toString("hex").toUpperCase()}`;
  const pending: PaymentRecord = {
    booking_reference: reference,
    provider: (options.provider ?? paystackProvider).id,
    provider_reference: providerReference,
    kind: quote.kind,
    amount_cents: quote.amountCents,
    status: "pending",
    metadata: {
      booking_reference: reference,
      payment_kind: quote.kind,
      total_cents: totalCents,
    },
  };

  const inserted = await insertPendingPayment(pending, {
    env,
    fetchImpl: options.fetchImpl,
  });
  if (!inserted.ok) {
    return { ok: false, status: 502, error: inserted.error || "Could not start payment." };
  }

  const provider = options.provider ?? paystackProvider;
  const initialized = await provider.initialize(
    {
      email: booking.customer_email.trim(),
      amountCents: quote.amountCents,
      currency: config.currency,
      reference: providerReference,
      callbackUrl: `${config.siteUrl}/payments/complete?reference=${encodeURIComponent(
        reference
      )}`,
      metadata: { bookingReference: reference, kind: quote.kind },
    },
    config
  );

  if (!initialized.ok || !initialized.authorizationUrl) {
    await updatePaymentRecord(
      providerReference,
      { status: "failed" },
      { env, fetchImpl: options.fetchImpl }
    );
    return {
      ok: false,
      status: 502,
      error: initialized.error || "Could not reach the payment provider.",
    };
  }

  await updatePaymentRecord(
    providerReference,
    { authorization_url: initialized.authorizationUrl },
    { env, fetchImpl: options.fetchImpl }
  );

  return {
    ok: true,
    status: 200,
    authorizationUrl: initialized.authorizationUrl,
    paymentReference: providerReference,
    amountCents: quote.amountCents,
    kind: quote.kind,
  };
}

export type PaymentWebhookResult =
  | {
      ok: true;
      status: number;
      handled: boolean;
      alreadyProcessed?: boolean;
      fullyPaid?: boolean;
      booking?: BookingRecord;
      record?: BookingRecord;
    }
  | { ok: false; status: number; error: string };

/**
 * Verifies a provider webhook, then reconciles the booking's paid total from
 * all settled payment rows. Reconciliation is idempotent: retries and
 * duplicate events never double-credit the booking.
 */
export async function processPaymentWebhook(
  rawBody: string,
  signature: string,
  options: PaymentServiceOptions = {}
): Promise<PaymentWebhookResult> {
  const env = options.env ?? process.env;
  const config: PaymentConfig | null = getPaymentConfig(env);
  if (!config) {
    return { ok: false, status: 503, error: "Online payments are not configured." };
  }
  const provider = options.provider ?? paystackProvider;
  if (!provider.verifyWebhook(rawBody, signature, config)) {
    return { ok: false, status: 401, error: "Invalid webhook signature." };
  }
  const event = provider.parseWebhook(rawBody);
  if (!event) {
    return { ok: false, status: 400, error: "Invalid webhook payload." };
  }
  if (!event.providerReference) {
    return { ok: true, status: 200, handled: false };
  }

  const found = await getPaymentByProviderReference(event.providerReference, {
    env,
    fetchImpl: options.fetchImpl,
  });
  if (!found.ok) {
    return { ok: false, status: 502, error: found.error || "Payment lookup failed." };
  }
  const payment = found.data;
  if (!payment) {
    return { ok: true, status: 200, handled: false };
  }

  if (event.type === "payment_failed") {
    if (payment.status === "pending") {
      await updatePaymentRecord(
        payment.provider_reference,
        { status: "failed" },
        { env, fetchImpl: options.fetchImpl }
      );
    }
    return { ok: true, status: 200, handled: true };
  }
  if (event.type !== "payment_succeeded") {
    return { ok: true, status: 200, handled: false };
  }
  if (
    typeof event.amountCents === "number" &&
    event.amountCents !== payment.amount_cents
  ) {
    return {
      ok: false,
      status: 422,
      error: "Webhook amount does not match the payment record.",
    };
  }

  const alreadyProcessed = payment.status === "paid";
  if (!alreadyProcessed) {
    const updated = await updatePaymentRecord(
      payment.provider_reference,
      {
        status: "paid",
        paid_at: new Date().toISOString(),
      },
      { env, fetchImpl: options.fetchImpl }
    );
    if (!updated.ok) {
      return { ok: false, status: 502, error: updated.error || "Could not settle payment." };
    }
  }

  const bookingResult = await getBookingByReference(payment.booking_reference, {
    env,
    fetchImpl: options.fetchImpl,
  });
  if (!bookingResult.ok || !bookingResult.data) {
    return {
      ok: false,
      status: 502,
      error: bookingResult.error || "Booking for payment was not found.",
    };
  }
  const booking = bookingResult.data;
  const totalCents = resolveBookingTotalCents({
    fare: booking.fare,
    total: booking.pricing_breakdown?.total,
  });
  if (!totalCents) {
    return { ok: false, status: 422, error: "Booking has no payable fare." };
  }

  const paidPayments = await listPaidPaymentsForBooking(booking.reference, {
    env,
    fetchImpl: options.fetchImpl,
  });
  if (!paidPayments.ok) {
    return {
      ok: false,
      status: 502,
      error: paidPayments.error || "Could not reconcile payments.",
    };
  }
  const settledCents = Math.min(
    totalCents,
    (paidPayments.data ?? []).reduce((sum, row) => sum + row.amount_cents, 0)
  );
  const nextStatus = paymentStatusAfterSettlement(totalCents, settledCents);
  const fullyPaid = nextStatus === "paid";

  const bookingPatch: Parameters<typeof updateBookingPayment>[1] = {
    payment_status: nextStatus,
    paid_cents: settledCents,
    payment_provider: payment.provider,
    payment_reference: payment.provider_reference,
    ...(fullyPaid && booking.status !== "cancelled"
      ? {
          status: "confirmed_paid" as const,
          confirmed_at: booking.confirmed_at ?? new Date().toISOString(),
        }
      : {}),
  };
  const patched = await updateBookingPayment(booking.reference, bookingPatch, {
    env,
    fetchImpl: options.fetchImpl,
  });
  if (!patched.ok) {
    return {
      ok: false,
      status: 502,
      error: patched.error || "Could not update booking payment status.",
    };
  }

  const record = (patched.data as BookingRecord | null) ?? {
    ...booking,
    ...bookingPatch,
  };
  return {
    ok: true,
    status: 200,
    handled: true,
    alreadyProcessed,
    fullyPaid,
    booking: record,
    record,
  };
}
