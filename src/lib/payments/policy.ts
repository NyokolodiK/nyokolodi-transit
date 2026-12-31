import { DEFAULT_DEPOSIT_PERCENT } from "./config";

export type PaymentKind = "deposit" | "balance" | "full";

export type PaymentStatus =
  | "unpaid"
  | "pending"
  | "deposit_paid"
  | "paid"
  | "failed"
  | "refunded";

export interface PaymentAmounts {
  totalCents: number;
  depositCents: number;
  paidCents: number;
  balanceCents: number;
}

/**
 * Parses customer-facing ZAR fare strings such as "R 3,460", "R3460.50" or
 * "R1 690" into integer cents. Returns null for ranges or manual quotes.
 */
export function parseZarToCents(value?: string | null): number | null {
  if (!value) return null;
  const cleaned = value
    .replace(/[Rr]/g, "")
    .replace(/[\s\u00a0]/g, "")
    .replace(/,/g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  const amount = Number(cleaned);
  if (!Number.isFinite(amount) || amount <= 0) return null;
  return Math.round(amount * 100);
}

export function resolveBookingTotalCents(input: {
  fare: string;
  total?: number;
}): number | null {
  if (typeof input.total === "number" && Number.isFinite(input.total)) {
    if (input.total > 0) return Math.round(input.total * 100);
  }
  return parseZarToCents(input.fare);
}

export function calculateDepositCents(
  totalCents: number,
  depositPercent: number = DEFAULT_DEPOSIT_PERCENT
): number {
  if (totalCents <= 0) return 0;
  const percent = Math.min(100, Math.max(1, depositPercent));
  if (percent === 100) return totalCents;
  // Round deposits up to the nearest rand so the balance is never overstated.
  const raw = Math.ceil((totalCents * percent) / 100);
  const rounded = Math.ceil(raw / 100) * 100;
  return Math.min(totalCents, rounded);
}

export function computePaymentAmounts(
  totalCents: number,
  paidCents: number = 0,
  depositPercent: number = DEFAULT_DEPOSIT_PERCENT
): PaymentAmounts {
  const clampedPaid = Math.max(0, Math.min(paidCents, totalCents));
  return {
    totalCents,
    depositCents: calculateDepositCents(totalCents, depositPercent),
    paidCents: clampedPaid,
    balanceCents: Math.max(0, totalCents - clampedPaid),
  };
}

export interface PaymentQuote {
  kind: PaymentKind;
  amountCents: number;
  amounts: PaymentAmounts;
}

/**
 * Returns the exact amount owed for the requested payment kind. A booking
 * that already paid a deposit is only charged the outstanding balance, never
 * the full fare again.
 */
export function quotePayment(
  totalCents: number,
  status: PaymentStatus,
  paidCents: number,
  requestedKind: PaymentKind,
  depositPercent: number = DEFAULT_DEPOSIT_PERCENT
): PaymentQuote {
  const amounts = computePaymentAmounts(totalCents, paidCents, depositPercent);
  if (status === "paid" || amounts.balanceCents <= 0) {
    return { kind: requestedKind, amountCents: 0, amounts };
  }
  if (status === "deposit_paid" || amounts.paidCents > 0) {
    return { kind: "balance", amountCents: amounts.balanceCents, amounts };
  }
  if (requestedKind === "deposit") {
    return {
      kind: "deposit",
      amountCents: amounts.depositCents,
      amounts,
    };
  }
  return { kind: "full", amountCents: totalCents, amounts };
}

export function formatZarCents(cents: number): string {
  const amount = Math.max(0, Math.round(cents)) / 100;
  return `R${amount.toLocaleString("en-ZA", {
    minimumFractionDigits: amount % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

export function paymentStatusAfterSettlement(
  totalCents: number,
  paidCents: number
): Extract<PaymentStatus, "deposit_paid" | "paid"> {
  return paidCents >= totalCents ? "paid" : "deposit_paid";
}

export function isValidPaymentStatus(value: unknown): value is PaymentStatus {
  return (
    value === "unpaid" ||
    value === "pending" ||
    value === "deposit_paid" ||
    value === "paid" ||
    value === "failed" ||
    value === "refunded"
  );
}
