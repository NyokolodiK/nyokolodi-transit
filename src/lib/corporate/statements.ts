import type {
  CorporateAccount,
  CorporateBookingRecord,
  CorporateCostCentre,
  CorporateInvoice,
  StatementLine,
} from "./types";

export interface CorporateStatement {
  accountId: string;
  accountName: string;
  period: string;
  periodLabel: string;
  periodStart: string;
  periodEnd: string;
  lines: StatementLine[];
  subtotalCents: number;
  totalCents: number;
  costCentreBreakdown: Array<{
    costCentreId: string | null;
    code: string;
    name: string;
    lineCount: number;
    totalCents: number;
  }>;
  generatedAt: string;
}

export function periodBounds(period: string): {
  start: string;
  end: string;
} {
  const [yearText, monthText] = period.split("-");
  const year = Number(yearText);
  const month = Number(monthText);
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return {
    start: `${yearText}-${monthText}-01`,
    end: `${yearText}-${monthText}-${String(lastDay).padStart(2, "0")}`,
  };
}

export function periodLabel(period: string): string {
  const [yearText, monthText] = period.split("-");
  const date = new Date(Date.UTC(Number(yearText), Number(monthText) - 1, 1));
  return date.toLocaleString("en-ZA", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

/**
 * Parses customer-facing fare strings ("R 590", "R3,460.00") into cents.
 * Falls back to the stored numeric pricing total when the display is a
 * manual-confirmation message or otherwise unparseable.
 */
export function bookingAmountCents(
  booking: Pick<CorporateBookingRecord, "fare" | "pricing_breakdown">
): number {
  const total = booking.pricing_breakdown?.total;
  if (typeof total === "number" && Number.isFinite(total) && total > 0) {
    return Math.round(total * 100);
  }
  const cleaned = (booking.fare ?? "")
    .replace(/[Rr]/g, "")
    .replace(/[\s\u00a0]/g, "")
    .replace(/,/g, "");
  const match = cleaned.match(/^(\d+)(?:\.(\d{1,2}))?$/);
  if (!match) return 0;
  const rands = Number(match[1]);
  const cents = Number((match[2] ?? "").padEnd(2, "0"));
  if (!Number.isFinite(rands) || !Number.isFinite(cents)) return 0;
  return rands * 100 + cents;
}

export function formatCents(cents: number): string {
  const value = (cents / 100).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return `R ${value}`;
}

export function buildInvoiceNumber(accountId: string, period: string): string {
  const suffix = accountId.replace(/[^a-zA-Z0-9]/g, "").slice(0, 6).toUpperCase() || "CORP";
  return `INV-${period.replace("-", "")}-${suffix}`;
}

export function buildStatement(input: {
  account: CorporateAccount;
  bookings: CorporateBookingRecord[];
  costCentres: CorporateCostCentre[];
  period: string;
  generatedAt?: Date;
}): CorporateStatement {
  const { account, bookings, costCentres, period } = input;
  const bounds = periodBounds(period);
  const generatedAt = input.generatedAt ?? new Date();
  const costCentreMap = new Map(costCentres.map((cc) => [cc.id, cc]));

  const lines: StatementLine[] = bookings
    .filter(
      (booking) =>
        booking.status !== "cancelled" &&
        booking.corporate_account_id === account.id &&
        typeof booking.trip_date === "string" &&
        booking.trip_date.startsWith(`${period}-`)
    )
    .map((booking) => {
      const costCentre = booking.cost_centre_id
        ? costCentreMap.get(booking.cost_centre_id)
        : undefined;
      return {
        reference: booking.reference,
        tripDate: booking.trip_date,
        tripTime: booking.trip_time,
        service: booking.service,
        pickup: booking.pickup,
        dropoff: booking.dropoff,
        vehicle: booking.vehicle,
        costCentreId: booking.cost_centre_id ?? null,
        costCentreLabel: costCentre
          ? `${costCentre.code} — ${costCentre.name}`
          : "Unassigned",
        amountCents: bookingAmountCents(booking),
        status: booking.status,
      };
    })
    .sort((a, b) =>
      a.tripDate === b.tripDate
        ? a.tripTime.localeCompare(b.tripTime) ||
          a.reference.localeCompare(b.reference)
        : a.tripDate.localeCompare(b.tripDate)
    );

  const subtotalCents = lines.reduce((sum, line) => sum + line.amountCents, 0);
  const breakdownMap = new Map<
    string,
    { costCentreId: string | null; code: string; name: string; lineCount: number; totalCents: number }
  >();
  for (const line of lines) {
    const key = line.costCentreId ?? "unassigned";
    const existing = breakdownMap.get(key) ?? {
      costCentreId: line.costCentreId ?? null,
      code: line.costCentreId ? (costCentreMap.get(line.costCentreId)?.code ?? "—") : "—",
      name: line.costCentreId
        ? (costCentreMap.get(line.costCentreId)?.name ?? "Unknown cost centre")
        : "Unassigned",
      lineCount: 0,
      totalCents: 0,
    };
    existing.lineCount += 1;
    existing.totalCents += line.amountCents;
    breakdownMap.set(key, existing);
  }

  return {
    accountId: account.id,
    accountName: account.name,
    period,
    periodLabel: periodLabel(period),
    periodStart: bounds.start,
    periodEnd: bounds.end,
    lines,
    subtotalCents,
    totalCents: subtotalCents,
    costCentreBreakdown: Array.from(breakdownMap.values()).sort((a, b) =>
      a.code.localeCompare(b.code)
    ),
    generatedAt: generatedAt.toISOString(),
  };
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatDateLabel(value?: string | null): string {
  if (!value) return "—";
  const date = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString("en-ZA", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

/**
 * Printable monthly statement / tax-style invoice using customer-safe fields
 * only (single all-in fare per trip, no internal pricing mechanics).
 */
export function buildStatementHtml(input: {
  account: CorporateAccount;
  statement: CorporateStatement;
  invoice?: CorporateInvoice | null;
}): string {
  const { account, statement, invoice } = input;
  const documentTitle = invoice ? "Tax Invoice" : "Monthly Statement";
  const documentNumber = invoice?.invoice_number ?? `STMT-${statement.period.replace("-", "")}`;
  const rows = statement.lines
    .map(
      (line) => `<tr>
        <td>${escapeHtml(formatDateLabel(line.tripDate))}<br/><span class="muted">${escapeHtml(line.tripTime)}</span></td>
        <td><strong>${escapeHtml(line.reference)}</strong><br/><span class="muted">${escapeHtml(line.service)} · ${escapeHtml(line.vehicle)}</span></td>
        <td>${escapeHtml(line.pickup)} → ${escapeHtml(line.dropoff)}</td>
        <td>${escapeHtml(line.costCentreLabel)}</td>
        <td class="amount">${escapeHtml(formatCents(line.amountCents))}</td>
      </tr>`
    )
    .join("");

  const costCentreRows = statement.costCentreBreakdown
    .map(
      (row) =>
        `<tr><td>${escapeHtml(row.code)} — ${escapeHtml(row.name)}</td><td class="amount">${row.lineCount}</td><td class="amount">${escapeHtml(formatCents(row.totalCents))}</td></tr>`
    )
    .join("");

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${escapeHtml(documentTitle)} ${escapeHtml(documentNumber)} – Nyokolodi Transit</title>
<style>
  * { box-sizing: border-box; }
  body { margin: 0; padding: 32px 16px; font-family: system-ui, -apple-system, "Segoe UI", sans-serif; color: #111827; background: #f6fbf8; }
  .sheet { max-width: 960px; margin: 0 auto; background: #fff; border: 1px solid #d1fae5; border-radius: 18px; padding: 36px; }
  .top { display: flex; justify-content: space-between; gap: 24px; align-items: flex-start; border-bottom: 2px solid #146C36; padding-bottom: 20px; }
  .brand { font-size: 22px; font-weight: 900; color: #0E4D25; letter-spacing: -0.02em; }
  .muted { color: #6b7280; font-size: 12px; line-height: 1.6; }
  h1 { font-size: 18px; margin: 0 0 4px; text-transform: uppercase; letter-spacing: 0.1em; color: #146C36; }
  h2 { font-size: 13px; text-transform: uppercase; letter-spacing: 0.08em; color: #146C36; margin: 26px 0 8px; }
  .grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 20px; margin: 24px 0; }
  .label { font-size: 10px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.12em; color: #6b7280; margin-bottom: 6px; }
  .value { font-size: 14px; font-weight: 600; line-height: 1.5; }
  table { width: 100%; border-collapse: collapse; margin-top: 8px; }
  th, td { text-align: left; padding: 12px 10px; border-bottom: 1px solid #e5e7eb; font-size: 12.5px; vertical-align: top; }
  th { background: #f0fdf4; color: #146C36; font-size: 10.5px; text-transform: uppercase; letter-spacing: 0.08em; }
  td.amount, th.amount { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
  .totals { display: flex; justify-content: flex-end; margin-top: 18px; }
  .totals .box { min-width: 280px; }
  .totals .row { display: flex; justify-content: space-between; gap: 24px; padding: 6px 0; font-size: 13px; }
  .totals .grand { border-top: 2px solid #146C36; margin-top: 6px; padding-top: 10px; font-size: 18px; font-weight: 900; color: #0E4D25; }
  .note { margin-top: 28px; padding: 14px 16px; background: #f0fdf4; border-radius: 10px; color: #146C36; font-size: 12px; line-height: 1.6; }
  .actions { max-width: 960px; margin: 18px auto 0; text-align: right; }
  button { background: #146C36; color: #fff; border: 0; border-radius: 999px; padding: 12px 22px; font-weight: 700; cursor: pointer; }
  @media print { body { background: #fff; padding: 0; } .sheet { border: 0; border-radius: 0; } .actions { display: none; } }
</style>
</head>
<body>
  <div class="sheet">
    <div class="top">
      <div>
        <div class="brand">Nyokolodi Transit</div>
        <div class="muted">Lenchen Ave, Rooihuiskraal North<br/>Centurion, 0157, Gauteng<br/>+27 (0)64 555 4869 · bookings@nyokolodi-transit.co.za${account.vat_number ? `<br/>VAT: ${escapeHtml(account.vat_number)}` : ""}</div>
      </div>
      <div style="text-align:right">
        <h1>${escapeHtml(documentTitle)}</h1>
        <div class="value">${escapeHtml(documentNumber)}</div>
        <div class="muted">${escapeHtml(statement.periodLabel)}<br/>${invoice ? `Issued ${escapeHtml(formatDateLabel(invoice.issued_at.slice(0, 10)))}${invoice.due_at ? ` · Due ${escapeHtml(formatDateLabel(invoice.due_at.slice(0, 10)))}` : ""}` : `Generated ${escapeHtml(formatDateLabel(statement.generatedAt.slice(0, 10)))}`}</div>
      </div>
    </div>

    <div class="grid">
      <div>
        <div class="label">Billed to</div>
        <div class="value">${escapeHtml(account.name)}<br/><span class="muted">${escapeHtml(account.billing_email)}${account.billing_phone ? ` · ${escapeHtml(account.billing_phone)}` : ""}${account.billing_address ? `<br/>${escapeHtml(account.billing_address)}` : ""}${account.registration_number ? `<br/>Reg: ${escapeHtml(account.registration_number)}` : ""}</span></div>
      </div>
      <div>
        <div class="label">Statement period</div>
        <div class="value">${escapeHtml(formatDateLabel(statement.periodStart))} – ${escapeHtml(formatDateLabel(statement.periodEnd))}<br/><span class="muted">${statement.lines.length} trip${statement.lines.length === 1 ? "" : "s"} · Payment terms ${account.payment_terms_days} days</span></div>
      </div>
    </div>

    <h2>Trips</h2>
    <table>
      <thead>
        <tr><th>Date</th><th>Reference</th><th>Route</th><th>Cost centre</th><th class="amount">Fare</th></tr>
      </thead>
      <tbody>
        ${rows || `<tr><td colspan="5" class="muted">No billable trips in this period.</td></tr>`}
      </tbody>
    </table>

    <div class="totals">
      <div class="box">
        <div class="row"><span>Subtotal</span><span>${escapeHtml(formatCents(statement.subtotalCents))}</span></div>
        <div class="row"><span>Trips</span><span>${statement.lines.length}</span></div>
        <div class="row grand"><span>Total due</span><span>${escapeHtml(formatCents(statement.totalCents))}</span></div>
      </div>
    </div>

    ${
      statement.costCentreBreakdown.length > 0
        ? `<h2>Cost centre summary</h2>
    <table>
      <thead><tr><th>Cost centre</th><th class="amount">Trips</th><th class="amount">Total</th></tr></thead>
      <tbody>${costCentreRows}</tbody>
    </table>`
        : ""
    }

    <div class="note"><strong>Payment:</strong> Please settle by EFT using <strong>${escapeHtml(documentNumber)}</strong> as your payment reference. Fares reflect the agreed all-in rate for each trip; parking and optional extras are not included.${invoice ? ` Invoice status: ${escapeHtml(invoice.status)}.` : ""}</div>
  </div>
  <div class="actions"><button onclick="window.print()">Print / Save as PDF</button></div>
</body>
</html>`;
}
