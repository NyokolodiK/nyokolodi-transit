import { PaymentMethod } from "./payment";
import {
  DEFAULT_VEHICLE,
  MANUAL_CONFIRMATION_MESSAGE,
  VEHICLE_TIERS,
  buildPickupDateTime,
  calculateCharterFare,
  calculateQuote,
  formatCustomerExplanation,
  formatInternalBreakdown,
  formatZAR,
  normalizeCorridorId,
  type CorridorId,
  type PricingMode,
  type QuoteBreakdown,
  type QuoteLineItem,
  type VehicleTierConfig,
  type VehicleTierId,
} from "./pricing";
import { detectCorridor } from "./routes";

export const SERVICE_CATEGORIES = [
  { id: "airport", label: "Airport Transfer" },
  { id: "corporate", label: "Corporate" },
  { id: "intercity", label: "Intercity" },
  { id: "hourly", label: "Day Charter" },
] as const;

export type ServiceId = (typeof SERVICE_CATEGORIES)[number]["id"];

export const SERVICE_LABELS: Record<string, string> = {
  airport: "Airport Transfer",
  corporate: "Corporate Shuttle",
  intercity: "Intercity Transfer",
  hourly: "Day Charter",
};

export function normalizeService(service: string): ServiceId {
  const aliases: Record<string, ServiceId> = {
    events: "hourly",
    "day charter": "hourly",
    hourly: "hourly",
    "airport transfer": "airport",
    airport: "airport",
    "corporate shuttle": "corporate",
    corporate: "corporate",
    "intercity transfer": "intercity",
    intercity: "intercity",
    "shuttle transfer": "corporate",
  };
  const key = (service ?? "").trim().toLowerCase();
  const normalized = (aliases[key] ?? key) as ServiceId;
  return SERVICE_CATEGORIES.some((category) => category.id === normalized)
    ? normalized
    : "airport";
}

export interface FareValues {
  service: string;
  vehicle: VehicleTierId;
  pickup?: string;
  dropoff?: string;
  /** Optional explicit corridor / zone / coordinates for detection. */
  corridor?: CorridorId | string | null;
  pickupZone?: string;
  dropoffZone?: string;
  pickupLat?: number;
  pickupLng?: number;
  dropoffLat?: number;
  dropoffLng?: number;
  /** Internal: driving distance from dispatch hub to pickup, in km. */
  hubToPickupKm?: string;
  /** Internal: driving distance from drop-off back to the hub, in km. */
  dropoffToHubKm?: string;
  /** Backwards-compatible alias for hubToPickupKm. */
  deadheadDistanceKm?: string;
  /** Passenger trip distance for one leg, in km. */
  distanceKm: string;
  charterHours: string;
  pickupDate?: string;
  pickupTime: string;
  isRoundTrip?: boolean;
  waitingHours?: number;
  waitingMinutes?: number;
  tollsZar?: number;
  needsManualConfirmation?: boolean;
}

export interface FareResult {
  isCharter: boolean;
  vehicleRate: VehicleTierConfig;
  /** Total chargeable distance (trip + pickup positioning) for internal storage. */
  distanceKm: number;
  tripDistanceKm: number;
  tripKm: number;
  hubToPickupKm: number;
  dropoffToHubKm: number;
  /** Backwards-compatible alias for hubToPickupKm. */
  approachDistanceKm: number;
  billableHours: number;
  total: number;
  display: string;
  explanation: string;
  /** Detailed internal breakdown for staff notifications only. */
  breakdown: string;
  tollsIncluded: boolean;
  pricingMode: PricingMode;
  corridor: CorridorId | null;
  billableDeadheadKm: number;
  tripCost: number;
  deadheadFee: number;
  emptyReturnFee: number;
  minFareApplied: boolean;
  actualVehicleKm: number;
  costFloorPerKm: number;
  operatingCostFloor: number;
  costFloorAdjustment: number;
  costFloorApplied: boolean;
  subtotalBeforeSurcharges: number;
  afterHoursFee: number;
  holidayFee: number;
  waitingFee: number;
  returnDiscount: number;
  needsManualConfirmation: boolean;
  manualConfirmationMessage: string | null;
  lineItems: QuoteLineItem[];
  quote: QuoteBreakdown | null;
}

function parseOptionalDistance(value?: string): number | undefined {
  if (value === undefined || value === null) return undefined;
  const trimmed = String(value).trim();
  if (!trimmed) return undefined;
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed) || parsed < 0) return undefined;
  return parsed;
}

/**
 * Pure fare resolver shared by the booking form and its live preview.
 * Transfers use the deterministic quote engine; charters use billable hours.
 */
export function resolveFare(values: FareValues): FareResult {
  const vehicle = values.vehicle ?? DEFAULT_VEHICLE;
  const vehicleRate = VEHICLE_TIERS[vehicle] ?? VEHICLE_TIERS[DEFAULT_VEHICLE];
  const isCharter = values.service === "hourly";
  const tripKm = Math.max(0, Number(values.distanceKm) || 0);
  const hubToPickupKm =
    parseOptionalDistance(values.hubToPickupKm) ??
    parseOptionalDistance(values.deadheadDistanceKm);
  const dropoffToHubKm = parseOptionalDistance(values.dropoffToHubKm);
  const hours = Math.max(0, Number(values.charterHours) || 0);

  if (isCharter) {
    const charterFare = calculateCharterFare({ hours, vehicle });
    const explanation = `${charterFare.billableHours} hr${
      charterFare.billableHours === 1 ? "" : "s"
    } × ${formatZAR(charterFare.hourlyRate)}/hr`;
    return {
      isCharter,
      vehicleRate,
      distanceKm: tripKm + (hubToPickupKm ?? 0),
      tripDistanceKm: tripKm,
      tripKm,
      hubToPickupKm: hubToPickupKm ?? 0,
      dropoffToHubKm: dropoffToHubKm ?? 0,
      approachDistanceKm: hubToPickupKm ?? 0,
      billableHours: charterFare.billableHours,
      total: charterFare.total,
      display: formatZAR(charterFare.total),
      explanation,
      breakdown: `Charter: ${charterFare.billableHours} hrs × ${formatZAR(
        charterFare.hourlyRate
      )}/hr = ${formatZAR(charterFare.total)}`,
      tollsIncluded: false,
      pricingMode: "distance",
      corridor: null,
      billableDeadheadKm: 0,
      tripCost: charterFare.total,
      deadheadFee: 0,
      emptyReturnFee: 0,
      minFareApplied: charterFare.minimumApplied,
      actualVehicleKm: 0,
      costFloorPerKm: vehicleRate.operatingCostFloorPerKm,
      operatingCostFloor: 0,
      costFloorAdjustment: 0,
      costFloorApplied: false,
      subtotalBeforeSurcharges: charterFare.total,
      afterHoursFee: 0,
      holidayFee: 0,
      waitingFee: 0,
      returnDiscount: 0,
      needsManualConfirmation: false,
      manualConfirmationMessage: null,
      lineItems: [],
      quote: null,
    };
  }

  const explicitCorridor = normalizeCorridorId(values.corridor ?? null);
  const detectedCorridor =
    explicitCorridor ??
    detectCorridor(
      {
        address: values.pickup,
        zone: values.pickupZone,
        lat: values.pickupLat,
        lng: values.pickupLng,
      },
      {
        address: values.dropoff,
        zone: values.dropoffZone,
        lat: values.dropoffLat,
        lng: values.dropoffLng,
      }
    );

  const quote = calculateQuote({
    vehicle,
    corridor: detectedCorridor,
    tripKm,
    hubToPickupKm: hubToPickupKm ?? null,
    dropoffToHubKm: dropoffToHubKm ?? null,
    pickupDateTime: buildPickupDateTime(values.pickupDate, values.pickupTime),
    isRoundTrip: values.isRoundTrip,
    waitingHours: values.waitingHours,
    waitingMinutes: values.waitingMinutes,
    tollsZar: values.tollsZar,
    needsManualConfirmation: values.needsManualConfirmation,
  });

  return {
    isCharter,
    vehicleRate,
    distanceKm: quote.tripKm + quote.hubToPickupKm,
    tripDistanceKm: quote.tripKm,
    tripKm: quote.tripKm,
    hubToPickupKm: quote.hubToPickupKm,
    dropoffToHubKm: quote.dropoffToHubKm,
    approachDistanceKm: quote.hubToPickupKm,
    billableHours: 0,
    total: quote.total,
    display: quote.needsManualConfirmation
      ? MANUAL_CONFIRMATION_MESSAGE
      : formatZAR(quote.total),
    explanation: formatCustomerExplanation(quote),
    breakdown: formatInternalBreakdown(quote),
    tollsIncluded: Boolean(quote.corridor),
    pricingMode: quote.pricingMode,
    corridor: quote.corridor,
    billableDeadheadKm: quote.billableDeadheadKm,
    tripCost: quote.tripCost,
    deadheadFee: quote.deadheadFee,
    emptyReturnFee: quote.emptyReturnFee,
    minFareApplied: quote.minFareApplied,
    actualVehicleKm: quote.actualVehicleKm,
    costFloorPerKm: quote.costFloorPerKm,
    operatingCostFloor: quote.operatingCostFloor,
    costFloorAdjustment: quote.costFloorAdjustment,
    costFloorApplied: quote.costFloorApplied,
    subtotalBeforeSurcharges: quote.subtotalBeforeSurcharges,
    afterHoursFee: quote.afterHoursFee,
    holidayFee: quote.holidayFee,
    waitingFee: quote.waitingFee,
    returnDiscount: quote.returnDiscount,
    needsManualConfirmation: quote.needsManualConfirmation,
    manualConfirmationMessage: quote.manualConfirmationMessage,
    lineItems: quote.lineItems,
    quote,
  };
}

export function getManualConfirmationMessage(): string {
  return MANUAL_CONFIRMATION_MESSAGE;
}

export interface BookingSummary {
  reference: string;
  name: string;
  pickup: string;
  dropoff: string;
  date: string;
  time: string;
  vehicleLabel: string;
  fareDisplay: string;
  paymentMethod: PaymentMethod;
  whatsAppLink: string;
}
