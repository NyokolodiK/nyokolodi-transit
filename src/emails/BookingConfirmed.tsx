import React from "react";
import { Section, Text } from "@react-email/components";
import type { BookingNotification } from "@/lib/notification";
import { bookingWhatsAppLink } from "@/lib/messages";
import { formatPaymentMethod } from "@/lib/payment";
import { SITE } from "@/lib/site";
import { COLORS, FONT_STACK } from "./theme";
import { EmailLayout } from "./components/EmailLayout";
import { DetailsCard } from "./components/DetailsCard";
import { BookingPricingBreakdown } from "./components/BookingPricingBreakdown";
import { ActionButton } from "./components/ActionButton";
import { Badge } from "./components/Badge";
import { Steps } from "./components/Steps";
import {
  formatTripDate,
  formatTripTime,
  pluralise,
} from "./components/format";

export default function BookingConfirmedEmail(data: BookingNotification) {
  const trip = `${data.pickup} → ${data.dropoff}`;
  const charterLabel =
    typeof data.hours === "number" ? `${data.hours} hour charter` : undefined;
  const firstName = data.name.split(" ")[0] || data.name;

  return (
    <EmailLayout
      preview={`Booking ${data.reference} confirmed — ${trip}`}
      eyebrow="Booking Confirmed"
      heading={`You're confirmed, ${firstName}!`}
      intro="Your payment has been received and your trip is confirmed. We'll share your driver and pickup details before your journey."
    >
      <Badge>{data.reference}</Badge>

      <DetailsCard
        items={[
          { label: "Service", value: data.service },
          { label: "Pickup", value: data.pickup, wide: true },
          { label: "Drop-off", value: data.dropoff, wide: true },
          { label: "Date", value: formatTripDate(data.date) },
          { label: "Time", value: formatTripTime(data.time) },
          { label: "Vehicle", value: data.vehicle },
          {
            label: "Passengers",
            value: pluralise(Number(data.passengers) || 0, "passenger"),
          },
          {
            label: "Luggage",
            value: pluralise(Number(data.luggage) || 0, "item"),
          },
          { label: "Charter Duration", value: charterLabel },
          { label: "Flight Number", value: data.flightNumber },
          {
            label: "Payment Method",
            value: formatPaymentMethod(data.paymentMethod),
          },
        ]}
        footer={{ label: "Confirmed Fare", value: data.fare }}
      />

      <BookingPricingBreakdown data={data} />

      <Text style={note}>
        Your seat is reserved and your fare is confirmed. Keep reference{" "}
        <strong>{data.reference}</strong> handy for any questions about your
        trip.
      </Text>

      <Text style={sectionLabel}>What happens next</Text>
      <Steps
        items={[
          "We'll share your driver and vehicle details before pickup.",
          "Your chauffeur will monitor traffic and flight timing where relevant.",
          `Need to change your plans? Message us on WhatsApp with reference ${data.reference}.`,
        ]}
      />

      <Section>
        <ActionButton
          href={bookingWhatsAppLink({ reference: data.reference })}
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

const sectionLabel: React.CSSProperties = {
  margin: "4px 0 12px",
  color: COLORS.subtle,
  fontSize: "12px",
  fontWeight: 700,
  letterSpacing: "0.08em",
  textTransform: "uppercase",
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
