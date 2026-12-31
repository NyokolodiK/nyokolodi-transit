import type { BookingRecord, BookingStatus } from "../bookings-store";
import { formatPaymentMethod, getEftBankDetails, normalizePaymentMethod } from "../payment";
import { formatZAR } from "../pricing";

export interface PortalChangeRequest {
  id?: string;
  booking_reference: string;
  request_type: "reschedule" | "cancel";
  requested_date?: string | null;
  requested_time?: string | null;
  reason?: string | null;
  status: "pending" | "approved" | "declined" | "withdrawn";
  created_at?: string;
}

export interface PortalBookingView {
  reference: string;
  status: BookingStatus;
  statusLabel: string;
  statusMessage: string;
  service: string;
  pickup: string;
  dropoff: string;
  tripDate: string;
  tripTime: string;
  passengers: number;
  luggage: number;
  vehicle: string;
  flightNumber?: string;
  fare: string;
  paymentMethod: string;
  paymentLabel: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  createdAt?: string;
  paymentInstructions: {
    kind: "eft" | "cash" | "other";
    headline: string;
    message: string;
    bankDetails?: {
      bankName: string;
      accountName: string;
      accountNumber: string;
      branchCode: string;
      accountType: string;
      reference: string;
    };
  };
  canModify: boolean;
}

const STATUS_COPY: Record<
  BookingStatus,
  { label: string; message: string }
> = {
  awaiting_dispatch: {
    label: "Awaiting confirmation",
    message:
      "Our dispatch team is checking vehicle availability and confirming your trip details.",
  },
  awaiting_eft: {
    label: "Awaiting payment",
    message:
      "Your trip is reserved. Complete the EFT payment using the reference below and send proof of payment on WhatsApp.",
  },
  confirmed_cash: {
    label: "Confirmed",
    message:
      "Your ride is confirmed. Please pay the fare in cash directly to your driver on pickup.",
  },
  confirmed_paid: {
    label: "Confirmed",
    message:
      "Payment received and your ride is confirmed. We will share driver details before pickup.",
  },
  cancelled: {
    label: "Cancelled",
    message: "This booking has been cancelled. Contact dispatch if you need a new trip.",
  },
};

export function toPortalBookingView(
  record: BookingRecord,
  env: Record<string, string | undefined> =
    typeof process !== "undefined" ? process.env : {}
): PortalBookingView {
  const paymentMethod = normalizePaymentMethod(record.payment_method);
  const statusCopy = STATUS_COPY[record.status] ?? STATUS_COPY.awaiting_dispatch;
  const eftDetails =
    paymentMethod === "eft" ? getEftBankDetails(env) : null;

  let paymentInstructions: PortalBookingView["paymentInstructions"];
  if (paymentMethod === "eft") {
    paymentInstructions = eftDetails
      ? {
          kind: "eft",
          headline: "Bank EFT payment details",
          message:
            "Use your booking reference as the payment reference and send proof of payment on WhatsApp.",
          bankDetails: {
            bankName: eftDetails.bankName,
            accountName: eftDetails.accountName,
            accountNumber: eftDetails.accountNumber,
            branchCode: eftDetails.branchCode,
            accountType: eftDetails.accountType,
            reference: record.reference,
          },
        }
      : {
          kind: "eft",
          headline: "Bank EFT payment",
          message:
            "Our team will share bank details on WhatsApp. Use your booking reference as the payment reference and send proof of payment.",
        };
  } else if (paymentMethod === "cash") {
    paymentInstructions = {
      kind: "cash",
      headline: "Cash on pickup",
      message:
        "Pay the fare directly to your driver on pickup. Please have the exact amount ready where possible.",
    };
  } else {
    paymentInstructions = {
      kind: "other",
      headline: "Payment details",
      message: "Our team will confirm payment details with you.",
    };
  }

  return {
    reference: record.reference,
    status: record.status,
    statusLabel: statusCopy.label,
    statusMessage: statusCopy.message,
    service: record.service,
    pickup: record.pickup,
    dropoff: record.dropoff,
    tripDate: record.trip_date,
    tripTime: record.trip_time,
    passengers: record.passengers,
    luggage: record.luggage,
    vehicle: record.vehicle,
    flightNumber: record.flight_number || undefined,
    fare: record.fare,
    paymentMethod,
    paymentLabel: formatPaymentMethod(record.payment_method),
    customerName: record.customer_name,
    customerEmail: record.customer_email,
    customerPhone: record.customer_phone,
    createdAt: record.created_at,
    paymentInstructions,
    canModify: record.status !== "cancelled",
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

function invoiceFareValue(record: BookingRecord): string {
  const total = record.pricing_breakdown?.total;
  if (typeof total === "number" && Number.isFinite(total) && total > 0) {
    return formatZAR(total);
  }
  return record.fare;
}

function invoicePaymentState(record: BookingRecord): string {
  switch (record.status) {
    case "confirmed_paid":
      return "Paid in full";
    case "confirmed_cash":
      return "Payable in cash on pickup";
    case "awaiting_eft":
      return "Payment due via Bank EFT";
    case "cancelled":
      return "Cancelled";
    default:
      return "Awaiting dispatch confirmation";
  }
}

/**
 * Printable invoice/statement for a single booking. It intentionally uses
 * only customer-safe fields (single all-in fare, never internal breakdown).
 */
export function buildInvoiceHtml(
  record: BookingRecord,
  options: { now?: Date } = {}
): string {
  const issued =
    record.created_at && !Number.isNaN(Date.parse(record.created_at))
      ? new Date(record.created_at)
      : options.now ?? new Date();
  const issuedLabel = issued.toLocaleDateString("en-ZA", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
  const fare = invoiceFareValue(record);
  const paymentState = invoicePaymentState(record);
  const route = `${record.pickup} → ${record.dropoff}`;

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Invoice ${escapeHtml(record.reference)} – Nyokolodi Transit</title>
<style>
  * { box-sizing: border-box; }
  body { margin: 0; padding: 32px 16px; font-family: system-ui, -apple-system, "Segoe UI", sans-serif; color: #111827; background: #f6fbf8; }
  .sheet { max-width: 760px; margin: 0 auto; background: #fff; border: 1px solid #d1fae5; border-radius: 18px; padding: 36px; }
  .top { display: flex; justify-content: space-between; gap: 24px; align-items: flex-start; border-bottom: 2px solid #146C36; padding-bottom: 20px; }
  .brand { font-size: 22px; font-weight: 900; color: #0E4D25; letter-spacing: -0.02em; }
  .muted { color: #6b7280; font-size: 12px; line-height: 1.6; }
  h1 { font-size: 18px; margin: 0 0 4px; text-transform: uppercase; letter-spacing: 0.1em; color: #146C36; }
  .grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 20px; margin: 24px 0; }
  .label { font-size: 10px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.12em; color: #6b7280; margin-bottom: 6px; }
  .value { font-size: 14px; font-weight: 600; line-height: 1.5; }
  table { width: 100%; border-collapse: collapse; margin-top: 8px; }
  th, td { text-align: left; padding: 14px 12px; border-bottom: 1px solid #e5e7eb; font-size: 13px; }
  th { background: #f0fdf4; color: #146C36; font-size: 11px; text-transform: uppercase; letter-spacing: 0.08em; }
  td.amount, th.amount { text-align: right; font-variant-numeric: tabular-nums; }
  .total { display: flex; justify-content: flex-end; gap: 24px; margin-top: 18px; font-size: 15px; }
  .total strong { font-size: 20px; color: #0E4D25; }
  .note { margin-top: 28px; padding: 14px 16px; background: #f0fdf4; border-radius: 10px; color: #146C36; font-size: 12px; line-height: 1.6; }
  .actions { max-width: 760px; margin: 18px auto 0; text-align: right; }
  button { background: #146C36; color: #fff; border: 0; border-radius: 999px; padding: 12px 22px; font-weight: 700; cursor: pointer; }
  @media print { body { background: #fff; padding: 0; } .sheet { border: 0; border-radius: 0; } .actions { display: none; } }
</style>
</head>
<body>
  <div class="sheet">
    <div class="top">
      <div>
        <div class="brand">Nyokolodi Transit</div>
        <div class="muted">Lenchen Ave, Rooihuiskraal North<br/>Centurion, 0157, Gauteng<br/>+27 (0)64 555 4869 · bookings@nyokolodi-transit.co.za</div>
      </div>
      <div style="text-align:right">
        <h1>Invoice</h1>
        <div class="value">${escapeHtml(record.reference)}</div>
        <div class="muted">Issued ${escapeHtml(issuedLabel)}</div>
      </div>
    </div>

    <div class="grid">
      <div>
        <div class="label">Billed to</div>
        <div class="value">${escapeHtml(record.customer_name)}<br/><span class="muted">${escapeHtml(record.customer_email || "")}${record.customer_email ? "<br/>" : ""}${escapeHtml(record.customer_phone)}</span></div>
      </div>
      <div>
        <div class="label">Trip</div>
        <div class="value">${escapeHtml(route)}<br/><span class="muted">${escapeHtml(record.trip_date || "Date to confirm")} at ${escapeHtml(record.trip_time)} · ${escapeHtml(record.vehicle)} · ${record.passengers} passenger${record.passengers === 1 ? "" : "s"}</span></div>
      </div>
    </div>

    <table>
      <thead>
        <tr><th>Description</th><th class="amount">Amount</th></tr>
      </thead>
      <tbody>
        <tr>
          <td>${escapeHtml(record.service)} — ${escapeHtml(record.pickup)} to ${escapeHtml(record.dropoff)}<br/><span class="muted">Payment method: ${escapeHtml(formatPaymentMethod(record.payment_method))}</span></td>
          <td class="amount">${escapeHtml(fare)}</td>
        </tr>
      </tbody>
    </table>

    <div class="total"><span>All-in fare</span><strong>${escapeHtml(fare)}</strong></div>
    <div class="note"><strong>Payment status:</strong> ${escapeHtml(paymentState)}. This invoice reflects the all-in fare for your trip. Parking and optional extras are not included.</div>
  </div>
  <div class="actions"><button onclick="window.print()">Print / Save as PDF</button></div>
</body>
</html>`;
}
