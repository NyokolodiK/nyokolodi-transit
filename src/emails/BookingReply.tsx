import React from "react";
import { Section, Text } from "@react-email/components";
import type { BookingNotification } from "@/lib/notification";
import { bookingWhatsAppLink } from "@/lib/messages";
import { formatPaymentMethod } from "@/lib/payment";
import { SITE } from "@/lib/site";
import { COLORS, FONT_STACK } from "./theme";
import { EmailLayout } from "./components/EmailLayout";
import { DetailsCard } from "./components/DetailsCard";
import { ActionButton } from "./components/ActionButton";
import { Badge } from "./components/Badge";
import {
  formatTripDate,
  formatTripTime,
  pluralise,
} from "./components/format";

interface BookingReplyEmailProps {
  booking: BookingNotification;
  message: string;
}

export default function BookingReplyEmail({
  booking,
  message,
}: BookingReplyEmailProps) {
  const trip = `${booking.pickup} → ${booking.dropoff}`;

  return (
    <EmailLayout
      preview={`Message about your booking ${booking.reference}`}
      eyebrow="Message from Nyokolodi Transit"
      heading="A message about your booking"
      intro={`${trip} · ${formatTripDate(booking.date)} at ${formatTripTime(
        booking.time
      )}`}
    >
      <Badge>{booking.reference}</Badge>

      <Text style={messageText}>{message}</Text>

      <DetailsCard
        items={[
          { label: "Service", value: booking.service },
          { label: "Pickup", value: booking.pickup, wide: true },
          { label: "Drop-off", value: booking.dropoff, wide: true },
          { label: "Date", value: formatTripDate(booking.date) },
          { label: "Time", value: formatTripTime(booking.time) },
          { label: "Vehicle", value: booking.vehicle },
          {
            label: "Passengers",
            value: pluralise(Number(booking.passengers) || 0, "passenger"),
          },
          {
            label: "Luggage",
            value: pluralise(Number(booking.luggage) || 0, "item"),
          },
          { label: "Flight Number", value: booking.flightNumber },
          {
            label: "Payment Method",
            value: formatPaymentMethod(booking.paymentMethod),
          },
        ]}
        footer={{ label: "Booking Fare", value: booking.fare }}
      />

      <Text style={note}>
        Reply directly to this email to reach our bookings team. Please keep
        reference <strong>{booking.reference}</strong> handy for any questions
        about your trip.
      </Text>

      <Section>
        <ActionButton
          href={bookingWhatsAppLink({ reference: booking.reference })}
          label="Message us on WhatsApp"
          background={COLORS.whatsapp}
        />
        <ActionButton
          href={`tel:${SITE.phoneE164}`}
          label={`Call us on ${SITE.phoneDisplay}`}
          background={COLORS.footerBg}
          color={COLORS.brandDark}
        />
      </Section>
    </EmailLayout>
  );
}

const messageText: React.CSSProperties = {
  margin: "0 0 22px",
  padding: "18px 20px",
  backgroundColor: COLORS.bg,
  border: `1px solid ${COLORS.border}`,
  borderRadius: "12px",
  color: COLORS.text,
  fontSize: "14px",
  lineHeight: "1.65",
  whiteSpace: "pre-wrap",
  fontFamily: FONT_STACK,
};

const note: React.CSSProperties = {
  margin: "0 0 22px",
  padding: "14px 16px",
  backgroundColor: COLORS.brandTint,
  borderRadius: "10px",
  color: COLORS.brandDark,
  fontSize: "13px",
  lineHeight: "1.55",
  fontFamily: FONT_STACK,
};
