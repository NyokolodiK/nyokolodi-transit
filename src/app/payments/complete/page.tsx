import Link from "next/link";
import { CheckCircle2, Clock3, MessageSquare } from "lucide-react";
import { getBookingByReference } from "@/lib/bookings-store";
import { buildWhatsAppLink, SITE } from "@/lib/site";

export const dynamic = "force-dynamic";

interface PaymentCompletePageProps {
  searchParams: { reference?: string };
}

export default async function PaymentCompletePage({
  searchParams,
}: PaymentCompletePageProps) {
  const reference = (searchParams.reference ?? "").trim();
  const stored = reference
    ? await getBookingByReference(reference).catch(() => null)
    : null;
  const paymentStatus = stored?.ok
    ? stored.data?.payment_status ?? "unpaid"
    : "unknown";
  const settled = paymentStatus === "paid" || paymentStatus === "deposit_paid";

  return (
    <main className="min-h-screen bg-[#FAFDFB] flex items-center justify-center px-4 py-16">
      <div className="w-full max-w-lg rounded-3xl border border-emerald-100 bg-white p-8 text-center shadow-sm">
        <div
          className={`mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full ${
            settled
              ? "bg-[#EAF7EE] text-[#146C36]"
              : "bg-amber-50 text-amber-600"
          }`}
        >
          {settled ? (
            <CheckCircle2 className="h-9 w-9" />
          ) : (
            <Clock3 className="h-9 w-9" />
          )}
        </div>
        <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#199A3F]">
          Secure Online Payment
        </p>
        <h1 className="mt-2 text-2xl font-black text-gray-900">
          {settled ? "Payment received" : "Confirming your payment"}
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-gray-600">
          {settled
            ? "Thank you. Your payment has been recorded and your booking is being finalised. Keep your reference handy for any questions."
            : "Your payment provider has redirected you back to us. Payment confirmation can take a few seconds to reflect. We will update your booking automatically once it is confirmed."}
        </p>
        {reference && (
          <p className="mt-4 inline-flex rounded-full bg-[#FAFDFB] px-4 py-2 text-sm font-bold text-[#146C36]">
            Reference: {reference}
          </p>
        )}
        <div className="mt-7 flex flex-col gap-2.5">
          <a
            href={buildWhatsAppLink(
              `Hello ${SITE.name}, I'd like to confirm the online payment for booking ${reference || "(reference)"}.`
            )}
            data-whatsapp-placement="payment_complete"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center gap-2 rounded-full bg-[#25D366] px-5 py-3 text-sm font-bold text-white hover:bg-[#1EBE5D]"
          >
            <MessageSquare className="h-4 w-4" />
            Confirm on WhatsApp
          </a>
          <Link
            href="/"
            className="inline-flex items-center justify-center rounded-full border border-gray-200 px-5 py-3 text-sm font-semibold text-gray-700 hover:bg-gray-50"
          >
            Back to home
          </Link>
        </div>
      </div>
    </main>
  );
}
