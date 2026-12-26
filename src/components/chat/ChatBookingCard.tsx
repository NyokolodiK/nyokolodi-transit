"use client";

import { useCallback, useState, type FormEvent } from "react";
import { Sparkles, X } from "lucide-react";
import Button from "@/components/ui/Button";
import AddressInput, {
  type PlaceSelection,
} from "@/components/ui/AddressInput";
import FareSummary from "@/components/booking/FareSummary";
import Field from "@/components/ui/Field";
import Input from "@/components/ui/Input";
import {
  SERVICE_CATEGORIES,
  SERVICE_LABELS,
  type ServiceId,
} from "@/lib/booking";
import {
  buildChatBookingPayload,
  resolveChatBookingFare,
  validateChatBookingDraft,
  type ChatBookingDraft,
  type ChatBookingDraftErrors,
} from "@/lib/chat-booking";
import { makeReference } from "@/lib/ai/payload";
import { bookingEnquiryWhatsAppLink } from "@/lib/messages";
import { PAYMENT_LABELS, type PaymentMethod } from "@/lib/payment";
import {
  AVAILABLE_VEHICLES,
  DEFAULT_VEHICLE,
  isVehicleAvailable,
} from "@/lib/pricing";
import { findRouteForTrip } from "@/lib/routes";
import { cn } from "@/lib/utils";
import { useNotificationSubmit } from "@/hooks/useNotificationSubmit";

const MINIBUS_AVAILABLE = isVehicleAvailable("group_shuttle");
const PASSENGER_OPTIONS = MINIBUS_AVAILABLE
  ? [1, 2, 3, 4, 6, 8, 12, 14]
  : [1, 2, 3, 4];
const LUGGAGE_OPTIONS = [0, 1, 2, 3, 4, 6, 8];

const SERVICE_SHORT_LABELS: Record<ServiceId, string> = {
  airport: "Airport",
  corporate: "Corporate",
  intercity: "Intercity",
  hourly: "Day Charter",
};

const VEHICLE_SHORT_LABELS: Record<string, string> = {
  suzuki_dzire: "Suzuki Dzire",
  haval_h6_gt: "Haval H6 GT",
  group_shuttle: "Group Shuttle",
};

interface ChatBookingCardProps {
  initialDraft: ChatBookingDraft;
  mode: "quick" | "review";
  onClose: () => void;
  onSuccess: (reference: string) => void;
}

function OptionChip({
  selected,
  onClick,
  children,
}: {
  selected: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={cn(
        "rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors",
        selected
          ? "border-[#146C36] bg-[#146C36] text-white"
          : "border-gray-200 bg-white text-gray-600 hover:border-[#146C36]/40 hover:bg-[#FAFDFB]"
      )}
    >
      {children}
    </button>
  );
}

export default function ChatBookingCard({
  initialDraft,
  mode,
  onClose,
  onSuccess,
}: ChatBookingCardProps) {
  const [draft, setDraft] = useState<ChatBookingDraft>(() => {
    if (initialDraft.service === "hourly" || initialDraft.distanceKm) {
      return initialDraft;
    }
    const route = findRouteForTrip(initialDraft.pickup, initialDraft.dropoff);
    if (!route) return initialDraft;
    return {
      ...initialDraft,
      distanceKm: String(route.distanceKm),
      deadheadDistanceKm: String(route.deadheadDistanceKm),
    };
  });
  const [errors, setErrors] = useState<ChatBookingDraftErrors>({});
  const [error, setError] = useState("");
  const { submit, isSubmitting } = useNotificationSubmit();

  const update = useCallback(
    <K extends keyof ChatBookingDraft>(
      key: K,
      value: ChatBookingDraft[K]
    ) => {
      setDraft((previous) => ({ ...previous, [key]: value }));
      setErrors((previous) => {
        if (!previous[key]) return previous;
        const next = { ...previous };
        delete next[key];
        return next;
      });
      setError("");
    },
    []
  );

  const handleAddressChange = (kind: "pickup" | "dropoff", value: string) => {
    setDraft((previous) => ({
      ...previous,
      [kind]: value,
      distanceKm: "",
      deadheadDistanceKm: "0",
    }));
    setErrors((previous) => {
      if (!previous[kind] && !previous.distanceKm) return previous;
      const next = { ...previous };
      delete next[kind];
      delete next.distanceKm;
      return next;
    });
    setError("");
  };

  const handleAddressBlur = () => {
    if (draft.service === "hourly" || draft.distanceKm) return;
    const route = findRouteForTrip(draft.pickup, draft.dropoff);
    if (!route) return;
    setDraft((previous) => ({
      ...previous,
      distanceKm: String(route.distanceKm),
      deadheadDistanceKm: String(route.deadheadDistanceKm),
    }));
    setErrors((previous) => ({ ...previous, distanceKm: undefined }));
  };

  const handlePlaceSelect = (
    kind: "pickup" | "dropoff",
    selection: PlaceSelection
  ) => {
    if (draft.service === "hourly") return;
    const pickup = kind === "pickup" ? selection.description : draft.pickup;
    const dropoff =
      kind === "dropoff" ? selection.description : draft.dropoff;
    const route = findRouteForTrip(pickup, dropoff);
    if (!route) return;
    setDraft((previous) => ({
      ...previous,
      distanceKm: String(route.distanceKm),
      deadheadDistanceKm: String(route.deadheadDistanceKm),
    }));
    setErrors((previous) => ({ ...previous, distanceKm: undefined }));
  };

  const handleServiceChange = (service: ServiceId) => {
    update("service", service);
    if (service === "hourly" || draft.distanceKm) return;
    const route = findRouteForTrip(draft.pickup, draft.dropoff);
    if (route) {
      setDraft((previous) => ({
        ...previous,
        distanceKm: String(route.distanceKm),
        deadheadDistanceKm: String(route.deadheadDistanceKm),
      }));
      setErrors((previous) => ({ ...previous, distanceKm: undefined }));
    }
  };

  const handlePassengersChange = (value: string) => {
    update("passengers", value);
    if (Number(value) > 4) {
      const group = AVAILABLE_VEHICLES.find((v) => v.id === "group_shuttle");
      if (group) update("vehicle", "group_shuttle");
    } else if (draft.vehicle === "group_shuttle") {
      update("vehicle", DEFAULT_VEHICLE);
    }
  };

  const fare = resolveChatBookingFare(draft);

  const whatsAppHref = bookingEnquiryWhatsAppLink({
    service: SERVICE_LABELS[draft.service] ?? draft.service,
    pickup: draft.pickup,
    dropoff: draft.dropoff,
    date: draft.pickupDate || undefined,
    time: draft.pickupTime !== "09:00" ? draft.pickupTime : undefined,
    passengers: draft.passengers !== "1" ? draft.passengers : undefined,
    luggage: draft.luggage !== "1" ? draft.luggage : undefined,
    vehicle: fare?.vehicleRate.label,
  });

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");

    const nextErrors = validateChatBookingDraft(draft);
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    const currentFare = resolveChatBookingFare(draft);
    if (!currentFare) {
      setError(
        draft.service === "hourly"
          ? "Enter a valid charter duration."
          : "Add a valid trip distance so we can calculate the fare."
      );
      return;
    }

    const reference = makeReference("NYO");
    const result = await submit(
      buildChatBookingPayload(draft, currentFare, reference)
    );
    if (!result.ok) {
      setError(
        result.error ?? "We couldn't send that right now. Please try again."
      );
      return;
    }
    onSuccess(reference);
  };

  return (
    <div className="rounded-2xl border border-[#CDE9D6] bg-white p-3 shadow-sm">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-xs font-bold uppercase tracking-wide text-[#146C36]">
            {mode === "review"
              ? "Review & edit booking request"
              : "Quick booking"}
          </p>
          <p className="mt-0.5 text-[11px] leading-snug text-gray-500">
            Change any detail before sending — your fare updates live.
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close booking assistant"
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-700"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <form onSubmit={handleSubmit} className="mt-3 space-y-3" noValidate>
        <div>
          <span className="mb-1.5 block text-[11px] font-bold uppercase text-gray-700">
            Service
          </span>
          <div className="flex flex-wrap gap-1.5">
            {SERVICE_CATEGORIES.map((category) => (
              <OptionChip
                key={category.id}
                selected={draft.service === category.id}
                onClick={() => handleServiceChange(category.id)}
              >
                {SERVICE_SHORT_LABELS[category.id]}
              </OptionChip>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2">
          <Field label="Pickup location" error={errors.pickup}>
            <AddressInput
              value={draft.pickup}
              invalid={Boolean(errors.pickup)}
              placeholder="e.g. Centurion or OR Tambo (JNB)"
              onChange={(value) => handleAddressChange("pickup", value)}
              onBlur={handleAddressBlur}
              onPlaceSelect={(selection) =>
                handlePlaceSelect("pickup", selection)
              }
            />
          </Field>
          <Field label="Drop-off location" error={errors.dropoff}>
            <AddressInput
              value={draft.dropoff}
              invalid={Boolean(errors.dropoff)}
              placeholder="e.g. Sandton, Pretoria or Lanseria (HLA)"
              onChange={(value) => handleAddressChange("dropoff", value)}
              onBlur={handleAddressBlur}
              onPlaceSelect={(selection) =>
                handlePlaceSelect("dropoff", selection)
              }
            />
          </Field>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <Field label="Pickup date" error={errors.pickupDate}>
            <Input
              type="date"
              value={draft.pickupDate}
              onChange={(event) => update("pickupDate", event.target.value)}
            />
          </Field>
          <Field label="Pickup time" error={errors.pickupTime}>
            <Input
              type="time"
              value={draft.pickupTime}
              onChange={(event) => update("pickupTime", event.target.value)}
            />
          </Field>
        </div>

        {draft.service === "hourly" ? (
          <Field
            label="Charter duration (hours)"
            error={errors.charterHours}
            hint={`${fare?.vehicleRate.charterPerHour ?? 400} ZAR/hour · ${
              fare?.vehicleRate.charterMinimumHours ?? 2
            }-hour minimum`}
          >
            <Input
              type="number"
              min={1}
              step={1}
              value={draft.charterHours}
              onChange={(event) => update("charterHours", event.target.value)}
            />
          </Field>
        ) : (
          <Field
            label="Trip distance (km)"
            error={errors.distanceKm}
            hint="We prefill published routes automatically. Adjust the distance if needed."
          >
            <Input
              type="number"
              min={1}
              step={1}
              placeholder="e.g. 45"
              value={draft.distanceKm}
              onChange={(event) => update("distanceKm", event.target.value)}
            />
          </Field>
        )}

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <div>
            <span className="mb-1.5 block text-[11px] font-bold uppercase text-gray-700">
              Passengers
            </span>
            <div className="flex flex-wrap gap-1.5">
              {PASSENGER_OPTIONS.map((count) => (
                <OptionChip
                  key={count}
                  selected={draft.passengers === String(count)}
                  onClick={() => handlePassengersChange(String(count))}
                >
                  {count}
                </OptionChip>
              ))}
            </div>
          </div>
          <div>
            <span className="mb-1.5 block text-[11px] font-bold uppercase text-gray-700">
              Luggage (bags)
            </span>
            <div className="flex flex-wrap gap-1.5">
              {LUGGAGE_OPTIONS.map((count) => (
                <OptionChip
                  key={count}
                  selected={draft.luggage === String(count)}
                  onClick={() => update("luggage", String(count))}
                >
                  {count}
                </OptionChip>
              ))}
            </div>
          </div>
        </div>

        <div>
          <span className="mb-1.5 block text-[11px] font-bold uppercase text-gray-700">
            Vehicle
          </span>
          <div className="flex flex-wrap gap-1.5">
            {AVAILABLE_VEHICLES.map((vehicle) => (
              <OptionChip
                key={vehicle.id}
                selected={draft.vehicle === vehicle.id}
                onClick={() => update("vehicle", vehicle.id)}
              >
                {VEHICLE_SHORT_LABELS[vehicle.id] ?? vehicle.shortLabel}
              </OptionChip>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap gap-x-6 gap-y-2">
          <div>
            <span className="mb-1.5 block text-[11px] font-bold uppercase text-gray-700">
              Trip type
            </span>
            <div className="flex flex-wrap gap-1.5">
              <OptionChip
                selected={!draft.isRoundTrip}
                onClick={() => update("isRoundTrip", false)}
              >
                One-way
              </OptionChip>
              <OptionChip
                selected={draft.isRoundTrip}
                onClick={() => update("isRoundTrip", true)}
              >
                Round trip
              </OptionChip>
            </div>
          </div>
          <div>
            <span className="mb-1.5 block text-[11px] font-bold uppercase text-gray-700">
              Payment
            </span>
            <div className="flex flex-wrap gap-1.5">
              {(["eft", "cash"] as PaymentMethod[]).map((method) => (
                <OptionChip
                  key={method}
                  selected={draft.paymentMethod === method}
                  onClick={() => update("paymentMethod", method)}
                >
                  {PAYMENT_LABELS[method]}
                </OptionChip>
              ))}
            </div>
          </div>
        </div>

        {fare ? (
          <FareSummary
            display={fare.display}
            explanation={fare.explanation}
            tollsIncluded={fare.tollsIncluded}
          />
        ) : (
          <div className="rounded-2xl border border-dashed border-emerald-100 bg-[#FAFDFB] px-3 py-2.5 text-[11px] text-gray-500">
            {draft.service === "hourly"
              ? "Enter charter hours to see your fare."
              : "Add pickup and drop-off (or trip distance) to see a live fare."}
          </div>
        )}

        <div className="space-y-2 border-t border-gray-100 pt-3">
          <Field label="Full name" error={errors.name}>
            <Input
              type="text"
              placeholder="e.g. Sipho Ndlovu"
              autoComplete="name"
              value={draft.name}
              onChange={(event) => update("name", event.target.value)}
            />
          </Field>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <Field label="WhatsApp / phone" error={errors.phone}>
              <Input
                type="tel"
                placeholder="e.g. 082 123 4567"
                autoComplete="tel"
                value={draft.phone}
                onChange={(event) => update("phone", event.target.value)}
              />
            </Field>
            <Field label="Email (optional)" error={errors.email}>
              <Input
                type="email"
                placeholder="you@example.co.za"
                autoComplete="email"
                value={draft.email}
                onChange={(event) => update("email", event.target.value)}
              />
            </Field>
          </div>
          {draft.service === "airport" && (
            <Field label="Flight number (optional)">
              <Input
                type="text"
                placeholder="e.g. FA 102 or SA 324"
                value={draft.flightNumber}
                onChange={(event) =>
                  update("flightNumber", event.target.value)
                }
              />
            </Field>
          )}
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-[11px] text-red-700"
          >
            {error}{" "}
            <a
              href={whatsAppHref}
              target="_blank"
              rel="noopener noreferrer"
              className="font-bold underline"
            >
              Send these details on WhatsApp instead
            </a>
          </div>
        )}

        <Button
          type="submit"
          variant="success"
          isLoading={isSubmitting}
          loadingText="Sending..."
          className="w-full py-2.5 text-xs"
        >
          <Sparkles className="h-3.5 w-3.5" />
          Confirm &amp; send booking request
        </Button>
      </form>
    </div>
  );
}
