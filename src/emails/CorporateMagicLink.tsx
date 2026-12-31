import React from "react";
import { Section, Text } from "@react-email/components";
import { SITE } from "@/lib/site";
import { COLORS, FONT_STACK } from "./theme";
import { EmailLayout } from "./components/EmailLayout";
import { ActionButton } from "./components/ActionButton";

interface CorporateMagicLinkEmailProps {
  name: string;
  accountName: string;
  magicUrl: string;
  expiresMinutes: number;
}

export default function CorporateMagicLinkEmail({
  name,
  accountName,
  magicUrl,
  expiresMinutes,
}: CorporateMagicLinkEmailProps) {
  const firstName = name.split(" ")[0] || name;
  return (
    <EmailLayout
      preview={`Sign in to ${accountName} on Nyokolodi Transit`}
      eyebrow="Corporate Portal"
      heading={`Sign in, ${firstName}`}
      intro={`Use the secure link below to open the ${accountName} corporate travel portal. You can book trips, manage saved routes and view monthly statements.`}
    >
      <Section>
        <ActionButton
          href={magicUrl}
          label="Open corporate portal"
          background={COLORS.brandDark}
        />
      </Section>
      <Text style={note}>
        This link expires in {expiresMinutes} minutes and can only be used for
        your account. If you didn&apos;t request it, you can safely ignore this
        email.
      </Text>
      <Text style={muted}>
        {SITE.name} · {SITE.phoneDisplay} · {SITE.bookingsEmail}
      </Text>
    </EmailLayout>
  );
}

const note: React.CSSProperties = {
  margin: "4px 0 14px",
  padding: "14px 16px",
  backgroundColor: COLORS.brandTint,
  borderRadius: "10px",
  color: COLORS.brandDark,
  fontSize: "13px",
  lineHeight: "1.55",
  fontFamily: FONT_STACK,
};

const muted: React.CSSProperties = {
  margin: "0 0 10px",
  color: COLORS.subtle,
  fontSize: "12px",
  lineHeight: "1.6",
  fontFamily: FONT_STACK,
};
