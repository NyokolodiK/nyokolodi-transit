import React from "react";
import { Section, Text } from "@react-email/components";
import type { BookingRecord } from "@/lib/bookings-store";
import type { PortalChangeRequest } from "@/lib/portal/presenter";
import { buildReplyUrl } from "@/lib/reply-booking";
import { COLORS, FONT_STACK } from "./theme";
import { EmailLayout } from "./components/EmailLayout";
import { DetailsCard } from "./components/DetailsCard";
import { ActionButton } from "./components/ActionButton";
import { Badge } from "./components/Badge";
import { formatTripDate, formatTripTime } from "./components/format";

interface PortalChangeRequestEmailProps {
  booking: BookingRecord;
  request: PortalChangeRequest;
}

export default function PortalChangeRequestEmail({
  booking,
  request,
}: PortalChangeRequestEmailProps) {
  const actionLabel =
    request.request_type === "cancel" ? "Cancellation request" : "Reschedule request";
  const replyUrl = buildReplyUrl(booking.reference);
  const route = `${booking.pickup} → ${booking.dropoff}`;

  return (
    <EmailLayout
      preview={`${actionLabel} for ${booking.reference}`}
      eyebrow="Customer Portal"
      heading={actionLabel}
      intro={`${booking.customer_name} submitted a ${request.request_type} request from the customer booking portal. Review it and reply to the customer with the outcome.`}
    >
      <Badge>{booking.reference}</Badge>

      <DetailsCard
        items={[
          { label: "Customer", value: booking.customer_name },
          { label: "Phone", value: booking.customer_phone },
          { label: "Email", value: booking.customer_email },
          { label: "Current trip", value: route, wide: true },
          { label: "Current date", value: formatTripDate(booking.trip_date) },
          { label: "Current time", value: formatTripTime(booking.trip_time) },
          {
            label: "Requested date",
            value: request.requested_date
              ? formatTripDate(request.requested_date)
              : undefined,
          },
          {
            label: "Requested time",
            value: request.requested_time
              ? formatTripTime(request.requested_time)
              : undefined,
          },
        ]}
        footer={{ label: "Current fare", value: booking.fare }}
      />

      {request.reason && (
        <>
          <Text style={sectionLabel}>Customer note</Text>
          <Text style={note}>{request.reason}</Text>
        </>
      )}

      <Section>
        {replyUrl && (
          <ActionButton
            href={replyUrl}
            label="Reply to customer"
            background={COLORS.brandDark}
          />
        )}
        <ActionButton
          href={`https://wa.me/${booking.customer_phone.replace(/\D/g, "")}`}
          label="WhatsApp customer"
          background={COLORS.whatsapp}
        />
      </Section>
    </EmailLayout>
  );
}

const sectionLabel: React.CSSProperties = {
  margin: "4px 0 10px",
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
  backgroundColor: COLORS.footerBg,
  borderRadius: "10px",
  color: COLORS.brandDark,
  fontSize: "13px",
  lineHeight: "1.6",
  whiteSpace: "pre-line",
  fontFamily: FONT_STACK,
};
