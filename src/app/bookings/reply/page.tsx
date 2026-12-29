import type { Metadata } from "next";
import Link from "next/link";
import {
  AlertTriangle,
  CalendarDays,
  Mail,
  MapPin,
  ShieldCheck,
} from "lucide-react";
import BookingReplyForm from "@/components/booking/BookingReplyForm";
import { formatTripDate, formatTripTime } from "@/emails/components/format";
import { getBookingByReference, verifyReplyToken } from "@/lib/bookings-store";
import { recordToBookingNotification } from "@/lib/confirm-booking";
import { formatPaymentMethod } from "@/lib/payment";
import {
  buildDefaultReplyMessage,
  buildDefaultReplySubject,
} from "@/lib/reply-booking";
import { SITE } from "@/lib/site";

export const metadata: Metadata = {
  title: `Reply to customer | ${SITE.name}`,
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

interface ReplyPageProps {
  searchParams?: {
    ref?: string | string[];
    token?: string | string[];
  };
}

export default async function BookingReplyPage({
  searchParams,
}: ReplyPageProps) {
  const reference =
    typeof searchParams?.ref === "string" ? searchParams.ref.trim() : "";
  const token =
    typeof searchParams?.token === "string" ? searchParams.token.trim() : "";

  if (!reference || !token || !verifyReplyToken(reference, token)) {
    return (
      <ReplyShell>
        <ErrorCard
          title="Reply link not valid"
          message="This reply link is invalid or incomplete. Open the latest booking notification email and try again."
        />
      </ReplyShell>
    );
  }

  const stored = await getBookingByReference(reference);
  if (!stored.ok) {
    return (
      <ReplyShell>
        <ErrorCard
          title="Could not load booking"
          message="We couldn't load this booking right now. Please try again in a moment."
        />
      </ReplyShell>
    );
  }

  if (!stored.data) {
    return (
      <ReplyShell>
        <ErrorCard
          title="Booking not found"
          message={`We couldn't find booking ${reference}.`}
        />
      </ReplyShell>
    );
  }

  if (!stored.data.customer_email) {
    return (
      <ReplyShell>
        <ErrorCard
          title="No customer email"
          message={`Booking ${reference} does not have a customer email address. Use WhatsApp or phone to reach the customer.`}
        />
      </ReplyShell>
    );
  }

  const booking = recordToBookingNotification(stored.data);

  return (
    <ReplyShell>
      <div className="mb-5">
        <p className="text-xs font-bold uppercase tracking-wider text-[#146C36]">
          Dispatch reply
        </p>
        <h1 className="text-2xl sm:text-3xl font-black text-gray-900 mt-1">
          Reply to {booking.name}
        </h1>
        <p className="text-sm text-gray-600 mt-2">
          Send a branded email about booking{" "}
          <span className="font-bold text-gray-900">{booking.reference}</span>{" "}
          to <span className="font-semibold text-gray-900">{booking.email}</span>
          .
        </p>
      </div>

      <div className="bg-white border border-gray-100 rounded-2xl p-5 sm:p-6 shadow-card mb-5">
        <div className="flex items-center justify-between gap-3 pb-3 border-b border-gray-100">
          <span className="text-xs font-bold uppercase tracking-wider text-gray-500">
            Trip summary
          </span>
          <span className="text-sm font-black text-[#146C36]">
            {booking.reference}
          </span>
        </div>
        <div className="mt-3 grid gap-2 text-sm text-gray-700">
          <div className="flex items-start gap-2">
            <MapPin className="w-4 h-4 mt-0.5 text-[#146C36] flex-shrink-0" />
            <span>
              {booking.pickup} → {booking.dropoff}
            </span>
          </div>
          <div className="flex items-start gap-2">
            <CalendarDays className="w-4 h-4 mt-0.5 text-[#146C36] flex-shrink-0" />
            <span>
              {formatTripDate(booking.date)} at {formatTripTime(booking.time)}
            </span>
          </div>
          <div className="flex items-start gap-2">
            <Mail className="w-4 h-4 mt-0.5 text-[#146C36] flex-shrink-0" />
            <span>
              {booking.vehicle} · {booking.fare} ·{" "}
              {formatPaymentMethod(booking.paymentMethod)}
            </span>
          </div>
        </div>
      </div>

      <BookingReplyForm
        reference={booking.reference}
        token={token}
        defaultSubject={buildDefaultReplySubject(booking)}
        defaultMessage={buildDefaultReplyMessage(booking)}
        customerEmail={booking.email}
      />
    </ReplyShell>
  );
}

function ReplyShell({ children }: { children: React.ReactNode }) {
  return (
    <main className="min-h-screen bg-[#FAFDFB] px-4 py-10 sm:py-16">
      <div className="max-w-2xl mx-auto">
        <Link
          href="/"
          className="inline-flex items-center gap-2 text-sm font-bold text-[#0E4D25] mb-6"
        >
          <ShieldCheck className="w-4 h-4" />
          {SITE.name}
        </Link>
        {children}
      </div>
    </main>
  );
}

function ErrorCard({ title, message }: { title: string; message: string }) {
  return (
    <div className="bg-white border border-gray-100 rounded-2xl p-6 shadow-card">
      <div className="flex items-start gap-3">
        <AlertTriangle className="w-5 h-5 text-amber-600 mt-0.5 flex-shrink-0" />
        <div>
          <h1 className="text-lg font-black text-gray-900">{title}</h1>
          <p className="text-sm text-gray-600 mt-1">{message}</p>
        </div>
      </div>
    </div>
  );
}
