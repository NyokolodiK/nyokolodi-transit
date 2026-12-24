"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { useQueryClient } from "@tanstack/react-query";
import {
  ArrowRight,
  Banknote,
  Building2,
  Calendar,
  Clock,
  Mail,
  MessageSquare,
  Route,
} from "lucide-react";
import { fetchDrivingDistance } from "@/lib/api/distance";
import { ApiError } from "@/lib/api/http";
import {
  DEFAULT_PAYMENT_METHOD,
  PAYMENT_LABELS,
  PaymentMethod,
} from "@/lib/payment";
import {
  AVAILABLE_VEHICLES,
  DEFAULT_VEHICLE,
  INTERCITY_SURCHARGE,
  POSITIONING_DISCOUNT_PERCENT,
  VehicleId,
  formatZAR,
  isVehicleAvailable,
} from "@/lib/rates";
import {
  BookingSummary,
  SERVICE_LABELS,
  normalizeService,
  resolveFare,
} from "@/lib/booking";
import { BookingNotification } from "@/lib/notification";
import {
  bookingEnquiryWhatsAppLink,
  bookingWhatsAppLink,
} from "@/lib/messages";
import { SITE } from "@/lib/site";
import { useNotificationSubmit } from "@/hooks/useNotificationSubmit";
import Button from "@/components/ui/Button";
import Alert from "@/components/ui/Alert";
import Field from "@/components/ui/Field";
import Input from "@/components/ui/Input";
import Select from "@/components/ui/Select";
import AddressInput, { PlaceSelection } from "@/components/ui/AddressInput";
import ServiceCategorySelector from "./ServiceCategorySelector";
import FareSummary from "./FareSummary";

export interface BookingFormValues {
  service: string;
  pickup: string;
  dropoff: string;
  deadheadDistanceKm: string;
  distanceKm: string;
  charterHours: string;
  pickupDate: string;
  pickupTime: string;
  passengers: string;
  luggage: string;
  vehicle: VehicleId;
  name: string;
  phone: string;
  email: string;
  flightNumber: string;
  paymentMethod: PaymentMethod;
}

interface BookingFormProps {
  initialService: string;
  initialPickup: string;
  initialDropoff: string;
  initialVehicle: VehicleId;
  onSuccess: (summary: BookingSummary) => void;
}

interface DistanceEndpoint {
  address: string;
  placeId?: string;
}

const MINIBUS_AVAILABLE = AVAILABLE_VEHICLES.some(
  (vehicle) => vehicle.id === "minibus"
);

const PASSENGER_OPTIONS = MINIBUS_AVAILABLE
  ? [1, 2, 3, 4, 6, 8, 12, 14]
  : [1, 2, 3, 4];

function createDefaultValues(
  service: string,
  pickup: string,
  dropoff: string,
  vehicle: VehicleId
): BookingFormValues {
  return {
    service: normalizeService(service || "airport"),
    pickup: pickup || "",
    dropoff: dropoff || "",
    deadheadDistanceKm: "",
    distanceKm: "",
    charterHours: "4",
    pickupDate: "",
    pickupTime: "09:00",
    passengers: "1",
    luggage: "1",
    vehicle,
    name: "",
    phone: "",
    email: "",
    flightNumber: "",
    paymentMethod: DEFAULT_PAYMENT_METHOD,
  };
}

export default function BookingForm({
  initialService,
  initialPickup,
  initialDropoff,
  initialVehicle,
  onSuccess,
}: BookingFormProps) {
  const {
    register,
    handleSubmit,
    watch,
    setValue,
    getValues,
    control,
    formState: { errors },
  } = useForm<BookingFormValues>({
    defaultValues: createDefaultValues(
      initialService,
      initialPickup,
      initialDropoff,
      initialVehicle
    ),
  });

  const { submit, isSubmitting, error } = useNotificationSubmit();
  const queryClient = useQueryClient();
  const values = watch();
  const passengers = watch("passengers");

  const [distanceStatus, setDistanceStatus] = useState<
    "idle" | "loading" | "auto" | "error"
  >("idle");
  const [distanceNote, setDistanceNote] = useState("");
  const pickupPlaceIdRef = useRef<string | undefined>(undefined);
  const dropoffPlaceIdRef = useRef<string | undefined>(undefined);

  const lookupDistance = useCallback(
    async (origin: DistanceEndpoint, destination: DistanceEndpoint) => {
      const from = origin.address.trim();
      const to = destination.address.trim();
      if (!from || !to) return;

      setDistanceStatus("loading");
      setDistanceNote("");

      try {
        const fetchDistance = (
          routeOrigin: DistanceEndpoint,
          routeDestination: DistanceEndpoint
        ) => {
          const routeFrom = routeOrigin.address.trim();
          const routeTo = routeDestination.address.trim();
          return queryClient.fetchQuery({
            queryKey: [
              "distance",
              routeOrigin.placeId ?? routeFrom,
              routeDestination.placeId ?? routeTo,
            ],
            queryFn: ({ signal }) =>
              fetchDrivingDistance(
                {
                  origin: routeFrom,
                  destination: routeTo,
                  originPlaceId: routeOrigin.placeId,
                  destinationPlaceId: routeDestination.placeId,
                },
                signal
              ),
            staleTime: 5 * 60_000,
            retry: false,
          });
        };
        const [deadheadDistanceKm, tripDistanceKm] = await Promise.all([
          fetchDistance({ address: SITE.address }, origin),
          fetchDistance(origin, destination),
        ]);

        if (deadheadDistanceKm === null || tripDistanceKm === null) {
          // Distance service not configured - keep manual entry, no error.
          setDistanceStatus("idle");
          return;
        }

        setValue("deadheadDistanceKm", String(deadheadDistanceKm), {
          shouldValidate: true,
          shouldDirty: true,
        });
        setValue("distanceKm", String(tripDistanceKm), {
          shouldValidate: true,
          shouldDirty: true,
        });
        setDistanceStatus("auto");
        setDistanceNote(
          `${deadheadDistanceKm} km from Centurion to pickup (${POSITIONING_DISCOUNT_PERCENT}% off) + ${tripDistanceKm} km trip.`
        );
      } catch (err) {
        setDistanceStatus("error");
        setDistanceNote(
          err instanceof ApiError
            ? err.message
            : "Couldn't reach the distance service. Enter the distance manually."
        );
      }
    },
    [queryClient, setValue]
  );

  const distanceField = register("distanceKm", {
    required: "Trip distance is required",
    min: { value: 1, message: "Enter at least 1 km" },
  });
  const deadheadDistanceField = register("deadheadDistanceKm", {
    required: "Centurion-to-pickup distance is required (enter 0 if pickup is in Centurion)",
    min: { value: 0, message: "Enter 0 km or more" },
  });

  const fare = resolveFare({
    service: values.service,
    vehicle: values.vehicle,
    pickup: values.pickup,
    dropoff: values.dropoff,
    deadheadDistanceKm: values.deadheadDistanceKm,
    distanceKm: values.distanceKm,
    charterHours: values.charterHours,
    pickupTime: values.pickupTime,
  });

  // Keep the vehicle aligned with passenger capacity, ignoring vehicles
  // that are not currently offered.
  useEffect(() => {
    const currentVehicle = getValues("vehicle");
    if (Number(passengers) > 4) {
      const vehicle: VehicleId = "minibus";
      setValue(
        "vehicle",
        isVehicleAvailable(vehicle) ? vehicle : DEFAULT_VEHICLE
      );
    } else if (currentVehicle === "minibus") {
      setValue("vehicle", DEFAULT_VEHICLE);
    }
  }, [passengers, getValues, setValue]);

  const triggerDistanceLookup = useCallback(() => {
    void lookupDistance(
      { address: getValues("pickup"), placeId: pickupPlaceIdRef.current },
      { address: getValues("dropoff"), placeId: dropoffPlaceIdRef.current }
    );
  }, [lookupDistance, getValues]);

  const onSubmit = async (data: BookingFormValues) => {
    const reference = `NYO-${Math.floor(100000 + Math.random() * 900000)}`;
    const serviceLabel = SERVICE_LABELS[data.service] ?? data.service;
    const flightNumber =
      data.service === "airport" ? data.flightNumber : undefined;
    const distanceKm = fare.isCharter ? undefined : fare.distanceKm;
    const hours = fare.isCharter ? fare.billableHours : undefined;

    const payload: BookingNotification = {
      type: "booking",
      reference,
      service: serviceLabel,
      pickup: data.pickup,
      dropoff: data.dropoff,
      date: data.pickupDate,
      time: data.pickupTime,
      passengers: Number(data.passengers),
      luggage: Number(data.luggage),
      vehicle: fare.vehicleRate.label,
      distanceKm,
      hours,
      fare: fare.display,
      paymentMethod: data.paymentMethod,
      flightNumber,
      name: data.name,
      phone: data.phone,
      email: data.email,
    };

    const result = await submit(payload);
    if (!result.ok) return;

    onSuccess({
      reference,
      name: data.name,
      pickup: data.pickup,
      dropoff: data.dropoff,
      date: data.pickupDate,
      time: data.pickupTime,
      vehicleLabel: fare.vehicleRate.label,
      fareDisplay: fare.display,
      paymentMethod: data.paymentMethod,
      whatsAppLink: bookingWhatsAppLink({ reference }),
    });
  };

  const distanceHint =
    distanceStatus === "loading"
      ? "Calculating distance..."
      : distanceStatus === "auto" || distanceStatus === "error"
        ? distanceNote
        : `Fare is ${formatZAR(fare.vehicleRate.ratePerKm)}/km (minimum ${formatZAR(fare.vehicleRate.minimumFare)})${
            values.service === "intercity"
              ? `, plus ${formatZAR(INTERCITY_SURCHARGE.fixedFee)} + ${formatZAR(INTERCITY_SURCHARGE.perKm)}/km intercity fee`
              : ""
          }. Passenger-trip km use the full rate; Centurion-to-pickup km get a ${POSITIONING_DISCOUNT_PERCENT}% discount.`;

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
      <ServiceCategorySelector
        value={values.service}
        onChange={(id) =>
          setValue("service", id, { shouldValidate: true, shouldDirty: true })
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Field label="Pickup Location" error={errors.pickup?.message}>
          <Controller
            name="pickup"
            control={control}
            rules={{ required: "Pickup location is required" }}
            render={({ field }) => (
              <AddressInput
                name={field.name}
                value={field.value}
                invalid={Boolean(errors.pickup)}
                placeholder="e.g. Centurion or OR Tambo (JNB)"
                onChange={(value) => {
                  field.onChange(value);
                  pickupPlaceIdRef.current = undefined;
                }}
                onBlur={triggerDistanceLookup}
                onPlaceSelect={(selection: PlaceSelection) => {
                  pickupPlaceIdRef.current = selection.placeId;
                  void lookupDistance(
                    {
                      address: selection.description,
                      placeId: selection.placeId,
                    },
                    {
                      address: getValues("dropoff"),
                      placeId: dropoffPlaceIdRef.current,
                    }
                  );
                }}
              />
            )}
          />
        </Field>

        <Field label="Drop-off Location" error={errors.dropoff?.message}>
          <Controller
            name="dropoff"
            control={control}
            rules={{ required: "Drop-off location is required" }}
            render={({ field }) => (
              <AddressInput
                name={field.name}
                value={field.value}
                invalid={Boolean(errors.dropoff)}
                placeholder="e.g. Sandton, Pretoria or Lanseria (HLA)"
                onChange={(value) => {
                  field.onChange(value);
                  dropoffPlaceIdRef.current = undefined;
                }}
                onBlur={triggerDistanceLookup}
                onPlaceSelect={(selection: PlaceSelection) => {
                  dropoffPlaceIdRef.current = selection.placeId;
                  void lookupDistance(
                    {
                      address: getValues("pickup"),
                      placeId: pickupPlaceIdRef.current,
                    },
                    {
                      address: selection.description,
                      placeId: selection.placeId,
                    }
                  );
                }}
              />
            )}
          />
        </Field>
      </div>

      {fare.isCharter ? (
        <Field
          label="Charter Duration (hours)"
          error={errors.charterHours?.message}
          hint={`${fare.vehicleRate.charterPerHour} ZAR/hour · ${fare.vehicleRate.charterMinimumHours}-hour minimum.`}
        >
          <Input
            type="number"
            min={1}
            step={1}
            icon={<Clock className="w-4 h-4" />}
            {...register("charterHours", {
              required: "Charter duration is required",
              min: { value: 1, message: "Enter at least 1 hour" },
            })}
          />
        </Field>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Field
            label="Passenger Trip Distance (km)"
            error={errors.distanceKm?.message}
            hint={distanceHint}
          >
            <Input
              type="number"
              min={1}
              step={1}
              placeholder="e.g. 45"
              icon={<Route className="w-4 h-4" />}
              {...distanceField}
              onChange={(event) => {
                distanceField.onChange(event);
                if (distanceStatus === "auto" || distanceStatus === "error") {
                  setDistanceStatus("idle");
                  setDistanceNote("");
                }
              }}
            />
          </Field>
          <Field
            label="Centurion-to-Pickup Distance (km)"
            error={errors.deadheadDistanceKm?.message}
            hint={`Positioning distance gets a ${POSITIONING_DISCOUNT_PERCENT}% discount. Enter 0 if pickup is in Centurion.`}
          >
            <Input
              type="number"
              min={0}
              step={1}
              placeholder="e.g. 20 or 0"
              icon={<Route className="w-4 h-4" />}
              {...deadheadDistanceField}
              onChange={(event) => {
                deadheadDistanceField.onChange(event);
                if (distanceStatus === "auto" || distanceStatus === "error") {
                  setDistanceStatus("idle");
                  setDistanceNote("");
                }
              }}
            />
          </Field>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Field label="Pickup Date" error={errors.pickupDate?.message}>
          <Input
            type="date"
            icon={<Calendar className="w-4 h-4" />}
            {...register("pickupDate", { required: "Pickup date is required" })}
          />
        </Field>

        <Field label="Pickup Time" error={errors.pickupTime?.message}>
          <Input
            type="time"
            icon={<Clock className="w-4 h-4" />}
            {...register("pickupTime", { required: "Pickup time is required" })}
          />
        </Field>
      </div>

      <div className="grid grid-cols-3 gap-3">
        <Field label="Passengers">
          <Select {...register("passengers")}>
            {PASSENGER_OPTIONS.map((n) => (
              <option key={n} value={String(n)}>
                {n} {n === 1 ? "person" : "people"}
              </option>
            ))}
          </Select>
        </Field>

        <Field label="Luggage Bags">
          <Select {...register("luggage")}>
            {[0, 1, 2, 3, 4, 6, 8].map((n) => (
              <option key={n} value={String(n)}>
                {n} {n === 1 ? "bag" : "bags"}
              </option>
            ))}
          </Select>
        </Field>

        <Field label="Vehicle Type">
          <Select {...register("vehicle")}>
            {AVAILABLE_VEHICLES.map((v) => (
              <option key={v.id} value={v.id}>
                {v.shortLabel}
              </option>
            ))}
          </Select>
        </Field>
      </div>

      <div className="rounded-2xl border border-emerald-100 bg-[#FAFDFB] p-4">
        <p className="text-sm font-bold text-gray-900">
          Prefer to book on WhatsApp?
        </p>
        <p className="mt-1 text-xs text-gray-600">
          Review the trip details in WhatsApp and send them to dispatch.
        </p>
        <a
          href={bookingEnquiryWhatsAppLink({
            service: SERVICE_LABELS[values.service] ?? values.service,
            pickup: values.pickup,
            dropoff: values.dropoff,
            date: values.pickupDate || undefined,
            time:
              values.pickupTime !== "09:00" ? values.pickupTime : undefined,
            passengers:
              values.passengers !== "1" ? values.passengers : undefined,
            luggage: values.luggage !== "1" ? values.luggage : undefined,
            vehicle:
              values.vehicle !== DEFAULT_VEHICLE
                ? fare.vehicleRate.label
                : undefined,
          })}
          data-whatsapp-placement="booking_form"
          target="_blank"
          rel="noopener noreferrer"
          className="mt-3 inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-[#25D366] px-5 py-2.5 text-sm font-bold text-white transition-colors hover:bg-[#1EBE5D] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#146C36]"
        >
          <MessageSquare className="h-4 w-4" aria-hidden="true" />
          <span>Start a WhatsApp booking</span>
        </a>
        <p className="mt-2 text-xs text-gray-500">
          This opens WhatsApp; it won&apos;t submit the website booking form.
        </p>
      </div>

      <div className="pt-3 border-t border-gray-100 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Field label="Full Name" error={errors.name?.message}>
            <Input
              type="text"
              placeholder="e.g. Sipho Ndlovu"
              autoComplete="name"
              {...register("name", { required: "Your name is required" })}
            />
          </Field>

          <Field label="WhatsApp / Phone (+27)" error={errors.phone?.message}>
            <Input
              type="tel"
              placeholder="e.g. 082 123 4567"
              autoComplete="tel"
              {...register("phone", {
                required: "Phone number is required",
                minLength: { value: 9, message: "Enter a valid phone number" },
              })}
            />
          </Field>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Field label="Email" error={errors.email?.message}>
            <Input
              type="email"
              placeholder="you@example.co.za"
              icon={<Mail className="w-4 h-4" />}
              autoComplete="email"
              {...register("email", {
                required: "Email is required",
                pattern: {
                  value: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
                  message: "Enter a valid email address",
                },
              })}
            />
          </Field>

          {values.service === "airport" && (
            <Field label="Flight Number (optional)">
              <Input
                type="text"
                placeholder="e.g. FA 102 or SA 324"
                {...register("flightNumber")}
              />
            </Field>
          )}
        </div>

        <fieldset>
          <legend className="block text-xs font-medium text-gray-700 mb-1.5">
            Payment Method
          </legend>
          <div className="grid grid-cols-2 gap-2.5">
            {(["eft", "cash"] as const).map((method) => {
              const selected = values.paymentMethod === method;
              const Icon = method === "eft" ? Building2 : Banknote;
              return (
                <label
                  key={method}
                  className="cursor-pointer"
                >
                  <input
                    className="peer sr-only"
                    type="radio"
                    value={method}
                    {...register("paymentMethod")}
                  />
                  <span
                    className={`flex min-h-11 items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-xs font-semibold transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-[#146C36] peer-focus-visible:ring-offset-2 ${
                      selected
                        ? "border-[#146C36] bg-[#EAF7EE] text-[#0E4D25]"
                        : "border-gray-200 bg-white text-gray-600 hover:border-gray-300"
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    <span>{PAYMENT_LABELS[method]}</span>
                  </span>
                </label>
              );
            })}
          </div>
        </fieldset>
      </div>

      <FareSummary display={fare.display} explanation={fare.explanation} />

      {error && <Alert>{error}</Alert>}

      <Button type="submit" variant="primary" isLoading={isSubmitting} className="w-full">
        <span>Submit Booking Request</span>
        <ArrowRight className="w-4 h-4" />
      </Button>
    </form>
  );
}
