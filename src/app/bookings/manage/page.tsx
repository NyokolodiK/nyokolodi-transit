import type { Metadata } from "next";
import BookingPortal from "@/components/portal/BookingPortal";

export const metadata: Metadata = {
  title: "Manage Your Booking | Nyokolodi Transit",
  description:
    "Look up your Nyokolodi Transit booking, check its status, view payment details, request a reschedule or cancellation, and download your invoice.",
  robots: { index: false, follow: false },
};

export default function ManageBookingPage({
  searchParams,
}: {
  searchParams: { reference?: string };
}) {
  return <BookingPortal initialReference={searchParams.reference ?? ""} />;
}
