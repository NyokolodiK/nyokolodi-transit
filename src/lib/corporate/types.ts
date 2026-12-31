import type { BookingRecord } from "../bookings-store";

export type CorporateRole = "admin" | "booker" | "viewer";
export type CorporateAccountStatus = "active" | "suspended";
export type RecurringFrequency = "daily" | "weekly" | "monthly";
export type RecurringScheduleStatus = "active" | "paused";
export type InvoiceStatus = "draft" | "issued" | "paid";

export interface CorporateAccount {
  id: string;
  name: string;
  registration_number?: string | null;
  vat_number?: string | null;
  billing_email: string;
  billing_phone?: string | null;
  billing_address?: string | null;
  payment_terms_days: number;
  status: CorporateAccountStatus;
  created_at?: string;
}

export interface CorporateMember {
  id: string;
  account_id: string;
  email: string;
  name: string;
  role: CorporateRole;
  invited_at?: string | null;
  accepted_at?: string | null;
  created_at?: string;
}

export interface CorporateSavedRoute {
  id: string;
  account_id: string;
  label: string;
  pickup: string;
  dropoff: string;
  service: string;
  vehicle: string;
  passengers: number;
  luggage: number;
  cost_centre_id?: string | null;
  created_at?: string;
}

export interface CorporateCostCentre {
  id: string;
  account_id: string;
  code: string;
  name: string;
  active: boolean;
  created_at?: string;
}

export interface CorporateRecurringSchedule {
  id: string;
  account_id: string;
  saved_route_id?: string | null;
  cost_centre_id?: string | null;
  label: string;
  pickup: string;
  dropoff: string;
  service: string;
  vehicle: string;
  passengers: number;
  luggage: number;
  pickup_time: string;
  frequency: RecurringFrequency;
  day_of_week?: number | null;
  day_of_month?: number | null;
  starts_on: string;
  ends_on?: string | null;
  status: RecurringScheduleStatus;
  created_by_email?: string | null;
  created_at?: string;
}

export interface StatementLine {
  reference: string;
  tripDate: string;
  tripTime: string;
  service: string;
  pickup: string;
  dropoff: string;
  vehicle: string;
  costCentreId?: string | null;
  costCentreLabel: string;
  amountCents: number;
  status: string;
}

export interface CorporateInvoice {
  id: string;
  account_id: string;
  period: string;
  invoice_number: string;
  status: InvoiceStatus;
  subtotal_cents: number;
  total_cents: number;
  line_items: StatementLine[];
  issued_at: string;
  due_at?: string | null;
  paid_at?: string | null;
  created_at?: string;
}

export interface CorporateBookingRecord extends BookingRecord {
  cost_centre_id?: string;
}

/**
 * Customer-safe projection of a booking for the corporate portal. Deliberately
 * excludes internal pricing mechanics (distance, cost floors, breakdown).
 */
export interface CorporateBookingSummary {
  reference: string;
  status: string;
  paymentMethod: string;
  service: string;
  pickup: string;
  dropoff: string;
  tripDate: string;
  tripTime: string;
  passengers: number;
  luggage: number;
  vehicle: string;
  fare: string;
  flightNumber?: string;
  passengerName: string;
  costCentreId?: string | null;
}

export function toCorporateBookingSummary(
  booking: CorporateBookingRecord
): CorporateBookingSummary {
  return {
    reference: booking.reference,
    status: booking.status,
    paymentMethod: booking.payment_method,
    service: booking.service,
    pickup: booking.pickup,
    dropoff: booking.dropoff,
    tripDate: booking.trip_date,
    tripTime: booking.trip_time,
    passengers: booking.passengers,
    luggage: booking.luggage,
    vehicle: booking.vehicle,
    fare: booking.fare,
    ...(booking.flight_number ? { flightNumber: booking.flight_number } : {}),
    passengerName: booking.customer_name,
    costCentreId: booking.cost_centre_id ?? null,
  };
}

export function canManageAccount(role: CorporateRole): boolean {
  return role === "admin";
}

export function canBook(role: CorporateRole): boolean {
  return role === "admin" || role === "booker";
}
