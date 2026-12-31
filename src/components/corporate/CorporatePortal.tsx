"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  Building2,
  CalendarClock,
  CreditCard,
  LogOut,
  MapPin,
  Plus,
  Receipt,
  Route as RouteIcon,
  Trash2,
  Users,
} from "lucide-react";
import { formatCents } from "@/lib/corporate/statements";
import type { CorporateStatement } from "@/lib/corporate/statements";
import type {
  CorporateAccount,
  CorporateBookingSummary,
  CorporateCostCentre,
  CorporateInvoice,
  CorporateMember,
  CorporateRecurringSchedule,
  CorporateRole,
  CorporateSavedRoute,
} from "@/lib/corporate/types";

interface DashboardData {
  account: CorporateAccount;
  member: CorporateMember;
  members: CorporateMember[];
  savedRoutes: CorporateSavedRoute[];
  costCentres: CorporateCostCentre[];
  recurringSchedules: CorporateRecurringSchedule[];
  recentBookings: CorporateBookingSummary[];
  invoices: CorporateInvoice[];
}

type Tab =
  | "book"
  | "routes"
  | "schedules"
  | "cost-centres"
  | "team"
  | "statements";

type Notice = { type: "success" | "error"; text: string } | null;

const INPUT =
  "w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm text-gray-900 outline-none focus:border-[#146C36] focus:ring-2 focus:ring-[#146C36]/20";
const LABEL =
  "block text-[11px] font-bold uppercase tracking-wider text-gray-500 mb-1.5";
const PRIMARY_BTN =
  "inline-flex items-center justify-center gap-2 rounded-xl bg-[#146C36] px-4 py-2.5 text-sm font-bold text-white transition hover:bg-[#0E4D25] disabled:cursor-not-allowed disabled:opacity-60";
const SECONDARY_BTN =
  "inline-flex items-center justify-center gap-2 rounded-xl border border-gray-200 bg-white px-4 py-2.5 text-sm font-bold text-gray-700 transition hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-60";

const VEHICLE_OPTIONS = [
  { id: "suzuki-dzire", label: "Suzuki Dzire (Sedan)" },
  { id: "haval-h6-gt", label: "Haval H6 GT (Luxury SUV)" },
];
const SERVICE_OPTIONS = [
  { id: "corporate", label: "Corporate Shuttle" },
  { id: "airport", label: "Airport Transfer" },
  { id: "intercity", label: "Intercity Transfer" },
  { id: "hourly", label: "Day Charter" },
];
const DAYS = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

async function requestJson<T = Record<string, unknown>>(
  path: string,
  method: "GET" | "POST" | "PATCH" | "DELETE" = "GET",
  body?: unknown
): Promise<T> {
  const response = await fetch(path, {
    method,
    headers: body !== undefined ? { "Content-Type": "application/json" } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = (await response.json().catch(() => ({}))) as {
    ok?: boolean;
    error?: string;
  };
  if (!response.ok || data.ok === false) {
    throw new Error(data.error || "Something went wrong. Please try again.");
  }
  return data as T;
}

function defaultPeriod(): string {
  const now = new Date();
  const date = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

function todayIso(): string {
  const now = new Date();
  const offset = now.getTimezoneOffset() * 60_000;
  return new Date(now.getTime() - offset).toISOString().slice(0, 10);
}

function money(cents: number): string {
  return formatCents(cents);
}

export default function CorporatePortal({
  initialData,
}: {
  initialData: DashboardData;
}) {
  const {
    account,
    member,
    members,
    savedRoutes,
    costCentres,
    recurringSchedules,
    recentBookings,
    invoices,
  } = initialData;
  const isAdmin = member.role === "admin";
  const canBook = member.role === "admin" || member.role === "booker";
  const router = useRouter();

  const [tab, setTab] = useState<Tab>("book");
  const [notice, setNotice] = useState<Notice>(null);
  const [busy, setBusy] = useState(false);

  // Booking form
  const [booking, setBooking] = useState({
    service: "corporate",
    vehicle: "suzuki-dzire",
    pickup: "",
    dropoff: "",
    date: "",
    time: "",
    passengers: "1",
    luggage: "1",
    passengerName: member.name,
    passengerPhone: "",
    passengerEmail: member.email,
    flightNumber: "",
    costCentreId: "",
  });

  // Saved route form
  const [routeForm, setRouteForm] = useState({
    label: "",
    pickup: "",
    dropoff: "",
    service: "corporate",
    vehicle: "suzuki-dzire",
    passengers: "1",
    luggage: "1",
    costCentreId: "",
  });

  // Recurring schedule form
  const [scheduleForm, setScheduleForm] = useState({
    savedRouteId: "",
    label: "",
    pickup: "",
    dropoff: "",
    service: "corporate",
    vehicle: "suzuki-dzire",
    passengers: "1",
    luggage: "1",
    costCentreId: "",
    pickupTime: "08:00",
    frequency: "weekly",
    dayOfWeek: "1",
    dayOfMonth: "1",
    startsOn: todayIso(),
    endsOn: "",
  });

  // Cost centre form
  const [costCentreForm, setCostCentreForm] = useState({ code: "", name: "" });

  // Member form
  const [memberForm, setMemberForm] = useState<{
    name: string;
    email: string;
    role: CorporateRole;
  }>({ name: "", email: "", role: "booker" });

  // Statement state
  const [period, setPeriod] = useState(defaultPeriod());
  const [statementLoading, setStatementLoading] = useState(false);
  const [statementData, setStatementData] = useState<{
    period: string;
    periodLabel: string;
    statement: CorporateStatement;
    invoice: CorporateInvoice | null;
  } | null>(null);

  async function run(
    action: () => Promise<string | void>,
    fallbackMessage: string
  ) {
    setBusy(true);
    setNotice(null);
    try {
      const message = await action();
      setNotice({ type: "success", text: message || fallbackMessage });
      router.refresh();
    } catch (error) {
      setNotice({
        type: "error",
        text:
          error instanceof Error
            ? error.message
            : "Something went wrong. Please try again.",
      });
    } finally {
      setBusy(false);
    }
  }

  async function logout() {
    await fetch("/api/corporate/auth/logout", { method: "POST" }).catch(
      () => undefined
    );
    window.location.assign("/corporate/login");
  }

  async function submitBooking(event: React.FormEvent) {
    event.preventDefault();
    await run(async () => {
      const result = await requestJson<{
        message?: string;
        reference?: string;
        fare?: string;
      }>("/api/corporate/bookings", "POST", {
        ...booking,
        passengers: Number(booking.passengers),
        luggage: Number(booking.luggage),
        flightNumber: booking.flightNumber || undefined,
        costCentreId: booking.costCentreId || null,
      });
      setBooking((current) => ({
        ...current,
        pickup: "",
        dropoff: "",
        flightNumber: "",
      }));
      setTab("statements");
      return result.message || `Booking ${result.reference ?? ""} received.`;
    }, "Booking request submitted.");
  }

  async function submitRoute(event: React.FormEvent) {
    event.preventDefault();
    await run(async () => {
      await requestJson("/api/corporate/routes", "POST", {
        ...routeForm,
        passengers: Number(routeForm.passengers),
        luggage: Number(routeForm.luggage),
        costCentreId: routeForm.costCentreId || null,
      });
      setRouteForm({
        label: "",
        pickup: "",
        dropoff: "",
        service: "corporate",
        vehicle: "suzuki-dzire",
        passengers: "1",
        luggage: "1",
        costCentreId: "",
      });
      return "Saved route added.";
    }, "Saved route added.");
  }

  async function deleteRoute(routeId: string) {
    if (!window.confirm("Delete this saved route?")) return;
    await run(async () => {
      await requestJson("/api/corporate/routes", "DELETE", { routeId });
      return "Saved route deleted.";
    }, "Saved route deleted.");
  }

  async function submitSchedule(event: React.FormEvent) {
    event.preventDefault();
    await run(async () => {
      await requestJson("/api/corporate/schedules", "POST", {
        ...scheduleForm,
        passengers: Number(scheduleForm.passengers),
        luggage: Number(scheduleForm.luggage),
        costCentreId: scheduleForm.costCentreId || null,
        savedRouteId: scheduleForm.savedRouteId || null,
        dayOfWeek:
          scheduleForm.frequency === "weekly"
            ? Number(scheduleForm.dayOfWeek)
            : null,
        dayOfMonth:
          scheduleForm.frequency === "monthly"
            ? Number(scheduleForm.dayOfMonth)
            : null,
        endsOn: scheduleForm.endsOn || null,
      });
      setScheduleForm((current) => ({
        ...current,
        label: "",
        pickup: "",
        dropoff: "",
        savedRouteId: "",
      }));
      return "Recurring schedule created.";
    }, "Recurring schedule created.");
  }

  async function toggleSchedule(
    schedule: CorporateRecurringSchedule
  ) {
    const status = schedule.status === "active" ? "paused" : "active";
    await run(async () => {
      await requestJson("/api/corporate/schedules", "PATCH", {
        scheduleId: schedule.id,
        status,
      });
      return status === "active" ? "Schedule resumed." : "Schedule paused.";
    }, "Schedule updated.");
  }

  async function submitCostCentre(event: React.FormEvent) {
    event.preventDefault();
    await run(async () => {
      await requestJson("/api/corporate/cost-centres", "POST", costCentreForm);
      setCostCentreForm({ code: "", name: "" });
      return "Cost centre added.";
    }, "Cost centre added.");
  }

  async function submitMember(event: React.FormEvent) {
    event.preventDefault();
    await run(async () => {
      const result = await requestJson<{ message?: string }>(
        "/api/corporate/members",
        "POST",
        memberForm
      );
      setMemberForm({ name: "", email: "", role: "booker" });
      return result.message || "Member added.";
    }, "Member added.");
  }

  async function loadStatement() {
    setStatementLoading(true);
    setNotice(null);
    try {
      const result = await requestJson<{
        period: string;
        periodLabel: string;
        statement: CorporateStatement;
        invoice: CorporateInvoice | null;
      }>(
        `/api/corporate/statements?period=${encodeURIComponent(period)}`
      );
      setStatementData(result);
    } catch (error) {
      setNotice({
        type: "error",
        text:
          error instanceof Error ? error.message : "Could not load statement.",
      });
    } finally {
      setStatementLoading(false);
    }
  }

  async function issueInvoice() {
    await run(async () => {
      const result = await requestJson<{
        period: string;
        statement: CorporateStatement;
        invoice: CorporateInvoice;
      }>("/api/corporate/statements", "POST", { period });
      setStatementData({
        period: result.period,
        periodLabel: result.statement.periodLabel,
        statement: result.statement,
        invoice: result.invoice,
      });
      return `Invoice ${result.invoice.invoice_number} issued.`;
    }, "Invoice issued.");
  }

  const tabs: Array<{ id: Tab; label: string; icon: React.ReactNode }> = [
    { id: "book", label: "Book a trip", icon: <MapPin className="h-4 w-4" /> },
    { id: "routes", label: "Saved routes", icon: <RouteIcon className="h-4 w-4" /> },
    {
      id: "schedules",
      label: "Recurring",
      icon: <CalendarClock className="h-4 w-4" />,
    },
    {
      id: "cost-centres",
      label: "Cost centres",
      icon: <Building2 className="h-4 w-4" />,
    },
    { id: "team", label: "Team", icon: <Users className="h-4 w-4" /> },
    {
      id: "statements",
      label: "Statements",
      icon: <Receipt className="h-4 w-4" />,
    },
  ];

  return (
    <main className="min-h-screen bg-[#FAFDFB] pb-16">
      <header className="border-b border-gray-100 bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-4">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#146C36]">
              Corporate travel portal
            </p>
            <h1 className="text-lg sm:text-xl font-black text-gray-900">
              {account.name}
            </h1>
            <p className="text-xs text-gray-500">
              Payment terms {account.payment_terms_days} days · Monthly invoicing
            </p>
          </div>
          <div className="flex items-center gap-3">
            <div className="text-right hidden sm:block">
              <p className="text-sm font-bold text-gray-900">{member.name}</p>
              <p className="text-xs text-gray-500 capitalize">
                {member.role} · {member.email}
              </p>
            </div>
            <button type="button" onClick={logout} className={SECONDARY_BTN}>
              <LogOut className="h-4 w-4" />
              Sign out
            </button>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-6xl px-4 pt-6">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <SummaryCard
            label="Recent trips"
            value={String(recentBookings.length)}
            hint="Last 25 corporate bookings"
          />
          <SummaryCard
            label="Saved routes"
            value={String(savedRoutes.length)}
            hint="One-click booking templates"
          />
          <SummaryCard
            label="Cost centres"
            value={String(costCentres.filter((cc) => cc.active).length)}
            hint="Active billing codes"
          />
          <SummaryCard
            label="Latest invoice"
            value={
              invoices[0]
                ? money(invoices[0].total_cents)
                : "Not issued"
            }
            hint={
              invoices[0]
                ? `${invoices[0].invoice_number} · ${invoices[0].status}`
                : "Generate from Statements"
            }
          />
        </div>

        {notice ? (
          <div
            role={notice.type === "error" ? "alert" : "status"}
            className={`mt-4 rounded-xl border px-4 py-3 text-sm ${
              notice.type === "error"
                ? "border-red-200 bg-red-50 text-red-700"
                : "border-emerald-200 bg-emerald-50 text-emerald-800"
            }`}
          >
            {notice.text}
          </div>
        ) : null}

        <nav className="mt-6 flex gap-2 overflow-x-auto pb-1">
          {tabs.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`inline-flex items-center gap-2 whitespace-nowrap rounded-xl px-3.5 py-2 text-sm font-bold transition ${
                tab === item.id
                  ? "bg-[#146C36] text-white"
                  : "bg-white text-gray-600 border border-gray-100 hover:bg-gray-50"
              }`}
            >
              {item.icon}
              {item.label}
            </button>
          ))}
        </nav>

        <div className="mt-4">
          {tab === "book" ? (
            <div className="grid gap-4 lg:grid-cols-5">
              <section className="lg:col-span-3 rounded-2xl border border-gray-100 bg-white p-5 sm:p-6 shadow-card">
                <h2 className="text-lg font-black text-gray-900">
                  Book a corporate trip
                </h2>
                <p className="mt-1 text-sm text-gray-600">
                  Trips are billed to {account.name} on your monthly statement.
                  You&apos;ll see one all-in fare per trip.
                </p>
                {!canBook ? (
                  <p className="mt-4 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-800">
                    Your role is view-only. Ask an admin to upgrade you to booker
                    to create trips.
                  </p>
                ) : (
                  <form onSubmit={submitBooking} className="mt-5 grid gap-4 sm:grid-cols-2">
                    <div className="sm:col-span-2">
                      <label className={LABEL} htmlFor="b-pickup">Pickup</label>
                      <input
                        id="b-pickup"
                        required
                        className={INPUT}
                        value={booking.pickup}
                        onChange={(e) => setBooking({ ...booking, pickup: e.target.value })}
                        placeholder="e.g. 12 Lenchen Ave, Centurion"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className={LABEL} htmlFor="b-dropoff">Drop-off</label>
                      <input
                        id="b-dropoff"
                        required
                        className={INPUT}
                        value={booking.dropoff}
                        onChange={(e) => setBooking({ ...booking, dropoff: e.target.value })}
                        placeholder="e.g. OR Tambo International Airport"
                      />
                    </div>
                    <div>
                      <label className={LABEL} htmlFor="b-date">Pickup date</label>
                      <input
                        id="b-date"
                        type="date"
                        required
                        className={INPUT}
                        value={booking.date}
                        onChange={(e) => setBooking({ ...booking, date: e.target.value })}
                      />
                    </div>
                    <div>
                      <label className={LABEL} htmlFor="b-time">Pickup time</label>
                      <input
                        id="b-time"
                        type="time"
                        required
                        className={INPUT}
                        value={booking.time}
                        onChange={(e) => setBooking({ ...booking, time: e.target.value })}
                      />
                    </div>
                    <div>
                      <label className={LABEL} htmlFor="b-service">Service</label>
                      <select
                        id="b-service"
                        className={INPUT}
                        value={booking.service}
                        onChange={(e) => setBooking({ ...booking, service: e.target.value })}
                      >
                        {SERVICE_OPTIONS.map((option) => (
                          <option key={option.id} value={option.id}>
                            {option.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className={LABEL} htmlFor="b-vehicle">Vehicle</label>
                      <select
                        id="b-vehicle"
                        className={INPUT}
                        value={booking.vehicle}
                        onChange={(e) => setBooking({ ...booking, vehicle: e.target.value })}
                      >
                        {VEHICLE_OPTIONS.map((option) => (
                          <option key={option.id} value={option.id}>
                            {option.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className={LABEL} htmlFor="b-passengers">Passengers</label>
                      <input
                        id="b-passengers"
                        type="number"
                        min={1}
                        max={14}
                        required
                        className={INPUT}
                        value={booking.passengers}
                        onChange={(e) => setBooking({ ...booking, passengers: e.target.value })}
                      />
                    </div>
                    <div>
                      <label className={LABEL} htmlFor="b-luggage">Luggage</label>
                      <input
                        id="b-luggage"
                        type="number"
                        min={0}
                        max={20}
                        required
                        className={INPUT}
                        value={booking.luggage}
                        onChange={(e) => setBooking({ ...booking, luggage: e.target.value })}
                      />
                    </div>
                    <div>
                      <label className={LABEL} htmlFor="b-name">Passenger name</label>
                      <input
                        id="b-name"
                        required
                        className={INPUT}
                        value={booking.passengerName}
                        onChange={(e) => setBooking({ ...booking, passengerName: e.target.value })}
                      />
                    </div>
                    <div>
                      <label className={LABEL} htmlFor="b-phone">Passenger phone</label>
                      <input
                        id="b-phone"
                        required
                        className={INPUT}
                        value={booking.passengerPhone}
                        onChange={(e) => setBooking({ ...booking, passengerPhone: e.target.value })}
                        placeholder="+27 82 000 0000"
                      />
                    </div>
                    <div>
                      <label className={LABEL} htmlFor="b-email">Passenger email</label>
                      <input
                        id="b-email"
                        type="email"
                        className={INPUT}
                        value={booking.passengerEmail}
                        onChange={(e) => setBooking({ ...booking, passengerEmail: e.target.value })}
                      />
                    </div>
                    <div>
                      <label className={LABEL} htmlFor="b-flight">Flight number (optional)</label>
                      <input
                        id="b-flight"
                        className={INPUT}
                        value={booking.flightNumber}
                        onChange={(e) => setBooking({ ...booking, flightNumber: e.target.value })}
                        placeholder="e.g. FA 102"
                      />
                    </div>
                    <div>
                      <label className={LABEL} htmlFor="b-cc">Cost centre</label>
                      <select
                        id="b-cc"
                        className={INPUT}
                        value={booking.costCentreId}
                        onChange={(e) => setBooking({ ...booking, costCentreId: e.target.value })}
                      >
                        <option value="">Unassigned</option>
                        {costCentres
                          .filter((cc) => cc.active)
                          .map((cc) => (
                            <option key={cc.id} value={cc.id}>
                              {cc.code} — {cc.name}
                            </option>
                          ))}
                      </select>
                    </div>
                    <div className="sm:col-span-2">
                      <button type="submit" disabled={busy} className={PRIMARY_BTN}>
                        <Plus className="h-4 w-4" />
                        {busy ? "Submitting…" : "Request booking"}
                      </button>
                    </div>
                  </form>
                )}
              </section>

              <section className="lg:col-span-2 rounded-2xl border border-gray-100 bg-white p-5 sm:p-6 shadow-card">
                <h2 className="text-lg font-black text-gray-900">How corporate billing works</h2>
                <ul className="mt-3 space-y-3 text-sm text-gray-600">
                  <li>• No payment is needed when booking — the trip is added to your account.</li>
                  <li>• Every trip carries its booking reference and optional cost centre.</li>
                  <li>• At month end, review and issue a single tax invoice for all trips.</li>
                  <li>• Payment terms: {account.payment_terms_days} days from invoice issue.</li>
                </ul>
                <div className="mt-4 rounded-xl bg-[#F0FDF4] p-4 text-xs leading-relaxed text-[#146C36]">
                  Fares shown are all-in per trip. Tolls, parking and waiting time
                  may be added where applicable and appear on the statement.
                  Need a group shuttle or complex itinerary?{" "}
                  <Link href="/" className="font-bold underline">
                    Contact dispatch
                  </Link>
                  .
                </div>
              </section>
            </div>
          ) : null}

          {tab === "routes" ? (
            <div className="grid gap-4 lg:grid-cols-5">
              <section className="lg:col-span-3 rounded-2xl border border-gray-100 bg-white p-5 sm:p-6 shadow-card">
                <h2 className="text-lg font-black text-gray-900">Saved routes</h2>
                <p className="mt-1 text-sm text-gray-600">
                  Reusable trip templates for frequent journeys.
                </p>
                {savedRoutes.length === 0 ? (
                  <p className="mt-4 text-sm text-gray-500">No saved routes yet.</p>
                ) : (
                  <div className="mt-4 space-y-3">
                    {savedRoutes.map((route) => (
                      <div
                        key={route.id}
                        className="flex items-start justify-between gap-3 rounded-xl border border-gray-100 p-3.5"
                      >
                        <div className="min-w-0">
                          <p className="font-bold text-gray-900">{route.label}</p>
                          <p className="text-sm text-gray-600 break-words">
                            {route.pickup} → {route.dropoff}
                          </p>
                          <p className="mt-1 text-xs text-gray-500">
                            {route.service} · {route.vehicle} · {route.passengers} pax ·{" "}
                            {route.luggage} luggage
                            {route.cost_centre_id
                              ? ` · ${costCentres.find((cc) => cc.id === route.cost_centre_id)?.code ?? "Cost centre"}`
                              : ""}
                          </p>
                        </div>
                        {canBook ? (
                          <button
                            type="button"
                            onClick={() => deleteRoute(route.id)}
                            className="rounded-lg p-2 text-gray-400 hover:bg-red-50 hover:text-red-600"
                            aria-label={`Delete ${route.label}`}
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        ) : null}
                      </div>
                    ))}
                  </div>
                )}
              </section>

              <section className="lg:col-span-2 rounded-2xl border border-gray-100 bg-white p-5 sm:p-6 shadow-card">
                <h2 className="text-lg font-black text-gray-900">Add a route</h2>
                {!canBook ? (
                  <p className="mt-3 text-sm text-gray-500">View-only role.</p>
                ) : (
                  <form onSubmit={submitRoute} className="mt-4 grid gap-3">
                    <div>
                      <label className={LABEL} htmlFor="r-label">Label</label>
                      <input
                        id="r-label"
                        required
                        className={INPUT}
                        value={routeForm.label}
                        onChange={(e) => setRouteForm({ ...routeForm, label: e.target.value })}
                        placeholder="Office → OR Tambo"
                      />
                    </div>
                    <div>
                      <label className={LABEL} htmlFor="r-pickup">Pickup</label>
                      <input
                        id="r-pickup"
                        required
                        className={INPUT}
                        value={routeForm.pickup}
                        onChange={(e) => setRouteForm({ ...routeForm, pickup: e.target.value })}
                      />
                    </div>
                    <div>
                      <label className={LABEL} htmlFor="r-dropoff">Drop-off</label>
                      <input
                        id="r-dropoff"
                        required
                        className={INPUT}
                        value={routeForm.dropoff}
                        onChange={(e) => setRouteForm({ ...routeForm, dropoff: e.target.value })}
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className={LABEL} htmlFor="r-service">Service</label>
                        <select
                          id="r-service"
                          className={INPUT}
                          value={routeForm.service}
                          onChange={(e) => setRouteForm({ ...routeForm, service: e.target.value })}
                        >
                          {SERVICE_OPTIONS.map((option) => (
                            <option key={option.id} value={option.id}>{option.label}</option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className={LABEL} htmlFor="r-vehicle">Vehicle</label>
                        <select
                          id="r-vehicle"
                          className={INPUT}
                          value={routeForm.vehicle}
                          onChange={(e) => setRouteForm({ ...routeForm, vehicle: e.target.value })}
                        >
                          {VEHICLE_OPTIONS.map((option) => (
                            <option key={option.id} value={option.id}>{option.label}</option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className={LABEL} htmlFor="r-pax">Passengers</label>
                        <input
                          id="r-pax"
                          type="number"
                          min={1}
                          max={14}
                          className={INPUT}
                          value={routeForm.passengers}
                          onChange={(e) => setRouteForm({ ...routeForm, passengers: e.target.value })}
                        />
                      </div>
                      <div>
                        <label className={LABEL} htmlFor="r-lug">Luggage</label>
                        <input
                          id="r-lug"
                          type="number"
                          min={0}
                          max={20}
                          className={INPUT}
                          value={routeForm.luggage}
                          onChange={(e) => setRouteForm({ ...routeForm, luggage: e.target.value })}
                        />
                      </div>
                    </div>
                    <div>
                      <label className={LABEL} htmlFor="r-cc">Cost centre</label>
                      <select
                        id="r-cc"
                        className={INPUT}
                        value={routeForm.costCentreId}
                        onChange={(e) => setRouteForm({ ...routeForm, costCentreId: e.target.value })}
                      >
                        <option value="">Unassigned</option>
                        {costCentres.filter((cc) => cc.active).map((cc) => (
                          <option key={cc.id} value={cc.id}>{cc.code} — {cc.name}</option>
                        ))}
                      </select>
                    </div>
                    <button type="submit" disabled={busy} className={PRIMARY_BTN}>
                      <Plus className="h-4 w-4" />
                      {busy ? "Saving…" : "Save route"}
                    </button>
                  </form>
                )}
              </section>
            </div>
          ) : null}

          {tab === "schedules" ? (
            <div className="grid gap-4 lg:grid-cols-5">
              <section className="lg:col-span-3 space-y-3">
                <div className="rounded-2xl border border-gray-100 bg-white p-5 sm:p-6 shadow-card">
                  <h2 className="text-lg font-black text-gray-900">Recurring schedules</h2>
                  <p className="mt-1 text-sm text-gray-600">
                    Standing bookings for regular staff shuttles. Pause and resume at any time.
                  </p>
                </div>
                {recurringSchedules.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-gray-200 bg-white p-5 text-sm text-gray-500">
                    No recurring schedules yet.
                  </div>
                ) : (
                  recurringSchedules.map((schedule) => (
                    <div
                      key={schedule.id}
                      className="rounded-2xl border border-gray-100 bg-white p-4 shadow-card"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <p className="font-bold text-gray-900">{schedule.label}</p>
                          <p className="text-sm text-gray-600 break-words">
                            {schedule.pickup} → {schedule.dropoff}
                          </p>
                          <p className="mt-1 text-xs text-gray-500">
                            {schedule.frequency}
                            {schedule.frequency === "weekly" && schedule.day_of_week !== null
                              ? ` · ${DAYS[schedule.day_of_week ?? 0]}`
                              : ""}
                            {schedule.frequency === "monthly" && schedule.day_of_month
                              ? ` · day ${schedule.day_of_month}`
                              : ""}{" "}
                            · {schedule.pickup_time} · from {schedule.starts_on}
                            {schedule.ends_on ? ` to ${schedule.ends_on}` : ""}
                          </p>
                        </div>
                        <div className="flex flex-col items-end gap-2">
                          <span
                            className={`rounded-full px-2.5 py-1 text-[11px] font-bold uppercase ${
                              schedule.status === "active"
                                ? "bg-emerald-50 text-emerald-700"
                                : "bg-gray-100 text-gray-500"
                            }`}
                          >
                            {schedule.status}
                          </span>
                          {canBook ? (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => toggleSchedule(schedule)}
                              className={SECONDARY_BTN}
                            >
                              {schedule.status === "active" ? "Pause" : "Resume"}
                            </button>
                          ) : null}
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </section>

              <section className="lg:col-span-2 rounded-2xl border border-gray-100 bg-white p-5 sm:p-6 shadow-card">
                <h2 className="text-lg font-black text-gray-900">New schedule</h2>
                {!canBook ? (
                  <p className="mt-3 text-sm text-gray-500">View-only role.</p>
                ) : (
                  <form onSubmit={submitSchedule} className="mt-4 grid gap-3">
                    <div>
                      <label className={LABEL} htmlFor="sc-route">Start from saved route</label>
                      <select
                        id="sc-route"
                        className={INPUT}
                        value={scheduleForm.savedRouteId}
                        onChange={(e) => {
                          const routeId = e.target.value;
                          const route = savedRoutes.find((item) => item.id === routeId);
                          if (!route) {
                            setScheduleForm({ ...scheduleForm, savedRouteId: "" });
                            return;
                          }
                          setScheduleForm({
                            ...scheduleForm,
                            savedRouteId: routeId,
                            label: route.label,
                            pickup: route.pickup,
                            dropoff: route.dropoff,
                            service: route.service,
                            vehicle: route.vehicle,
                            passengers: String(route.passengers),
                            luggage: String(route.luggage),
                            costCentreId: route.cost_centre_id ?? "",
                          });
                        }}
                      >
                        <option value="">Start from scratch</option>
                        {savedRoutes.map((route) => (
                          <option key={route.id} value={route.id}>{route.label}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className={LABEL} htmlFor="sc-label">Label</label>
                      <input
                        id="sc-label"
                        required
                        className={INPUT}
                        value={scheduleForm.label}
                        onChange={(e) => setScheduleForm({ ...scheduleForm, label: e.target.value })}
                        placeholder="Morning airport run"
                      />
                    </div>
                    <div>
                      <label className={LABEL} htmlFor="sc-pickup">Pickup</label>
                      <input
                        id="sc-pickup"
                        required
                        className={INPUT}
                        value={scheduleForm.pickup}
                        onChange={(e) => setScheduleForm({ ...scheduleForm, pickup: e.target.value })}
                      />
                    </div>
                    <div>
                      <label className={LABEL} htmlFor="sc-dropoff">Drop-off</label>
                      <input
                        id="sc-dropoff"
                        required
                        className={INPUT}
                        value={scheduleForm.dropoff}
                        onChange={(e) => setScheduleForm({ ...scheduleForm, dropoff: e.target.value })}
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className={LABEL} htmlFor="sc-time">Pickup time</label>
                        <input
                          id="sc-time"
                          type="time"
                          required
                          className={INPUT}
                          value={scheduleForm.pickupTime}
                          onChange={(e) => setScheduleForm({ ...scheduleForm, pickupTime: e.target.value })}
                        />
                      </div>
                      <div>
                        <label className={LABEL} htmlFor="sc-freq">Frequency</label>
                        <select
                          id="sc-freq"
                          className={INPUT}
                          value={scheduleForm.frequency}
                          onChange={(e) => setScheduleForm({ ...scheduleForm, frequency: e.target.value })}
                        >
                          <option value="daily">Daily</option>
                          <option value="weekly">Weekly</option>
                          <option value="monthly">Monthly</option>
                        </select>
                      </div>
                      {scheduleForm.frequency === "weekly" ? (
                        <div>
                          <label className={LABEL} htmlFor="sc-dow">Day of week</label>
                          <select
                            id="sc-dow"
                            className={INPUT}
                            value={scheduleForm.dayOfWeek}
                            onChange={(e) => setScheduleForm({ ...scheduleForm, dayOfWeek: e.target.value })}
                          >
                            {DAYS.map((day, index) => (
                              <option key={day} value={String(index)}>{day}</option>
                            ))}
                          </select>
                        </div>
                      ) : null}
                      {scheduleForm.frequency === "monthly" ? (
                        <div>
                          <label className={LABEL} htmlFor="sc-dom">Day of month</label>
                          <input
                            id="sc-dom"
                            type="number"
                            min={1}
                            max={31}
                            className={INPUT}
                            value={scheduleForm.dayOfMonth}
                            onChange={(e) => setScheduleForm({ ...scheduleForm, dayOfMonth: e.target.value })}
                          />
                        </div>
                      ) : null}
                      <div>
                        <label className={LABEL} htmlFor="sc-start">Starts on</label>
                        <input
                          id="sc-start"
                          type="date"
                          required
                          className={INPUT}
                          value={scheduleForm.startsOn}
                          onChange={(e) => setScheduleForm({ ...scheduleForm, startsOn: e.target.value })}
                        />
                      </div>
                      <div>
                        <label className={LABEL} htmlFor="sc-end">Ends on (optional)</label>
                        <input
                          id="sc-end"
                          type="date"
                          className={INPUT}
                          value={scheduleForm.endsOn}
                          onChange={(e) => setScheduleForm({ ...scheduleForm, endsOn: e.target.value })}
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className={LABEL} htmlFor="sc-pax">Passengers</label>
                        <input
                          id="sc-pax"
                          type="number"
                          min={1}
                          max={14}
                          className={INPUT}
                          value={scheduleForm.passengers}
                          onChange={(e) => setScheduleForm({ ...scheduleForm, passengers: e.target.value })}
                        />
                      </div>
                      <div>
                        <label className={LABEL} htmlFor="sc-lug">Luggage</label>
                        <input
                          id="sc-lug"
                          type="number"
                          min={0}
                          max={20}
                          className={INPUT}
                          value={scheduleForm.luggage}
                          onChange={(e) => setScheduleForm({ ...scheduleForm, luggage: e.target.value })}
                        />
                      </div>
                    </div>
                    <div>
                      <label className={LABEL} htmlFor="sc-cc">Cost centre</label>
                      <select
                        id="sc-cc"
                        className={INPUT}
                        value={scheduleForm.costCentreId}
                        onChange={(e) => setScheduleForm({ ...scheduleForm, costCentreId: e.target.value })}
                      >
                        <option value="">Unassigned</option>
                        {costCentres.filter((cc) => cc.active).map((cc) => (
                          <option key={cc.id} value={cc.id}>{cc.code} — {cc.name}</option>
                        ))}
                      </select>
                    </div>
                    <button type="submit" disabled={busy} className={PRIMARY_BTN}>
                      <Plus className="h-4 w-4" />
                      {busy ? "Creating…" : "Create schedule"}
                    </button>
                  </form>
                )}
              </section>
            </div>
          ) : null}

          {tab === "cost-centres" ? (
            <div className="grid gap-4 lg:grid-cols-5">
              <section className="lg:col-span-3 rounded-2xl border border-gray-100 bg-white p-5 sm:p-6 shadow-card">
                <h2 className="text-lg font-black text-gray-900">Cost centres</h2>
                <p className="mt-1 text-sm text-gray-600">
                  Tag trips with a billing code so monthly statements split spend by department or project.
                </p>
                {costCentres.length === 0 ? (
                  <p className="mt-4 text-sm text-gray-500">No cost centres yet.</p>
                ) : (
                  <div className="mt-4 overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead>
                        <tr className="text-[11px] uppercase tracking-wider text-gray-500">
                          <th className="py-2 pr-3">Code</th>
                          <th className="py-2 pr-3">Name</th>
                          <th className="py-2">Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {costCentres.map((cc) => (
                          <tr key={cc.id} className="border-t border-gray-100">
                            <td className="py-2.5 pr-3 font-bold text-gray-900">{cc.code}</td>
                            <td className="py-2.5 pr-3 text-gray-700">{cc.name}</td>
                            <td className="py-2.5">
                              <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-bold uppercase text-emerald-700">
                                {cc.active ? "Active" : "Inactive"}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>

              <section className="lg:col-span-2 rounded-2xl border border-gray-100 bg-white p-5 sm:p-6 shadow-card">
                <h2 className="text-lg font-black text-gray-900">Add cost centre</h2>
                {!isAdmin ? (
                  <p className="mt-3 text-sm text-gray-500">
                    Only account admins can add cost centres.
                  </p>
                ) : (
                  <form onSubmit={submitCostCentre} className="mt-4 grid gap-3">
                    <div>
                      <label className={LABEL} htmlFor="cc-code">Code</label>
                      <input
                        id="cc-code"
                        required
                        maxLength={20}
                        className={INPUT}
                        value={costCentreForm.code}
                        onChange={(e) => setCostCentreForm({ ...costCentreForm, code: e.target.value.toUpperCase() })}
                        placeholder="OPS-01"
                      />
                    </div>
                    <div>
                      <label className={LABEL} htmlFor="cc-name">Name</label>
                      <input
                        id="cc-name"
                        required
                        className={INPUT}
                        value={costCentreForm.name}
                        onChange={(e) => setCostCentreForm({ ...costCentreForm, name: e.target.value })}
                        placeholder="Operations"
                      />
                    </div>
                    <button type="submit" disabled={busy} className={PRIMARY_BTN}>
                      <Plus className="h-4 w-4" />
                      {busy ? "Adding…" : "Add cost centre"}
                    </button>
                  </form>
                )}
              </section>
            </div>
          ) : null}

          {tab === "team" ? (
            <div className="grid gap-4 lg:grid-cols-5">
              <section className="lg:col-span-3 rounded-2xl border border-gray-100 bg-white p-5 sm:p-6 shadow-card">
                <h2 className="text-lg font-black text-gray-900">Account members</h2>
                <p className="mt-1 text-sm text-gray-600">
                  Admins manage billing and people; bookers create trips; viewers can see statements.
                </p>
                <div className="mt-4 space-y-3">
                  {members.map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between gap-3 rounded-xl border border-gray-100 p-3.5"
                    >
                      <div className="min-w-0">
                        <p className="font-bold text-gray-900">{item.name}</p>
                        <p className="text-sm text-gray-600 truncate">{item.email}</p>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="rounded-full bg-gray-100 px-2.5 py-1 text-[11px] font-bold uppercase text-gray-600">
                          {item.role}
                        </span>
                        <span className="hidden sm:inline text-xs text-gray-400">
                          {item.accepted_at ? "Active" : "Invited"}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </section>

              <section className="lg:col-span-2 rounded-2xl border border-gray-100 bg-white p-5 sm:p-6 shadow-card">
                <h2 className="text-lg font-black text-gray-900">Invite a member</h2>
                {!isAdmin ? (
                  <p className="mt-3 text-sm text-gray-500">
                    Only account admins can invite members.
                  </p>
                ) : (
                  <form onSubmit={submitMember} className="mt-4 grid gap-3">
                    <div>
                      <label className={LABEL} htmlFor="m-name">Name</label>
                      <input
                        id="m-name"
                        required
                        className={INPUT}
                        value={memberForm.name}
                        onChange={(e) => setMemberForm({ ...memberForm, name: e.target.value })}
                      />
                    </div>
                    <div>
                      <label className={LABEL} htmlFor="m-email">Email</label>
                      <input
                        id="m-email"
                        type="email"
                        required
                        className={INPUT}
                        value={memberForm.email}
                        onChange={(e) => setMemberForm({ ...memberForm, email: e.target.value })}
                      />
                    </div>
                    <div>
                      <label className={LABEL} htmlFor="m-role">Role</label>
                      <select
                        id="m-role"
                        className={INPUT}
                        value={memberForm.role}
                        onChange={(e) =>
                          setMemberForm({
                            ...memberForm,
                            role: e.target.value as CorporateRole,
                          })
                        }
                      >
                        <option value="booker">Booker</option>
                        <option value="admin">Admin</option>
                        <option value="viewer">Viewer</option>
                      </select>
                    </div>
                    <button type="submit" disabled={busy} className={PRIMARY_BTN}>
                      <Plus className="h-4 w-4" />
                      {busy ? "Inviting…" : "Add member"}
                    </button>
                  </form>
                )}
              </section>
            </div>
          ) : null}

          {tab === "statements" ? (
            <div className="space-y-4">
              <section className="rounded-2xl border border-gray-100 bg-white p-5 sm:p-6 shadow-card">
                <div className="flex flex-wrap items-end justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-black text-gray-900">Monthly statements &amp; invoices</h2>
                    <p className="mt-1 text-sm text-gray-600">
                      Review all billable trips for a month, then issue a single tax invoice for {account.name}.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-end gap-2">
                    <div>
                      <label className={LABEL} htmlFor="st-period">Month</label>
                      <input
                        id="st-period"
                        type="month"
                        className={INPUT}
                        value={period}
                        onChange={(e) => setPeriod(e.target.value)}
                      />
                    </div>
                    <button
                      type="button"
                      onClick={loadStatement}
                      disabled={statementLoading}
                      className={PRIMARY_BTN}
                    >
                      {statementLoading ? "Loading…" : "View statement"}
                    </button>
                    <a
                      href={`/api/corporate/statements/print?period=${encodeURIComponent(period)}`}
                      target="_blank"
                      rel="noreferrer"
                      className={SECONDARY_BTN}
                    >
                      Printable
                    </a>
                    {isAdmin ? (
                      <button
                        type="button"
                        onClick={issueInvoice}
                        disabled={busy}
                        className={SECONDARY_BTN}
                      >
                        <CreditCard className="h-4 w-4" />
                        {statementData?.invoice ? "Reissue invoice" : "Issue invoice"}
                      </button>
                    ) : null}
                  </div>
                </div>

                {statementData ? (
                  <div className="mt-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="font-black text-gray-900">
                          {statementData.periodLabel} statement
                        </p>
                        <p className="text-xs text-gray-500">
                          {statementData.statement.lines.length} trip
                          {statementData.statement.lines.length === 1 ? "" : "s"} ·{" "}
                          {statementData.invoice
                            ? `Invoice ${statementData.invoice.invoice_number} (${statementData.invoice.status})`
                            : "Not yet invoiced"}
                        </p>
                      </div>
                      <p className="text-2xl font-black text-[#146C36]">
                        {money(statementData.statement.totalCents)}
                      </p>
                    </div>

                    {statementData.statement.lines.length === 0 ? (
                      <p className="mt-4 text-sm text-gray-500">
                        No billable trips in this period.
                      </p>
                    ) : (
                      <div className="mt-4 overflow-x-auto">
                        <table className="w-full text-left text-sm">
                          <thead>
                            <tr className="text-[11px] uppercase tracking-wider text-gray-500">
                              <th className="py-2 pr-3">Date</th>
                              <th className="py-2 pr-3">Reference</th>
                              <th className="py-2 pr-3">Route</th>
                              <th className="py-2 pr-3">Cost centre</th>
                              <th className="py-2 text-right">Fare</th>
                            </tr>
                          </thead>
                          <tbody>
                            {statementData.statement.lines.map((line) => (
                              <tr key={line.reference} className="border-t border-gray-100">
                                <td className="py-2.5 pr-3 whitespace-nowrap text-gray-700">
                                  {line.tripDate} {line.tripTime}
                                </td>
                                <td className="py-2.5 pr-3 font-bold text-gray-900">
                                  {line.reference}
                                </td>
                                <td className="py-2.5 pr-3 text-gray-700">
                                  {line.pickup} → {line.dropoff}
                                </td>
                                <td className="py-2.5 pr-3 text-gray-600">
                                  {line.costCentreLabel}
                                </td>
                                <td className="py-2.5 text-right font-semibold text-gray-900 whitespace-nowrap">
                                  {money(line.amountCents)}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}

                    {statementData.statement.costCentreBreakdown.length > 0 ? (
                      <div className="mt-4 grid gap-2 sm:grid-cols-2">
                        {statementData.statement.costCentreBreakdown.map((row) => (
                          <div
                            key={row.costCentreId ?? row.code}
                            className="flex items-center justify-between rounded-xl bg-[#F0FDF4] px-3.5 py-2.5 text-sm"
                          >
                            <span className="text-[#146C36]">
                              {row.code} — {row.name} ({row.lineCount})
                            </span>
                            <span className="font-bold text-[#0E4D25]">
                              {money(row.totalCents)}
                            </span>
                          </div>
                        ))}
                      </div>
                    ) : null}
                  </div>
                ) : (
                  <p className="mt-4 text-sm text-gray-500">
                    Choose a month and select “View statement”.
                  </p>
                )}
              </section>

              <section className="rounded-2xl border border-gray-100 bg-white p-5 sm:p-6 shadow-card">
                <h2 className="text-lg font-black text-gray-900">Recent bookings</h2>
                {recentBookings.length === 0 ? (
                  <p className="mt-3 text-sm text-gray-500">No bookings yet.</p>
                ) : (
                  <div className="mt-4 overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead>
                        <tr className="text-[11px] uppercase tracking-wider text-gray-500">
                          <th className="py-2 pr-3">Date</th>
                          <th className="py-2 pr-3">Reference</th>
                          <th className="py-2 pr-3">Passenger / route</th>
                          <th className="py-2 pr-3">Cost centre</th>
                          <th className="py-2 pr-3">Status</th>
                          <th className="py-2 text-right">Fare</th>
                        </tr>
                      </thead>
                      <tbody>
                        {recentBookings.map((item) => (
                          <tr key={item.reference} className="border-t border-gray-100">
                            <td className="py-2.5 pr-3 whitespace-nowrap text-gray-700">
                              {item.tripDate} {item.tripTime}
                            </td>
                            <td className="py-2.5 pr-3 font-bold text-gray-900">
                              {item.reference}
                            </td>
                            <td className="py-2.5 pr-3 text-gray-700">
                              <span className="block font-semibold">{item.passengerName}</span>
                              <span className="text-xs text-gray-500">
                                {item.pickup} → {item.dropoff}
                              </span>
                            </td>
                            <td className="py-2.5 pr-3 text-gray-600">
                              {item.costCentreId
                                ? costCentres.find((cc) => cc.id === item.costCentreId)?.code ?? "—"
                                : "—"}
                            </td>
                            <td className="py-2.5 pr-3 text-xs font-bold uppercase text-gray-500">
                              {item.status.replace(/_/g, " ")}
                            </td>
                            <td className="py-2.5 text-right font-semibold text-gray-900 whitespace-nowrap">
                              {item.fare}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            </div>
          ) : null}
        </div>
      </div>
    </main>
  );
}

function SummaryCard({
  label,
  value,
  hint,
}: {
  label: string;
  value: string;
  hint: string;
}) {
  return (
    <div className="rounded-2xl border border-gray-100 bg-white p-4 shadow-card">
      <p className="text-[11px] font-bold uppercase tracking-wider text-gray-500">
        {label}
      </p>
      <p className="mt-1 text-xl font-black text-gray-900">{value}</p>
      <p className="mt-1 text-xs text-gray-500">{hint}</p>
    </div>
  );
}
