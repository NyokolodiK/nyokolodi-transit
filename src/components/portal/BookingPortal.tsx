"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  CalendarClock,
  CheckCircle2,
  ChevronLeft,
  FileText,
  LogOut,
  Mail,
  MapPin,
  Phone,
  Search,
  ShieldCheck,
  Users,
  XCircle,
} from "lucide-react";
import type { PortalBookingView, PortalChangeRequest } from "@/lib/portal/presenter";

interface BookingPortalProps {
  initialReference?: string;
}

interface PortalSessionResponse {
  booking: PortalBookingView;
  requests: PortalChangeRequest[];
}

const STATUS_STYLES: Record<string, string> = {
  awaiting_dispatch: "bg-amber-50 text-amber-800 border-amber-200",
  awaiting_eft: "bg-sky-50 text-sky-800 border-sky-200",
  confirmed_cash: "bg-emerald-50 text-emerald-800 border-emerald-200",
  confirmed_paid: "bg-emerald-50 text-emerald-800 border-emerald-200",
  cancelled: "bg-gray-100 text-gray-600 border-gray-200",
};

const REQUEST_LABELS: Record<string, string> = {
  reschedule: "Reschedule request",
  cancel: "Cancellation request",
};

export default function BookingPortal({ initialReference = "" }: BookingPortalProps) {
  const [loading, setLoading] = useState(true);
  const [reference, setReference] = useState(initialReference);
  const [contact, setContact] = useState("");
  const [lookupError, setLookupError] = useState("");
  const [lookingUp, setLookingUp] = useState(false);
  const [booking, setBooking] = useState<PortalBookingView | null>(null);
  const [requests, setRequests] = useState<PortalChangeRequest[]>([]);
  const [action, setAction] = useState<"reschedule" | "cancel" | null>(null);
  const [newDate, setNewDate] = useState("");
  const [newTime, setNewTime] = useState("");
  const [reason, setReason] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [actionError, setActionError] = useState("");
  const [actionSuccess, setActionSuccess] = useState("");

  const loadSession = useCallback(async () => {
    const response = await fetch("/api/portal/booking", { cache: "no-store" });
    if (!response.ok) {
      setBooking(null);
      setRequests([]);
      return false;
    }
    const data = (await response.json()) as PortalSessionResponse;
    setBooking(data.booking);
    setRequests(data.requests ?? []);
    return true;
  }, []);

  useEffect(() => {
    let active = true;
    void (async () => {
      const ok = await loadSession().catch(() => false);
      if (active) {
        setLoading(false);
        if (!ok) setBooking(null);
      }
    })();
    return () => {
      active = false;
    };
  }, [loadSession]);

  const handleLookup = async (event: React.FormEvent) => {
    event.preventDefault();
    setLookupError("");
    setLookingUp(true);
    try {
      const response = await fetch("/api/portal/lookup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reference, contact }),
      });
      const data = (await response.json().catch(() => ({}))) as {
        booking?: PortalBookingView;
        error?: string;
      };
      if (!response.ok || !data.booking) {
        setLookupError(
          data.error || "We couldn't find that booking. Please check your details."
        );
        return;
      }
      setBooking(data.booking);
      setRequests([]);
      setContact("");
    } catch {
      setLookupError("We couldn't reach the server. Please try again.");
    } finally {
      setLookingUp(false);
    }
  };

  const handleLogout = async () => {
    await fetch("/api/portal/logout", { method: "POST" }).catch(() => null);
    setBooking(null);
    setRequests([]);
    setAction(null);
    setActionSuccess("");
  };

  const openAction = (next: "reschedule" | "cancel") => {
    setAction(next);
    setActionError("");
    setActionSuccess("");
    setReason("");
    setNewDate("");
    setNewTime("");
  };

  const handleRequest = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!action) return;
    setActionError("");
    setSubmitting(true);
    try {
      const response = await fetch("/api/portal/requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: action,
          requestedDate: newDate,
          requestedTime: newTime,
          reason,
        }),
      });
      const data = (await response.json().catch(() => ({}))) as {
        request?: PortalChangeRequest;
        error?: string;
      };
      if (!response.ok || !data.request) {
        setActionError(data.error || "We couldn't submit your request. Please try again.");
        return;
      }
      setRequests((current) => [data.request as PortalChangeRequest, ...current]);
      setAction(null);
      setActionSuccess(
        action === "cancel"
          ? "Your cancellation request has been sent to dispatch. We'll confirm the outcome with you."
          : "Your reschedule request has been sent to dispatch. We'll confirm the new time with you."
      );
    } catch {
      setActionError("We couldn't reach the server. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#FAFDFB]">
      <header className="border-b border-emerald-50 bg-white/95">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-4 sm:px-6">
          <Link href="/" className="inline-flex items-center gap-2 text-sm font-semibold text-[#146C36]">
            <ChevronLeft className="h-4 w-4" />
            Back to Nyokolodi Transit
          </Link>
          {booking && (
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="inline-flex items-center gap-1.5 rounded-full border border-gray-200 px-4 py-2 text-xs font-semibold text-gray-600 hover:bg-gray-50"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign out
            </button>
          )}
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
        {loading ? (
          <div className="rounded-3xl border border-emerald-100 bg-white p-10 text-center text-sm text-gray-500">
            Loading your booking portal...
          </div>
        ) : !booking ? (
          <section className="mx-auto max-w-lg rounded-3xl border border-emerald-100 bg-white p-7 shadow-sm sm:p-9">
            <div className="mb-5 inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-[#EAF7EE] text-[#146C36]">
              <Search className="h-6 w-6" />
            </div>
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#199A3F]">
              Manage your trip
            </p>
            <h1 className="mt-1 text-2xl font-black tracking-tight text-gray-900 sm:text-3xl">
              Find your booking
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-gray-600">
              Enter your booking reference and the phone number or email address
              used when you booked. You can check status, view your fare and
              request a change.
            </p>

            <form onSubmit={handleLookup} className="mt-6 space-y-4">
              <div>
                <label htmlFor="portal-reference" className="mb-1.5 block text-xs font-semibold text-gray-700">
                  Booking reference
                </label>
                <input
                  id="portal-reference"
                  value={reference}
                  onChange={(event) => setReference(event.target.value)}
                  placeholder="e.g. NYO-104200"
                  autoComplete="off"
                  className="w-full rounded-xl border border-gray-200 px-4 py-3 text-sm focus:border-[#146C36] focus:outline-none focus:ring-2 focus:ring-emerald-100"
                  required
                />
              </div>
              <div>
                <label htmlFor="portal-contact" className="mb-1.5 block text-xs font-semibold text-gray-700">
                  Phone number or email on the booking
                </label>
                <input
                  id="portal-contact"
                  value={contact}
                  onChange={(event) => setContact(event.target.value)}
                  placeholder="e.g. 082 123 4567 or you@example.co.za"
                  autoComplete="email"
                  className="w-full rounded-xl border border-gray-200 px-4 py-3 text-sm focus:border-[#146C36] focus:outline-none focus:ring-2 focus:ring-emerald-100"
                  required
                />
              </div>
              {lookupError && (
                <p role="alert" className="rounded-xl border border-red-100 bg-red-50 px-4 py-3 text-xs font-medium text-red-700">
                  {lookupError}
                </p>
              )}
              <button
                type="submit"
                disabled={lookingUp}
                className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-[#0E4D25] px-5 py-3 text-sm font-bold text-white transition-colors hover:bg-[#09391A] disabled:cursor-not-allowed disabled:opacity-60"
              >
                <Search className="h-4 w-4" />
                {lookingUp ? "Checking booking..." : "Find my booking"}
              </button>
            </form>
            <p className="mt-4 flex items-center gap-2 text-[11px] text-gray-500">
              <ShieldCheck className="h-3.5 w-3.5 text-[#146C36]" />
              For your privacy, we only show a booking when both details match.
            </p>
          </section>
        ) : (
          <div className="space-y-6">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#199A3F]">
                  Booking {booking.reference}
                </p>
                <h1 className="mt-1 text-2xl font-black tracking-tight text-gray-900 sm:text-3xl">
                  {booking.pickup} → {booking.dropoff}
                </h1>
                <p className="mt-1 text-sm text-gray-500">
                  {booking.tripDate || "Date to confirm"} at {booking.tripTime} · {booking.vehicle}
                </p>
              </div>
              <span
                className={`inline-flex w-fit items-center gap-2 rounded-full border px-4 py-2 text-xs font-bold ${
                  STATUS_STYLES[booking.status] ?? STATUS_STYLES.awaiting_dispatch
                }`}
              >
                {booking.status === "cancelled" ? (
                  <XCircle className="h-4 w-4" />
                ) : (
                  <CheckCircle2 className="h-4 w-4" />
                )}
                {booking.statusLabel}
              </span>
            </div>

            <section className="rounded-2xl border border-emerald-100 bg-white p-5 text-sm leading-relaxed text-gray-700">
              {booking.statusMessage}
            </section>

            <div className="grid gap-6 lg:grid-cols-[1.25fr_0.9fr]">
              <div className="space-y-6">
                <section className="rounded-2xl border border-emerald-100 bg-white p-6">
                  <h2 className="text-sm font-black uppercase tracking-wider text-gray-900">
                    Trip details
                  </h2>
                  <dl className="mt-4 grid gap-4 sm:grid-cols-2">
                    {[
                      { icon: MapPin, label: "Pickup", value: booking.pickup },
                      { icon: MapPin, label: "Drop-off", value: booking.dropoff },
                      { icon: CalendarClock, label: "Date & time", value: `${booking.tripDate || "To confirm"} at ${booking.tripTime}` },
                      { icon: Users, label: "Passengers", value: `${booking.passengers} · ${booking.luggage} bag${booking.luggage === 1 ? "" : "s"}` },
                      { icon: FileText, label: "Service", value: booking.service },
                      { icon: Phone, label: "Contact", value: `${booking.customerName} · ${booking.customerPhone}` },
                      ...(booking.flightNumber ? [{ icon: Mail, label: "Flight number", value: booking.flightNumber }] : []),
                    ].map(({ icon: Icon, label, value }) => (
                      <div key={label}>
                        <dt className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-gray-400">
                          <Icon className="h-3.5 w-3.5" />
                          {label}
                        </dt>
                        <dd className="mt-1 break-words font-semibold text-gray-900">{value}</dd>
                      </div>
                    ))}
                  </dl>
                  <div className="mt-5 flex items-center justify-between border-t border-gray-100 pt-4">
                    <span className="text-xs font-bold uppercase tracking-wider text-gray-500">
                      All-in fare
                    </span>
                    <span className="text-xl font-black text-[#0E4D25]">{booking.fare}</span>
                  </div>
                </section>

                <section className="rounded-2xl border border-emerald-100 bg-white p-6">
                  <h2 className="text-sm font-black uppercase tracking-wider text-gray-900">
                    {booking.paymentInstructions.headline}
                  </h2>
                  <p className="mt-2 text-sm leading-relaxed text-gray-600">
                    {booking.paymentInstructions.message}
                  </p>
                  {booking.paymentInstructions.bankDetails && (
                    <dl className="mt-4 grid gap-3 rounded-xl bg-[#FAFDFB] p-4 text-xs sm:grid-cols-2">
                      {[
                        ["Bank", booking.paymentInstructions.bankDetails.bankName],
                        ["Account name", booking.paymentInstructions.bankDetails.accountName],
                        ["Account number", booking.paymentInstructions.bankDetails.accountNumber],
                        ["Branch code", booking.paymentInstructions.bankDetails.branchCode || "—"],
                        ["Account type", booking.paymentInstructions.bankDetails.accountType],
                        ["Payment reference", booking.paymentInstructions.bankDetails.reference],
                      ].map(([label, value]) => (
                        <div key={label}>
                          <dt className="font-bold uppercase tracking-wider text-gray-400">{label}</dt>
                          <dd className="mt-0.5 font-semibold text-gray-900">{value}</dd>
                        </div>
                      ))}
                    </dl>
                  )}
                </section>

                <section className="rounded-2xl border border-emerald-100 bg-white p-6">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <h2 className="text-sm font-black uppercase tracking-wider text-gray-900">
                      Need to change something?
                    </h2>
                    <a
                      href="/api/portal/invoice"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 px-4 py-2 text-xs font-bold text-[#146C36] hover:bg-emerald-50"
                    >
                      <FileText className="h-3.5 w-3.5" />
                      View / download invoice
                    </a>
                  </div>

                  {booking.canModify ? (
                    <>
                      <p className="mt-2 text-sm text-gray-600">
                        Send a request to dispatch and we&apos;ll confirm the change
                        with you. Your booking stays as-is until approved.
                      </p>
                      <div className="mt-4 grid gap-2.5 sm:grid-cols-2">
                        <button
                          type="button"
                          onClick={() => openAction("reschedule")}
                          className="inline-flex items-center justify-center gap-2 rounded-xl border border-emerald-200 bg-[#FAFDFB] px-4 py-3 text-xs font-bold text-[#0E4D25] hover:bg-emerald-50"
                        >
                          <CalendarClock className="h-4 w-4" />
                          Request reschedule
                        </button>
                        <button
                          type="button"
                          onClick={() => openAction("cancel")}
                          className="inline-flex items-center justify-center gap-2 rounded-xl border border-red-100 bg-red-50/50 px-4 py-3 text-xs font-bold text-red-700 hover:bg-red-50"
                        >
                          <XCircle className="h-4 w-4" />
                          Request cancellation
                        </button>
                      </div>
                    </>
                  ) : (
                    <p className="mt-2 text-sm text-gray-600">
                      This booking is cancelled. Contact dispatch if you would like
                      to arrange a new trip.
                    </p>
                  )}

                  {actionSuccess && (
                    <p className="mt-4 rounded-xl border border-emerald-100 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-800">
                      {actionSuccess}
                    </p>
                  )}

                  {action && (
                    <form onSubmit={handleRequest} className="mt-5 space-y-4 rounded-2xl border border-emerald-100 bg-[#FAFDFB] p-4">
                      <p className="text-sm font-bold text-gray-900">
                        {action === "cancel" ? "Request cancellation" : "Request a new pickup time"}
                      </p>
                      {action === "reschedule" && (
                        <div className="grid gap-3 sm:grid-cols-2">
                          <div>
                            <label htmlFor="portal-new-date" className="mb-1 block text-xs font-semibold text-gray-700">
                              New date
                            </label>
                            <input
                              id="portal-new-date"
                              type="date"
                              value={newDate}
                              onChange={(event) => setNewDate(event.target.value)}
                              className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm focus:border-[#146C36] focus:outline-none"
                              required
                            />
                          </div>
                          <div>
                            <label htmlFor="portal-new-time" className="mb-1 block text-xs font-semibold text-gray-700">
                              New time
                            </label>
                            <input
                              id="portal-new-time"
                              type="time"
                              value={newTime}
                              onChange={(event) => setNewTime(event.target.value)}
                              className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm focus:border-[#146C36] focus:outline-none"
                              required
                            />
                          </div>
                        </div>
                      )}
                      <div>
                        <label htmlFor="portal-reason" className="mb-1 block text-xs font-semibold text-gray-700">
                          Reason (optional)
                        </label>
                        <textarea
                          id="portal-reason"
                          value={reason}
                          onChange={(event) => setReason(event.target.value)}
                          rows={3}
                          maxLength={500}
                          placeholder={
                            action === "cancel"
                              ? "Let us know why you need to cancel."
                              : "Let us know what changed."
                          }
                          className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm focus:border-[#146C36] focus:outline-none"
                        />
                      </div>
                      {actionError && (
                        <p role="alert" className="text-xs font-medium text-red-600">
                          {actionError}
                        </p>
                      )}
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="submit"
                          disabled={submitting}
                          className="inline-flex items-center justify-center rounded-full bg-[#0E4D25] px-5 py-2.5 text-xs font-bold text-white hover:bg-[#09391A] disabled:opacity-60"
                        >
                          {submitting ? "Sending request..." : "Send request"}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setAction(null);
                            setActionError("");
                          }}
                          className="rounded-full border border-gray-200 px-5 py-2.5 text-xs font-semibold text-gray-600 hover:bg-white"
                        >
                          Cancel
                        </button>
                      </div>
                    </form>
                  )}
                </section>
              </div>

              <aside className="space-y-4">
                <section className="rounded-2xl border border-emerald-100 bg-white p-5">
                  <h2 className="text-sm font-black uppercase tracking-wider text-gray-900">
                    Your requests
                  </h2>
                  {requests.length === 0 ? (
                    <p className="mt-2 text-xs leading-relaxed text-gray-500">
                      No change requests yet. Anything you submit will appear here
                      with its review status.
                    </p>
                  ) : (
                    <ul className="mt-3 space-y-3">
                      {requests.map((request) => (
                        <li key={request.id ?? `${request.request_type}-${request.created_at}`} className="rounded-xl border border-gray-100 bg-[#FAFDFB] p-3">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold text-gray-900">
                              {REQUEST_LABELS[request.request_type] ?? "Request"}
                            </span>
                            <span className="rounded-full bg-white px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#146C36]">
                              {request.status}
                            </span>
                          </div>
                          {request.requested_date && (
                            <p className="mt-1.5 text-xs font-semibold text-gray-700">
                              New time: {request.requested_date} at {request.requested_time}
                            </p>
                          )}
                          {request.reason && (
                            <p className="mt-1 text-xs leading-relaxed text-gray-500">
                              {request.reason}
                            </p>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
                <section className="rounded-2xl border border-emerald-100 bg-[#0E4D25] p-5 text-white">
                  <h2 className="text-sm font-black">Need urgent help?</h2>
                  <p className="mt-1.5 text-xs leading-relaxed text-emerald-100/80">
                    Our dispatch team is available 24/7 on WhatsApp or by phone.
                  </p>
                  <a
                    href="https://wa.me/27645554869"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-3 inline-flex w-full items-center justify-center rounded-full bg-[#25D366] px-4 py-2.5 text-xs font-bold text-white"
                  >
                    Message dispatch on WhatsApp
                  </a>
                </section>
              </aside>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
