import { NextResponse } from "next/server";
import { sendCustomerConfirmation } from "@/lib/email";
import {
  buildClientConfirmedWhatsAppUrl,
  processEftConfirmation,
  recordToBookingNotification,
} from "@/lib/confirm-booking";
import { notifyCustomerOnWhatsApp } from "@/lib/whatsapp-notify";

function renderHtml(title: string, body: string, actionUrl?: string) {
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${title} – Nyokolodi Transit</title>
    <style>
      body { font-family: system-ui, -apple-system, sans-serif; background: #FAFDFB; color: #111827; padding: 32px 16px; }
      .card { max-width: 480px; margin: 0 auto; background: #fff; border: 1px solid #d1fae5; border-radius: 16px; padding: 28px; box-shadow: 0 4px 20px rgba(0,0,0,0.05); }
      h1 { font-size: 20px; margin: 0 0 8px; color: #0E4D25; }
      p { font-size: 14px; line-height: 1.5; color: #4B5563; }
      .btn { display: inline-block; margin-top: 16px; background: #25D366; color: #fff; text-decoration: none; font-weight: 700; padding: 12px 20px; border-radius: 10px; font-size: 14px; }
    </style>
  </head>
  <body>
    <div class="card">
      <h1>${title}</h1>
      <p>${body}</p>
      ${actionUrl ? `<a class="btn" href="${actionUrl}">Send WhatsApp Confirmation to Client</a>` : ""}
    </div>
  </body>
</html>`;
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const reference = (searchParams.get("ref") ?? "").trim();
  const token = (searchParams.get("token") ?? "").trim();

  const result = await processEftConfirmation(reference, token, {
    notifyCustomer: async (payload) => {
      await sendCustomerConfirmation(payload);
    },
  });

  if (!result.ok || !result.record) {
    return new NextResponse(
      renderHtml("Confirmation Failed", result.message),
      {
        status: result.status,
        headers: { "Content-Type": "text/html; charset=utf-8" },
      }
    );
  }

  const whatsapp = await notifyCustomerOnWhatsApp(
    recordToBookingNotification(result.record),
    { mode: "template" }
  );
  const waNote = whatsapp?.ok
    ? " A WhatsApp confirmation was also sent to the customer."
    : "";

  const waUrl = buildClientConfirmedWhatsAppUrl(result.record);
  return new NextResponse(
    renderHtml(
      "Trip Confirmed",
      `${result.message} Customer email confirmation has been triggered for ${result.record.customer_name}.${waNote}`,
      waUrl
    ),
    {
      status: 200,
      headers: { "Content-Type": "text/html; charset=utf-8" },
    }
  );
}
