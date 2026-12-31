"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CalendarClock,
  CheckCircle2,
  ChevronRight,
  Clock,
  ExternalLink,
  LogOut,
  MapPin,
  Phone,
  RefreshCw,
  Search,
  UserRound,
  Wallet,
} from "lucide-react";
import type { BookingStatus } from "@/lib/bookings-store";
import {
  computeDispatchMetrics,
  DISPATCH_STATUSES,
  DISPATCH_STATUS_LABELS,
  filterDispatchBookings,
  formatCurrency,
  type DispatchBookingRecord,
} from "@/lib/dispatch/operations";

interface DispatchDashboardProps {
  initialBookings: DispatchBookingRecord[];
  loadError?: string;
}

const STATUS_STYLES: Record<BookingStatus, string> = {
  awaiting_dispatch: "bg-amber-50 text-amber-800 border-amber-200",
  awaiting_eft: "bg-sky-50 text-sky-800 border-sky-200",
  confirmed_cash: "bg-emerald-50 text-emerald-800 border-emerald-200",
  confirmed_paid: "bg-emerald-100 text-emerald-900 border-emerald-300",
  cancelled: "bg-gray-100 text-gray-600 border-gray-200",
};

const NEXT_ACTIONS: Record<
  BookingStatus,
  Array<{ label: string; status: BookingStatus; tone: "primary" | "secondary" | "danger" }>
> = {
  awaiting_dispatch: [
    { label: "Send EFT details", status: "awaiting_eft", tone: "secondary" },
    { label: "Confirm Cash", status: "confirmed_cash", tone: "primary" },
    { label: "Mark Paid", status: "confirmed_paid", tone: "primary" },
    { label: "Cancel", status: "cancelled", tone: "danger" },
  ],
  awaiting_eft: [
    { label: "Confirm Payment", status: "confirmed_paid", tone: "primary" },
    { label: "Cancel", status: "cancelled", tone: "danger" },
  ],
  confirmed_cash: [
    { label: "Mark Paid", status: "confirmed_paid", tone: "primary" },
    { label: "Cancel", status: "cancelled", tone: "danger" },
  ],
  confirmed_paid: [{ label: "Cancel", status: "cancelled", tone: "danger" }],
  cancelled: [],
};

function customerWhatsAppUrl(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  const e164 = digits.startsWith("0") ? `27${digits.slice(1)}` : digits;
  return `https://wa.me/${e164}`;
}

export default function DispatchDashboard({
  initialBookings,
  loadError,
}: DispatchDashboardProps) {
  const router = useRouter();
  const [bookings, setBookings] = useState(initialBookings);
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [query, setQuery] = useState("");
  const [selectedRef, setSelectedRef] = useState<string | null>(null);
  const [selected, setSelected] = useState<DispatchBookingRecord | null>(null);
  const [driverName, setDriverName] = useState("");
  const [driverPhone, setDriverPhone] = useState("");
  const [vehicleRegistration, setVehicleRegistration] = useState("");
  const [dispatchNotes, setDispatchNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState(loadError ?? "");
  const [refreshing, setRefreshing] = useState(false);

  const metrics = useMemo(() => computeDispatchMetrics(bookings), [bookings]);
  const filtered = useMemo(
    () => filterDispatchBookings(bookings, { status: statusFilter, query }),
    [bookings, statusFilter, query]
  );

  useEffect(() => {
    const current = bookings.find((booking) => booking.reference === selectedRef) ?? null;
    setSelected(current);
    setDriverName(current?.driver_name ?? "");
    setDriverPhone(current?.driver_phone ?? "");
    setVehicleRegistration(current?.vehicle_registration ?? "");
    setDispatchNotes(current?.dispatch_notes ?? "");
    setMessage("");
    setError(loadError ?? "");
  }, [selectedRef, bookings, loadError]);

  const refresh = async () => {
    setRefreshing(true);
    try {
      const response = await fetch("/api/dispatch/bookings", { cache: "no-store" });
      const data = (await response.json().catch(() => ({}))) as {
        bookings?: DispatchBookingRecord[];
        error?: string;
      };
      if (!response.ok || !data.bookings) {
        setError(data.error || "Could not refresh bookings.");
        return;
      }
      setBookings(data.bookings);
      setError("");
    } catch {
      setError("Could not reach the server to refresh bookings.");
    } finally {
      setRefreshing(false);
    }
  };

  const saveBooking = async (
    patch: Record<string, unknown>,
    successMessage: string
  ) => {
    if (!selected) return;
    setSaving(true);
    setMessage("");
    setError("");
    try {
      const response = await fetch(
        `/api/dispatch/bookings/${encodeURIComponent(selected.reference)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(patch),
        }
      );
      const data = (await response.json().catch(() => ({}))) as {
        booking?: DispatchBookingRecord;
        error?: string;
        notificationError?: string;
      };
      if (!response.ok || !data.booking) {
        setError(data.error || "Could not update booking.");
        return;
      }
      const updated = data.booking;
      setBookings((current) =>
        current.map((booking) =>
          booking.reference === updated.reference ? updated : booking
        )
      );
      setMessage(
        data.notificationError
          ? `${successMessage} (Customer email could not be sent: ${data.notificationError})`
          : successMessage
      );
    } catch {
      setError("Could not reach the server to update the booking.");
    } finally {
      setSaving(false);
    }
  };

  const handleStatusAction = (status: BookingStatus) => {
    if (
      status === "cancelled" &&
      !window.confirm(`Cancel booking ${selected?.reference}?`)
    ) {
      return;
    }
    void saveBooking(
      { status },
      status === "confirmed_paid"
        ? "Booking marked as paid and the customer confirmation was triggered."
        : `Booking moved to ${DISPATCH_STATUS_LABELS[status]}.`
    );
  };

  const handleAssignmentSave = (event: React.FormEvent) => {
    event.preventDefault();
    void saveBooking(
      { driverName, driverPhone, vehicleRegistration, dispatchNotes },
      "Driver assignment and notes saved."
    );
  };

  const handleLogout = async () => {
    await fetch("/api/dispatch/auth/logout", { method: "POST" }).catch(() => null);
    router.replace("/dispatch/login");
    router.refresh();
  };

  return (
    <div className="min-h-screen bg-[#F5FAF7]">
      <header className="sticky top-0 z-30 border-b border-emerald-100 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-[1500px] items-center justify-between gap-4 px-4 py-3.5 sm:px-6">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#199A3F]">
              Nyokolodi Transit · Internal
            </p>
            <h1 className="text-lg font-black tracking-tight text-gray-900">
              Dispatch Operations
            </h1>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void refresh()}
              disabled={refreshing}
              className="inline-flex items-center gap-1.5 rounded-full border border-gray-200 bg-white px-4 py-2 text-xs font-semibold text-gray-600 hover:bg-gray-50 disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`} />
              Refresh
            </button>
            <Link
              href="/"
              className="hidden items-center gap-1.5 rounded-full border border-gray-200 bg-white px-4 py-2 text-xs font-semibold text-gray-600 hover:bg-gray-50 sm:inline-flex"
            >
              Website
              <ExternalLink className="h-3.5 w-3.5" />
            </Link>
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#0E4D25] px-4 py-2 text-xs font-bold text-white hover:bg-[#09391A]"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign out
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1500px] px-4 py-6 sm:px-6">
        <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
          {[
            {
              icon: Wallet,
              label: "Confirmed revenue",
              value: formatCurrency(metrics.confirmedRevenue),
              hint: "Paid bookings",
            },
            {
              icon: Clock,
              label: "Outstanding value",
              value: formatCurrency(metrics.outstandingValue),
              hint: "EFT + cash pipeline",
            },
            {
              icon: CalendarClock,
              label: "Awaiting dispatch",
              value: String(metrics.counts.awaiting_dispatch),
              hint: "Need review",
            },
            {
              icon: CheckCircle2,
              label: "Upcoming (7 days)",
              value: String(metrics.upcomingTrips),
              hint: "Non-cancelled trips",
            },
            {
              icon: UserRound,
              label: "Total bookings",
              value: String(metrics.totalBookings),
              hint: `${metrics.counts.cancelled} cancelled`,
            },
          ].map(({ icon: Icon, label, value, hint }) => (
            <div key={label} className="rounded-2xl border border-emerald-100 bg-white p-4">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-wider text-gray-400">
                  {label}
                </span>
                <Icon className="h-4 w-4 text-[#146C36]" />
              </div>
              <p className="mt-2 text-2xl font-black tracking-tight text-gray-900">{value}</p>
              <p className="mt-0.5 text-[11px] text-gray-500">{hint}</p>
            </div>
          ))}
        </section>

        {loadError && (
          <div className="mt-4 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs font-medium text-amber-800">
            {loadError} Check your Supabase and migration 008 setup, then refresh.
          </div>
        )}

        <section className="mt-5 flex flex-col gap-3 rounded-2xl border border-emerald-100 bg-white p-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => setStatusFilter("all")}
              className={`rounded-full px-3 py-1.5 text-[11px] font-bold ${
                statusFilter === "all"
                  ? "bg-[#0E4D25] text-white"
                  : "bg-gray-50 text-gray-600 hover:bg-gray-100"
              }`}
            >
              All ({metrics.totalBookings})
            </button>
            {DISPATCH_STATUSES.map((status) => (
              <button
                key={status}
                type="button"
                onClick={() => setStatusFilter(status)}
                className={`rounded-full px-3 py-1.5 text-[11px] font-bold ${
                  statusFilter === status
                    ? "bg-[#0E4D25] text-white"
                    : "bg-gray-50 text-gray-600 hover:bg-gray-100"
                }`}
              >
                {DISPATCH_STATUS_LABELS[status]} ({metrics.counts[status]})
              </button>
            ))}
          </div>
          <div className="relative w-full lg:max-w-xs">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search ref, name, route, driver..."
              className="w-full rounded-full border border-gray-200 bg-[#FAFDFB] py-2 pl-9 pr-4 text-xs focus:border-[#146C36] focus:outline-none"
              aria-label="Search bookings"
            />
          </div>
        </section>

        <div className="mt-5 grid gap-5 xl:grid-cols-[minmax(0,1fr)_430px]">
          <section className="overflow-hidden rounded-2xl border border-emerald-100 bg-white">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] text-left">
                <thead>
                  <tr className="border-b border-gray-100 bg-[#FAFDFB] text-[10px] font-bold uppercase tracking-wider text-gray-400">
                    <th className="px-4 py-3">Reference</th>
                    <th className="px-4 py-3">Customer</th>
                    <th className="px-4 py-3">Trip</th>
                    <th className="px-4 py-3">When</th>
                    <th className="px-4 py-3">Fare</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3" />
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((booking) => {
                    const active = booking.reference === selectedRef;
                    return (
                      <tr
                        key={booking.reference}
                        onClick={() => setSelectedRef(booking.reference)}
                        className={`cursor-pointer border-b border-gray-50 transition-colors ${
                          active ? "bg-emerald-50/60" : "hover:bg-gray-50/70"
                        }`}
                      >
                        <td className="px-4 py-3">
                          <p className="text-xs font-black text-[#146C36]">{booking.reference}</p>
                          <p className="mt-0.5 text-[10px] text-gray-400">
                            {booking.driver_name ? `Driver: ${booking.driver_name}` : "Unassigned"}
                          </p>
                        </td>
                        <td className="px-4 py-3">
                          <p className="text-xs font-semibold text-gray-900">{booking.customer_name}</p>
                          <p className="mt-0.5 text-[10px] text-gray-500">{booking.customer_phone}</p>
                        </td>
                        <td className="max-w-[240px] px-4 py-3">
                          <p className="truncate text-xs font-medium text-gray-800">
                            {booking.pickup} → {booking.dropoff}
                          </p>
                          <p className="mt-0.5 text-[10px] text-gray-400">{booking.vehicle}</p>
                        </td>
                        <td className="px-4 py-3 text-xs text-gray-700">
                          <p className="font-semibold">{booking.trip_date || "Date TBC"}</p>
                          <p className="text-[10px] text-gray-500">{booking.trip_time}</p>
                        </td>
                        <td className="px-4 py-3 text-xs font-black text-gray-900">{booking.fare}</td>
                        <td className="px-4 py-3">
                          <span
                            className={`inline-flex rounded-full border px-2.5 py-1 text-[10px] font-bold ${
                              STATUS_STYLES[booking.status]
                            }`}
                          >
                            {DISPATCH_STATUS_LABELS[booking.status]}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-gray-300">
                          <ChevronRight className="h-4 w-4" />
                        </td>
                      </tr>
                    );
                  })}
                  {filtered.length === 0 && (
                    <tr>
                      <td colSpan={7} className="px-4 py-12 text-center text-xs text-gray-500">
                        No bookings match these filters.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>

          <aside className="h-fit rounded-2xl border border-emerald-100 bg-white p-5 xl:sticky xl:top-24">
            {!selected ? (
              <div className="py-10 text-center">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#EAF7EE] text-[#146C36]">
                  <CalendarClock className="h-6 w-6" />
                </div>
                <p className="mt-3 text-sm font-bold text-gray-900">Select a booking</p>
                <p className="mt-1 text-xs leading-relaxed text-gray-500">
                  Choose a row to see customer details, internal pricing and
                  dispatch actions.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-wider text-gray-400">
                      Booking detail
                    </p>
                    <h2 className="text-lg font-black text-gray-900">{selected.reference}</h2>
                    <p className="text-xs text-gray-500">{selected.customer_name}</p>
                  </div>
                  <span
                    className={`inline-flex rounded-full border px-2.5 py-1 text-[10px] font-bold ${
                      STATUS_STYLES[selected.status]
                    }`}
                  >
                    {DISPATCH_STATUS_LABELS[selected.status]}
                  </span>
                </div>

                <div className="rounded-xl bg-[#FAFDFB] p-3.5 text-xs">
                  <p className="flex items-start gap-2 font-semibold text-gray-900">
                    <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#146C36]" />
                    <span>
                      {selected.pickup} → {selected.dropoff}
                    </span>
                  </p>
                  <p className="mt-1.5 pl-5 text-gray-600">
                    {selected.trip_date || "Date TBC"} at {selected.trip_time} · {selected.vehicle}
                  </p>
                  <p className="mt-1 pl-5 text-gray-500">
                    {selected.passengers} pax · {selected.luggage} bags
                    {selected.flight_number ? ` · Flight ${selected.flight_number}` : ""}
                  </p>
                  <p className="mt-2 flex items-center gap-2 pl-5 text-gray-600">
                    <Phone className="h-3.5 w-3.5 text-[#146C36]" />
                    {selected.customer_phone}
                    {selected.customer_email ? ` · ${selected.customer_email}` : ""}
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="rounded-xl border border-gray-100 p-3">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-gray-400">Fare</p>
                    <p className="mt-0.5 font-black text-gray-900">{selected.fare}</p>
                    <p className="text-[10px] text-gray-500">{selected.payment_method.toUpperCase()}</p>
                  </div>
                  <div className="rounded-xl border border-gray-100 p-3">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-gray-400">Service</p>
                    <p className="mt-0.5 font-semibold text-gray-900">{selected.service}</p>
                  </div>
                </div>

                {selected.pricing_breakdown?.breakdown && (
                  <details className="rounded-xl border border-gray-100 bg-[#FAFDFB] p-3 text-xs">
                    <summary className="cursor-pointer font-bold text-gray-700">
                      Internal pricing breakdown
                    </summary>
                    <pre className="mt-2 whitespace-pre-wrap font-sans text-[11px] leading-relaxed text-gray-600">
                      {selected.pricing_breakdown.breakdown}
                    </pre>
                  </details>
                )}

                <div>
                  <p className="text-[10px] font-bold uppercase tracking-wider text-gray-400">
                    Next actions
                  </p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {NEXT_ACTIONS[selected.status].map((action) => (
                      <button
                        key={action.status}
                        type="button"
                        disabled={saving}
                        onClick={() => handleStatusAction(action.status)}
                        className={`rounded-full px-3.5 py-2 text-[11px] font-bold disabled:opacity-60 ${
                          action.tone === "primary"
                            ? "bg-[#0E4D25] text-white hover:bg-[#09391A]"
                            : action.tone === "danger"
                              ? "border border-red-100 bg-red-50 text-red-700 hover:bg-red-100"
                              : "border border-emerald-200 bg-[#FAFDFB] text-[#0E4D25] hover:bg-emerald-50"
                        }`}
                      >
                        {action.label}
                      </button>
                    ))}
                    {NEXT_ACTIONS[selected.status].length === 0 && (
                      <span className="text-[11px] text-gray-500">
                        This booking is closed.
                      </span>
                    )}
                  </div>
                </div>

                {error && (
                  <p role="alert" className="rounded-xl border border-red-100 bg-red-50 px-3 py-2 text-[11px] font-medium text-red-700">
                    {error}
                  </p>
                )}
                {message && (
                  <p className="rounded-xl border border-emerald-100 bg-emerald-50 px-3 py-2 text-[11px] font-medium text-emerald-800">
                    {message}
                  </p>
                )}

                <form onSubmit={handleAssignmentSave} className="space-y-3 border-t border-gray-100 pt-4">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-gray-400">
                    Driver &amp; vehicle assignment
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      value={driverName}
                      onChange={(event) => setDriverName(event.target.value)}
                      placeholder="Driver name"
                      aria-label="Driver name"
                      className="col-span-2 rounded-xl border border-gray-200 px-3 py-2 text-xs focus:border-[#146C36] focus:outline-none"
                    />
                    <input
                      value={driverPhone}
                      onChange={(event) => setDriverPhone(event.target.value)}
                      placeholder="Driver phone"
                      aria-label="Driver phone"
                      className="rounded-xl border border-gray-200 px-3 py-2 text-xs focus:border-[#146C36] focus:outline-none"
                    />
                    <input
                      value={vehicleRegistration}
                      onChange={(event) => setVehicleRegistration(event.target.value)}
                      placeholder="Vehicle reg"
                      aria-label="Vehicle registration"
                      className="rounded-xl border border-gray-200 px-3 py-2 text-xs uppercase focus:border-[#146C36] focus:outline-none"
                    />
                  </div>
                  <textarea
                    value={dispatchNotes}
                    onChange={(event) => setDispatchNotes(event.target.value)}
                    placeholder="Dispatch notes (internal)"
                    aria-label="Dispatch notes"
                    rows={2}
                    maxLength={1000}
                    className="w-full rounded-xl border border-gray-200 px-3 py-2 text-xs focus:border-[#146C36] focus:outline-none"
                  />
                  <div className="flex items-center gap-2">
                    <button
                      type="submit"
                      disabled={saving}
                      className="inline-flex flex-1 items-center justify-center rounded-full bg-[#146C36] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#0E4D25] disabled:opacity-60"
                    >
                      {saving ? "Saving..." : "Save assignment"}
                    </button>
                    <a
                      href={customerWhatsAppUrl(selected.customer_phone)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center justify-center rounded-full bg-[#25D366] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#1EBE5D]"
                    >
                      WhatsApp
                    </a>
                  </div>
                </form>
              </div>
            )}
          </aside>
        </div>
      </main>
    </div>
  );
}
