import { useState } from "react";
import { CheckCircle2, CreditCard, MessageSquare } from "lucide-react";
import { BookingSummary } from "@/lib/booking";
import { formatPaymentMethod } from "@/lib/payment";
import { Button, ButtonLink } from "@/components/ui/Button";

interface BookingConfirmationProps {
  summary: BookingSummary;
  onClose: () => void;
}

type PaymentChoice = "deposit" | "full";

export default function BookingConfirmation({
  summary,
  onClose,
}: BookingConfirmationProps) {
  const [paying, setPaying] = useState<PaymentChoice | null>(null);
  const [paymentError, setPaymentError] = useState("");

  const startOnlinePayment = async (kind: PaymentChoice) => {
    setPaymentError("");
    setPaying(kind);
    try {
      const response = await fetch("/api/payments/initiate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reference: summary.reference, kind }),
      });
      const data = (await response.json().catch(() => ({}))) as {
        authorizationUrl?: string;
        error?: string;
      };
      if (!response.ok || !data.authorizationUrl) {
        setPaymentError(
          data.error || "We couldn't start the online payment. Please try again."
        );
        setPaying(null);
        return;
      }
      window.location.href = data.authorizationUrl;
    } catch {
      setPaymentError(
        "We couldn't reach the payment service. Please try again or use WhatsApp."
      );
      setPaying(null);
    }
  };

  return (
    <div className="text-center py-4">
      <div className="w-16 h-16 rounded-full bg-[#EAF7EE] text-[#146C36] flex items-center justify-center mx-auto mb-4">
        <CheckCircle2 className="w-10 h-10" />
      </div>

      <span className="text-xs font-bold text-[#199A3F] uppercase tracking-wider">
        Booking Request Received
      </span>
      <h3 className="text-2xl font-black text-gray-900 mt-1">
        Thank You, {summary.name}!
      </h3>
      <p className="text-xs sm:text-sm text-gray-600 mt-2 max-w-sm mx-auto">
        Your request has been sent to dispatch. They&apos;ll confirm vehicle
        availability and the final fare before your trip.
      </p>

      <div className="mt-6 bg-[#FAFDFB] border border-emerald-100 rounded-2xl p-4 text-left space-y-2.5 max-w-md mx-auto">
        <div className="flex justify-between items-center pb-2 border-b border-gray-100">
          <span className="text-xs text-gray-500 font-semibold uppercase">
            Booking Reference
          </span>
          <span className="text-sm font-black text-[#146C36]">{summary.reference}</span>
        </div>
        <div className="flex justify-between text-xs">
          <span className="text-gray-500">Pickup:</span>
          <span className="font-semibold text-gray-900">{summary.pickup}</span>
        </div>
        <div className="flex justify-between text-xs">
          <span className="text-gray-500">Destination:</span>
          <span className="font-semibold text-gray-900">{summary.dropoff}</span>
        </div>
        <div className="flex justify-between text-xs">
          <span className="text-gray-500">Time &amp; Date:</span>
          <span className="font-semibold text-gray-900">
            {summary.date || "Today"} @ {summary.time}
          </span>
        </div>
        <div className="flex justify-between text-xs">
          <span className="text-gray-500">Requested Vehicle:</span>
          <span className="font-semibold text-gray-900">{summary.vehicleLabel}</span>
        </div>
        <div className="flex justify-between text-xs">
          <span className="text-gray-500">Payment Method:</span>
          <span className="font-semibold text-gray-900">
            {formatPaymentMethod(summary.paymentMethod)}
          </span>
        </div>
        <div className="flex justify-between text-xs pt-2 border-t border-gray-100">
          <span className="text-gray-500 font-bold">Estimated Total:</span>
          <span className="font-black text-emerald-800 text-sm">{summary.fareDisplay}</span>
        </div>
      </div>

      {summary.paymentMethod === "eft" && (
        <p className="text-xs text-gray-600 mt-3 max-w-md mx-auto">
          Wait for dispatch to confirm availability and the final fare before
          paying by EFT. Use reference{" "}
          <span className="font-semibold text-gray-900">{summary.reference}</span>{" "}
          and send proof of payment on WhatsApp.
        </p>
      )}

      {summary.paymentMethod === "online" && (
        <div className="mt-4 max-w-md mx-auto rounded-2xl border border-emerald-100 bg-[#FAFDFB] p-4">
          <p className="text-xs font-semibold text-gray-800">
            Secure your ride now with card or instant EFT.
          </p>
          <p className="mt-1 text-[11px] leading-relaxed text-gray-500">
            Pay a deposit today and the balance before pickup, or settle the full
            fare. Your booking updates automatically once payment is verified.
          </p>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <Button
              type="button"
              variant="primary"
              className="w-full py-2.5 text-xs"
              isLoading={paying === "deposit"}
              disabled={paying !== null}
              onClick={() => void startOnlinePayment("deposit")}
            >
              <CreditCard className="h-4 w-4" />
              <span>Pay Deposit</span>
            </Button>
            <Button
              type="button"
              variant="secondary"
              className="w-full py-2.5 text-xs"
              isLoading={paying === "full"}
              disabled={paying !== null}
              onClick={() => void startOnlinePayment("full")}
            >
              <span>Pay Full Fare</span>
            </Button>
          </div>
          {paymentError && (
            <p className="mt-2 text-xs font-medium text-red-600">{paymentError}</p>
          )}
        </div>
      )}

      <div className="mt-6 space-y-2.5">
        <ButtonLink
          href={summary.whatsAppLink}
          target="_blank"
          rel="noopener noreferrer"
          data-whatsapp-placement="booking_confirmation"
          variant="whatsapp"
          className="w-full text-sm"
        >
          <MessageSquare className="w-4 h-4" />
          <span>Confirm on WhatsApp</span>
        </ButtonLink>

        <Button
          type="button"
          variant="secondary"
          onClick={onClose}
          className="w-full py-2.5 text-xs"
        >
          Close Window
        </Button>
      </div>
    </div>
  );
}
