export type PaymentMethod = "eft" | "cash" | "online";

export const PAYMENT_METHODS: PaymentMethod[] = ["eft", "cash", "online"];

export const DEFAULT_PAYMENT_METHOD: PaymentMethod = "eft";

export const PAYMENT_LABELS: Record<PaymentMethod, string> = {
  eft: "Bank EFT",
  cash: "Cash on Pickup",
  online: "Pay Online",
};

export interface EftBankDetails {
  bankName: string;
  accountName: string;
  accountNumber: string;
  branchCode: string;
  accountType: string;
}

/**
 * Normalizes arbitrary user/AI input into a supported payment method.
 * Defaults to "eft" when unrecognized or omitted.
 */
export function normalizePaymentMethod(value?: string): PaymentMethod {
  const normalized = (value ?? "").trim().toLowerCase();
  if (normalized === "cash" || normalized.includes("cash")) return "cash";
  if (
    normalized === "online" ||
    normalized.includes("card") ||
    normalized.includes("paystack") ||
    normalized.includes("instant eft")
  ) {
    return "online";
  }
  return "eft";
}

export function formatPaymentMethod(value?: string): string {
  return PAYMENT_LABELS[normalizePaymentMethod(value)];
}

/**
 * Reads EFT bank details from server environment variables.
 * Returns null if the minimum required fields (bankName + accountNumber) are not configured.
 */
export function getEftBankDetails(
  env: Record<string, string | undefined> = process.env
): EftBankDetails | null {
  const bankName = env.EFT_BANK_NAME?.trim() ?? "";
  const accountNumber = env.EFT_ACCOUNT_NUMBER?.trim() ?? "";
  if (!bankName || !accountNumber) return null;

  return {
    bankName,
    accountName: env.EFT_ACCOUNT_NAME?.trim() || "Nyokolodi Transit",
    accountNumber,
    branchCode: env.EFT_BRANCH_CODE?.trim() || "",
    accountType: env.EFT_ACCOUNT_TYPE?.trim() || "Cheque / Business",
  };
}
