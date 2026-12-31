import React from "react";
import { Section, Text } from "@react-email/components";
import type { BookingNotification } from "@/lib/notification";
import { bookingWhatsAppLink } from "@/lib/messages";
import {
  formatPaymentMethod,
  getEftBankDetails,
  normalizePaymentMethod,
} from "@/lib/payment";
import { SITE } from "@/lib/site";
import { COLORS, FONT_STACK } from "./theme";
import { EmailLayout } from "./components/EmailLayout";
import { DetailsCard } from "./components/DetailsCard";
import { ActionButton } from "./components/ActionButton";
import { Badge } from "./components/Badge";
import { Steps } from "./components/Steps";
import {
  formatTripDate,
  formatTripTime,
  pluralise,
} from "./components/format";

export default function BookingConfirmationEmail(data: BookingNotification) {
  const trip = `${data.pickup} → ${data.dropoff}`;
  const charterLabel =
    typeof data.hours === "number" ? `${data.hours} hour charter` : undefined;

  const firstName = data.name.split(" ")[0] || data.name;
  const paymentMethod = normalizePaymentMethod(data.paymentMethod);
  const paymentLabel = formatPaymentMethod(paymentMethod);
  const eftDetails = paymentMethod === "eft" ? getEftBankDetails() : null;

  return (
    <EmailLayout
      preview={`We've received your booking ${data.reference}`}
      eyebrow="Booking Request Received"
      heading={`Thank you, ${firstName}!`}
      intro="Your shuttle request has been received. Our dispatch team will check availability and confirm the final fare before your trip."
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
          { label: "Charter Duration", value: charterLabel },
          { label: "Flight Number", value: data.flightNumber },
          { label: "Payment Method", value: paymentLabel },
        ]}
        footer={{ label: "Estimated Fare", value: data.fare }}
      />

      {paymentMethod === "eft" && (
        <>
          <Text style={sectionLabel}>Bank EFT payment details</Text>
          {eftDetails ? (
            <DetailsCard
              items={[
                { label: "Bank", value: eftDetails.bankName },
                { label: "Account Name", value: eftDetails.accountName },
                { label: "Account Number", value: eftDetails.accountNumber },
                { label: "Branch Code", value: eftDetails.branchCode || undefined },
                { label: "Account Type", value: eftDetails.accountType },
                { label: "Payment Reference", value: data.reference },
              ]}
            />
          ) : (
            <Text style={note}>
              Our team will share our Bank EFT details on WhatsApp shortly. Please
              use <strong>{data.reference}</strong> as your payment reference and
              send your Proof of Payment on WhatsApp.
            </Text>
          )}
        </>
      )}

      {paymentMethod === "online" && (
        <>
          <Text style={sectionLabel}>Online payment</Text>
          <Text style={note}>
            You chose to pay online. Use the secure payment options on your
            booking confirmation screen to pay a deposit or the full fare. Your
            booking updates automatically once payment is verified, and your
            confirmation email follows shortly after.
          </Text>
        </>
      )}

      <Text style={sectionLabel}>What happens next</Text>
      <Steps
        items={
          paymentMethod === "eft"
            ? [
                "We review your route, vehicle availability and final fare.",
                `After dispatch confirms, pay via Bank EFT using reference ${data.reference} and send your Proof of Payment on WhatsApp.`,
                "Once payment reflects, your trip is confirmed and driver details are shared before pickup.",
              ]
            : paymentMethod === "online"
              ? [
                  "We review your route and vehicle availability.",
                  "Pay a deposit or the full fare through the secure online checkout.",
                  "Once payment is verified, your trip is confirmed and driver details are shared before pickup.",
                ]
              : [
                  "We review your route, vehicle availability and final fare.",
                  "Dispatch sends you the booking confirmation.",
                  "Pay cash directly to your driver on pickup.",
                ]
        }
      />

      <Text style={note}>
        The fare above is an all-in estimate for your trip. Final pricing is
        confirmed before your trip and may vary with waiting time, extra stops,
        tolls where applicable, or after-hours service.
      </Text>

      <Section>
        <ActionButton
          href={bookingWhatsAppLink({ reference: data.reference })}
          label="Confirm on WhatsApp"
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
  backgroundColor: COLORS.amberTint,
  borderRadius: "10px",
  color: COLORS.amber,
  fontSize: "12.5px",
  lineHeight: "1.55",
  fontFamily: FONT_STACK,
};
