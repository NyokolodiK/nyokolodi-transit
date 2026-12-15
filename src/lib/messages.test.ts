import test from "node:test";
import assert from "node:assert/strict";
import { bookingWhatsAppLink } from "./messages";

test("bookingWhatsAppLink includes payment method when provided", () => {
  const url = bookingWhatsAppLink({
    reference: "NYO-123456",
    name: "Thabo Mokoena",
    phone: "+27820000000",
    service: "Airport Transfer",
    pickup: "Centurion",
    dropoff: "OR Tambo Airport",
    date: "2026-12-20",
    time: "08:00",
    distanceKm: 45,
    vehicle: "Suzuki Dzire (Sedan)",
    passengers: 2,
    luggage: 2,
    fare: "R495",
    paymentMethod: "eft",
  });

  const decoded = decodeURIComponent(url);
  assert.match(decoded, /- Reference: NYO-123456/);
  assert.match(decoded, /- Payment: Bank EFT/);
});

test("bookingWhatsAppLink formats cash payment method", () => {
  const url = bookingWhatsAppLink({
    reference: "NYO-654321",
    name: "Naledi",
    phone: "+27820000001",
    service: "Intercity Transfer",
    pickup: "Pretoria",
    dropoff: "Sandton",
    date: "2026-12-21",
    time: "10:30",
    distanceKm: 55,
    vehicle: "Suzuki Dzire (Sedan)",
    passengers: 1,
    luggage: 1,
    fare: "R605",
    paymentMethod: "cash",
  });

  const decoded = decodeURIComponent(url);
  assert.match(decoded, /- Payment: Cash on Pickup/);
});
