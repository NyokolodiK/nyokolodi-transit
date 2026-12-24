import test from "node:test";
import assert from "node:assert/strict";
import { POSITIONING_DISCOUNT_PERCENT } from "./rates";
import {
  bookingEnquiryWhatsAppLink,
  bookingWhatsAppLink,
  contactWhatsAppLink,
  quoteWhatsAppLink,
  routeWhatsAppLink,
} from "./messages";

test("bookingWhatsAppLink follows up using only the booking reference", () => {
  const text = new URL(bookingWhatsAppLink({ reference: "NYO-123456" }))
    .searchParams.get("text");

  assert.match(text ?? "", /NYO-123456/);
  assert.match(text ?? "", /confirm availability/);
  assert.doesNotMatch(text ?? "", /phone|email|name|pickup|payment/i);
});

test("bookingEnquiryWhatsAppLink pre-fills trip details without customer identifiers", () => {
  const text = new URL(
    bookingEnquiryWhatsAppLink({
      service: "Airport Transfer",
      pickup: "Centurion",
      dropoff: "OR Tambo Airport",
      date: "2026-12-20",
      time: "08:00",
      passengers: 2,
      luggage: 2,
      vehicle: "Sedan",
    })
  ).searchParams.get("text");

  assert.match(text ?? "", /Airport Transfer/);
  assert.match(text ?? "", /Centurion/);
  assert.match(text ?? "", /OR Tambo Airport/);
  assert.match(text ?? "", /Passengers: 2/);
  assert.match(text ?? "", /Source: Website booking form/);
  assert.doesNotMatch(
    text ?? "",
    /-\s*(?:phone|email|name|flight|payment):/i
  );
});

test("bookingEnquiryWhatsAppLink omits unselected trip details", () => {
  const text = new URL(
    bookingEnquiryWhatsAppLink({ service: "Airport Transfer" })
  ).searchParams.get("text");

  assert.match(text ?? "", /Service: Airport Transfer/);
  assert.doesNotMatch(text ?? "", /Pickup:|Destination:|Date:|Time:/);
});

test("quote and contact follow-ups don't put customer details in the link", () => {
  const quoteText = new URL(quoteWhatsAppLink("QT-12345")).searchParams.get(
    "text"
  );
  const contactText = new URL(contactWhatsAppLink()).searchParams.get("text");

  assert.match(quoteText ?? "", /QT-12345/);
  assert.doesNotMatch(quoteText ?? "", /company|contact|phone|email|notes/i);
  assert.match(contactText ?? "", /submitted an enquiry/);
  assert.doesNotMatch(contactText ?? "", /phone|email|message|subject/i);
});

test("routeWhatsAppLink pre-fills route, fare, and SEO slug source", () => {
  const url = routeWhatsAppLink({
    origin: "Centurion",
    destination: "OR Tambo Airport",
    distanceKm: 45,
    deadheadDistanceKm: 0,
    chargeableDistanceKm: 45,
    fareDisplay: "R495",
    slug: "centurion-to-or-tambo-airport",
  });

  const decoded = new URL(url).searchParams.get("text") ?? "";
  assert.match(decoded, /Centurion to OR Tambo Airport \(~45 km\)/);
  assert.match(
    decoded,
    new RegExp(
      `Fare distance: ~45 km, including 0 km from Centurion to pickup \\(${POSITIONING_DISCOUNT_PERCENT}% discounted\\)`
    )
  );
  assert.match(decoded, /from R495/);
  assert.match(decoded, /- Preferred Payment: Bank EFT \/ Cash/);
  assert.match(decoded, /- Source: \/shuttle\/centurion-to-or-tambo-airport/);
});
