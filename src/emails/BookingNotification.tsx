import React from "react";
import { Section, Text } from "@react-email/components";
import type { BookingNotification } from "@/lib/notification";
import { buildConfirmUrl } from "@/lib/confirm-booking";
import { buildReplyUrl } from "@/lib/reply-booking";
import { formatPaymentMethod, normalizePaymentMethod } from "@/lib/payment";
import { COLORS, FONT_STACK } from "./theme";
import { EmailLayout } from "./components/EmailLayout";
import { DetailsCard } from "./components/DetailsCard";
import { BookingPricingBreakdown } from "./components/BookingPricingBreakdown";
import { ActionButton } from "./components/ActionButton";
import { Badge } from "./components/Badge";
import {
  formatTripDate,
  formatTripTime,
  pluralise,
  toWhatsAppNumber,
} from "./components/format";

export default function BookingNotificationEmail(data: BookingNotification) {
  const trip = `${data.pickup} → ${data.dropoff}`;
  const distanceLabel =
    typeof data.hours === "number"
      ? `${data.hours} hour charter`
      : typeof data.tripDistanceKm === "number" && data.tripDistanceKm > 0
        ? `${data.tripDistanceKm} km trip${
            typeof data.approachDistanceKm === "number" &&
            data.approachDistanceKm > 0
              ? ` + ${data.approachDistanceKm} km approach from Centurion`
              : ""
          }`
        : typeof data.distanceKm === "number"
          ? `${data.distanceKm} km`
          : undefined;

  const customerWhatsApp = `https://wa.me/${toWhatsAppNumber(data.phone)}`;
  const paymentMethod = normalizePaymentMethod(data.paymentMethod);
  const confirmUrl =
    paymentMethod !== "online" ? buildConfirmUrl(data.reference) : null;
  const replyUrl = buildReplyUrl(data.reference);

  return (
    <EmailLayout
      preview={`New booking ${data.reference}: ${trip}`}
      eyebrow="New Booking Request"
      heading={trip}
      intro="A new booking was submitted through the website. Reply to this email to reach the customer directly, or use the Reply to customer button to send a branded reply."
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
          { label: "Passengers", value: pluralise(Number(data.passengers) || 0, "passenger") },
          { label: "Luggage", value: pluralise(Number(data.luggage) || 0, "item") },
          { label: "Distance Used for Estimate", value: distanceLabel },
          { label: "Flight Number", value: data.flightNumber },
          { label: "Payment Method", value: formatPaymentMethod(data.paymentMethod) },
        ]}
        footer={{ label: "Estimated Fare", value: data.fare }}
      />

      <BookingPricingBreakdown data={data} />

      {data.breakdown && (
        <>
          <Text style={sectionLabel}>Internal pricing breakdown</Text>
          <Text style={breakdownText}>{data.breakdown}</Text>
        </>
      )}

      <Text style={sectionLabel}>Customer contact</Text>
      <DetailsCard
        items={[
          { label: "Name", value: data.name },
          { label: "Phone", value: data.phone },
          { label: "Email", value: data.email },
        ]}
      />

      <Section>
        {confirmUrl && (
          <ActionButton
            href={confirmUrl}
            label={
              paymentMethod === "eft"
                ? "Confirm EFT Payment Received"
                : "Confirm Payment Received"
            }
            background={COLORS.brand}
          />
        )}
        <ActionButton
          href={
            replyUrl ??
            `mailto:${data.email}?subject=${encodeURIComponent(
              `Your booking ${data.reference} – ${trip}`
            )}`
          }
          label="Reply to customer"
          background={COLORS.brandDark}
        />
        <ActionButton
          href={customerWhatsApp}
          label="WhatsApp customer"
          background={COLORS.whatsapp}
        />
        <ActionButton
          href={`tel:${data.phone.replace(/\s+/g, "")}`}
          label="Call customer"
          background={COLORS.footerBg}
          color={COLORS.brandDark}
        />
      </Section>
    </EmailLayout>
  );
}

const sectionLabel: React.CSSProperties = {
  margin: "0 0 10px",
  color: COLORS.subtle,
  fontSize: "12px",
  fontWeight: 700,
  letterSpacing: "0.08em",
  textTransform: "uppercase",
  fontFamily: FONT_STACK,
};

const breakdownText: React.CSSProperties = {
  margin: "0 0 22px",
  padding: "14px 16px",
  backgroundColor: COLORS.footerBg,
  borderRadius: "10px",
  color: COLORS.brandDark,
  fontSize: "12.5px",
  lineHeight: "1.6",
  whiteSpace: "pre-line",
  fontFamily: FONT_STACK,
};
