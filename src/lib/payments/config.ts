export const DEFAULT_CURRENCY = "ZAR";
export const DEFAULT_DEPOSIT_PERCENT = 30;

export interface PaymentConfig {
  provider: "paystack";
  secretKey: string;
  webhookSecret: string;
  currency: string;
  depositPercent: number;
  siteUrl: string;
}

function parseDepositPercent(value: string | undefined): number {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 1 || parsed > 100) {
    return DEFAULT_DEPOSIT_PERCENT;
  }
  return Math.round(parsed);
}

/**
 * Provider credentials are read at call time so tests and server runtimes can
 * inject their own environment without module-level state.
 */
export function getPaymentConfig(
  env: Record<string, string | undefined> =
    typeof process !== "undefined" ? process.env : {}
): PaymentConfig | null {
  const secretKey = env.PAYSTACK_SECRET_KEY?.trim();
  if (!secretKey) return null;

  return {
    provider: "paystack",
    secretKey,
    webhookSecret: env.PAYSTACK_WEBHOOK_SECRET?.trim() || secretKey,
    currency: env.PAYMENT_CURRENCY?.trim() || DEFAULT_CURRENCY,
    depositPercent: parseDepositPercent(env.PAYMENT_DEPOSIT_PERCENT),
    siteUrl: (
      env.NEXT_PUBLIC_SITE_URL?.trim() || "https://nyokolodi-transit.co.za"
    ).replace(/\/+$/, ""),
  };
}
