"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Loader2, Route as RouteIcon, Sparkles, X } from "lucide-react";
import AddressInput, {
  type PlaceSelection,
} from "@/components/ui/AddressInput";
import Button from "@/components/ui/Button";
import FareSummary from "@/components/booking/FareSummary";
import Field from "@/components/ui/Field";
import Input from "@/components/ui/Input";
import { fetchTripDistances } from "@/lib/api/distance";
import {
  SERVICE_CATEGORIES,
  SERVICE_LABELS,
  type ServiceId,
} from "@/lib/booking";
import {
  buildChatBookingPayload,
  resolveChatBookingFare,
  resolveKnownRouteDistance,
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
  PRICING_CONFIG,
  VEHICLE_TIERS,
  isVehicleAvailable,
} from "@/lib/pricing";
import { cn } from "@/lib/utils";
import { useNotificationSubmit } from "@/hooks/useNotificationSubmit";

const MINIBUS_AVAILABLE = isVehicleAvailable("group-shuttle");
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
  "suzuki-dzire": "Suzuki Dzire",
  "haval-h6-gt": "Haval H6 GT",
  "group-shuttle": "Group Shuttle",
};

interface DistanceEndpoint {
  address: string;
  placeId?: string;
}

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
  const initialRouteDistance =
    initialDraft.service !== "hourly" && !initialDraft.distanceKm
      ? resolveKnownRouteDistance(initialDraft.pickup, initialDraft.dropoff)
      : null;
  const [draft, setDraft] = useState<ChatBookingDraft>(() =>
    initialRouteDistance
      ? { ...initialDraft, ...initialRouteDistance }
      : initialDraft
  );
  const [errors, setErrors] = useState<ChatBookingDraftErrors>({});
  const [error, setError] = useState("");
  const [distanceStatus, setDistanceStatus] = useState<
    "idle" | "loading" | "auto" | "route" | "error"
  >(initialRouteDistance ? "route" : "idle");
  const [distanceNote, setDistanceNote] = useState(
    initialRouteDistance ? "Distance estimated from our published route." : ""
  );

  const queryClient = useQueryClient();
  const { submit, isSubmitting } = useNotificationSubmit();
  const pickupPlaceIdRef = useRef<string | undefined>(undefined);
  const dropoffPlaceIdRef = useRef<string | undefined>(undefined);
  const autoLookupRef = useRef(false);
  const lookupIdRef = useRef(0);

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

  const applyRouteFallback = useCallback((from: string, to: string) => {
    const distance = resolveKnownRouteDistance(from, to);
    if (distance) {
      setDraft((previous) => ({
        ...previous,
        ...distance,
        needsManualConfirmation: false,
      }));
      setErrors((previous) => ({ ...previous, distanceKm: undefined }));
      setDistanceStatus("route");
      setDistanceNote("Distance estimated from our published route.");
      return;
    }
    setDistanceStatus("error");
    setDistanceNote(
      "We couldn't calculate the distance automatically. Enter your approximate trip distance."
    );
  }, []);

  const lookupDistance = useCallback(
    async (origin: DistanceEndpoint, destination: DistanceEndpoint) => {
      const lookupId = ++lookupIdRef.current;
      const from = origin.address.trim();
      const to = destination.address.trim();
      if (!from || !to) {
        setDistanceStatus("idle");
        setDistanceNote("");
        return;
      }

      setDistanceStatus("loading");
      setDistanceNote("");

      try {
        const result = await queryClient.fetchQuery({
          queryKey: [
            "trip-distances",
            origin.placeId ?? from,
            destination.placeId ?? to,
          ],
          queryFn: ({ signal }) =>
            fetchTripDistances(
              {
                origin: from,
                destination: to,
                originPlaceId: origin.placeId,
                destinationPlaceId: destination.placeId,
              },
              signal
            ),
          staleTime: 5 * 60_000,
          retry: false,
        });

        if (lookupId !== lookupIdRef.current) return;

        if (result === null) {
          applyRouteFallback(from, to);
          return;
        }

        if (result.tripKm < 1) {
          setDistanceStatus("error");
          setDistanceNote(
            "Pickup and drop-off look like the same place. Please check your addresses."
          );
          return;
        }

        setDraft((previous) => ({
          ...previous,
          hubToPickupKm:
            result.hubToPickupKm !== undefined
              ? String(result.hubToPickupKm)
              : "",
          dropoffToHubKm:
            result.dropoffToHubKm !== undefined
              ? String(result.dropoffToHubKm)
              : "",
          distanceKm: String(result.tripKm),
          needsManualConfirmation: result.needsManualConfirmation,
        }));
        setErrors((previous) => ({ ...previous, distanceKm: undefined }));
        setDistanceStatus("auto");
        setDistanceNote(
          result.needsManualConfirmation
            ? "Trip distance calculated; hub positioning requires manual confirmation."
            : "Calculated from your addresses."
        );
      } catch {
        if (lookupId !== lookupIdRef.current) return;
        applyRouteFallback(from, to);
      }
    },
    [applyRouteFallback, queryClient]
  );

  // Deep-linked or AI-prefilled addresses should estimate immediately.
  useEffect(() => {
    if (autoLookupRef.current || initialDraft.service === "hourly") return;
    const pickup = initialDraft.pickup.trim();
    const dropoff = initialDraft.dropoff.trim();
    if (!pickup || !dropoff) return;
    autoLookupRef.current = true;
    void lookupDistance(
      { address: pickup, placeId: pickupPlaceIdRef.current },
      { address: dropoff, placeId: dropoffPlaceIdRef.current }
    );
  }, [initialDraft.dropoff, initialDraft.pickup, initialDraft.service, lookupDistance]);

  const handleAddressChange = (kind: "pickup" | "dropoff", value: string) => {
    lookupIdRef.current += 1;
    if (kind === "pickup") pickupPlaceIdRef.current = undefined;
    else dropoffPlaceIdRef.current = undefined;

    setDraft((previous) => ({
      ...previous,
      [kind]: value,
      distanceKm: "",
      hubToPickupKm: "",
      dropoffToHubKm: "",
      needsManualConfirmation: undefined,
    }));
    setErrors((previous) => {
      if (!previous[kind] && !previous.distanceKm) return previous;
      const next = { ...previous };
      delete next[kind];
      delete next.distanceKm;
      return next;
    });
    setDistanceStatus("idle");
    setDistanceNote("");
    setError("");
  };

  const handleAddressBlur = () => {
    if (draft.service === "hourly") return;
    if (
      distanceStatus === "auto" ||
      distanceStatus === "route" ||
      distanceStatus === "loading"
    ) {
      return;
    }
    const pickup = draft.pickup.trim();
    const dropoff = draft.dropoff.trim();
    if (!pickup || !dropoff) return;
    void lookupDistance(
      { address: pickup, placeId: pickupPlaceIdRef.current },
      { address: dropoff, placeId: dropoffPlaceIdRef.current }
    );
  };

  const handlePlaceSelect = (
    kind: "pickup" | "dropoff",
    selection: PlaceSelection
  ) => {
    if (kind === "pickup") pickupPlaceIdRef.current = selection.placeId;
    else dropoffPlaceIdRef.current = selection.placeId;

    if (draft.service === "hourly") return;

    const self = { address: selection.description, placeId: selection.placeId };
    const other =
      kind === "pickup"
        ? { address: draft.dropoff, placeId: dropoffPlaceIdRef.current }
        : { address: draft.pickup, placeId: pickupPlaceIdRef.current };

    const origin = kind === "pickup" ? self : other;
    const destination = kind === "pickup" ? other : self;
    if (origin.address.trim() && destination.address.trim()) {
      void lookupDistance(origin, destination);
    }
  };

  const handleServiceChange = (service: ServiceId) => {
    lookupIdRef.current += 1;
    update("service", service);
    setDistanceStatus("idle");
    setDistanceNote("");
    if (service !== "hourly" && !draft.distanceKm) {
      const pickup = draft.pickup.trim();
      const dropoff = draft.dropoff.trim();
      if (pickup && dropoff) {
        void lookupDistance(
          { address: pickup, placeId: pickupPlaceIdRef.current },
          { address: dropoff, placeId: dropoffPlaceIdRef.current }
        );
      }
    }
  };

  const handlePassengersChange = (value: string) => {
    update("passengers", value);
    if (Number(value) > 4) {
      const group = AVAILABLE_VEHICLES.find((v) => v.id === "group-shuttle");
      if (group) update("vehicle", "group-shuttle");
    } else if (draft.vehicle === "group-shuttle") {
      update("vehicle", DEFAULT_VEHICLE);
    }
  };

  const fare = resolveChatBookingFare(draft);
  const dzireFare =
    draft.vehicle === "haval-h6-gt" &&
    Number(draft.passengers) <= PRICING_CONFIG.alternateDzireMaxPassengers &&
    Number(draft.luggage) <= PRICING_CONFIG.alternateDzireMaxBags
      ? resolveChatBookingFare({ ...draft, vehicle: "suzuki-dzire" })
      : null;
  const alternateDzire =
    fare && dzireFare && dzireFare.total < fare.total
      ? { label: "Suzuki Dzire", display: dzireFare.display }
      : null;
  const showDistanceInput =
    draft.service !== "hourly" &&
    distanceStatus !== "auto" &&
    distanceStatus !== "route" &&
    distanceStatus !== "loading";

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

    if (distanceStatus === "loading") {
      setError("Still calculating the distance — please wait a moment.");
      return;
    }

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
            hint={`${
              fare?.vehicleRate.charterPerHour ??
              VEHICLE_TIERS[DEFAULT_VEHICLE].charterPerHour
            } ZAR/hour · ${
              fare?.vehicleRate.charterMinimumHours ??
              VEHICLE_TIERS[DEFAULT_VEHICLE].charterMinimumHours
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
        ) : distanceStatus === "loading" ? (
          <div className="flex items-center gap-2 rounded-xl border border-emerald-100 bg-[#FAFDFB] px-3 py-2.5 text-[11px] font-medium text-gray-600">
            <Loader2 className="h-3.5 w-3.5 animate-spin text-[#146C36]" />
            Calculating trip distance from your addresses...
          </div>
        ) : distanceStatus === "auto" || distanceStatus === "route" ? (
          <div className="flex items-center justify-between gap-3 rounded-xl border border-emerald-100 bg-[#FAFDFB] px-3 py-2.5">
            <span className="flex items-center gap-2 text-[11px] font-medium text-gray-700">
              <RouteIcon className="h-3.5 w-3.5 text-[#146C36]" />
              {distanceStatus === "auto"
                ? "Trip distance"
                : "Trip distance (estimated)"}
            </span>
            <span className="text-xs font-bold text-gray-900">
              {draft.distanceKm} km
            </span>
          </div>
        ) : (
          <Field
            label="Trip distance (km)"
            error={errors.distanceKm}
            hint={
              distanceNote ||
              "Select your addresses or enter an approximate distance."
            }
          >
            <Input
              type="number"
              min={1}
              step={1}
              placeholder="e.g. 45"
              value={draft.distanceKm}
              onChange={(event) => {
                update("distanceKm", event.target.value);
                if (distanceStatus === "error") {
                  setDistanceStatus("idle");
                  setDistanceNote("");
                }
              }}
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
            pricingMode={fare.isCharter ? undefined : fare.pricingMode}
            lineItems={fare.lineItems}
            needsManualConfirmation={fare.needsManualConfirmation}
            manualConfirmationMessage={fare.manualConfirmationMessage}
            alternateVehicle={alternateDzire}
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
