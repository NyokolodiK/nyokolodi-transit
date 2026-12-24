export const CURRENCY = "R";

export function formatZAR(amount: number): string {
  const formatted = amount
    .toLocaleString("en-ZA", {
      minimumFractionDigits: Number.isInteger(amount) ? 0 : 2,
      maximumFractionDigits: 2,
    })
    .replace(",", ".")
    .replace(/\u00a0/g, " ");
  return `${CURRENCY} ${formatted}`;
}
