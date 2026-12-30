import {
  PRICING_CONFIG,
  VEHICLE_TIERS,
  calculateQuote,
  formatZAR,
  normalizeCorridorId,
  type CorridorId,
  type VehicleTierId,
} from "./pricing";

export type LocationType = "airport" | "city" | "suburb" | "resort";

export interface Location {
  id: string;
  name: string;
  region: string;
  type: LocationType;
  lat: number;
  lng: number;
  blurb: string;
}

/**
 * Service nodes Nyokolodi Transit serves. Coordinates are used to derive
 * realistic road distances (see ROAD_FACTOR) so every programmatic route page
 * shows an accurate fare without a paid directions API.
 */
export const LOCATIONS: Location[] = [
  {
    id: "centurion",
    name: "Centurion",
    region: "Gauteng",
    type: "suburb",
    lat: -25.8603,
    lng: 28.1894,
    blurb:
      "our home base between Pretoria and Johannesburg, with easy access to the N1 and R21.",
  },
  {
    id: "pretoria-cbd",
    name: "Pretoria CBD",
    region: "Gauteng",
    type: "city",
    lat: -25.7479,
    lng: 28.2293,
    blurb:
      "the administrative capital, home to government offices, embassies and Union Buildings.",
  },
  {
    id: "sandton-cbd",
    name: "Sandton CBD",
    region: "Gauteng",
    type: "city",
    lat: -26.1076,
    lng: 28.0567,
    blurb:
      "Africa's richest square mile, packed with corporate head offices, hotels and the Gautrain.",
  },
  {
    id: "or-tambo-airport",
    name: "OR Tambo Airport (JNB)",
    region: "Gauteng",
    type: "airport",
    lat: -26.1392,
    lng: 28.246,
    blurb:
      "South Africa's busiest international gateway in Kempton Park, serving all domestic and international flights.",
  },
  {
    id: "lanseria-airport",
    name: "Lanseria Airport (HLA)",
    region: "Gauteng",
    type: "airport",
    lat: -25.9385,
    lng: 27.9262,
    blurb:
      "the convenient northern-Gauteng airport favoured for private, charter and select commercial flights.",
  },
  {
    id: "johannesburg-cbd",
    name: "Johannesburg CBD",
    region: "Gauteng",
    type: "city",
    lat: -26.2041,
    lng: 28.0473,
    blurb:
      "the economic heart of South Africa, with offices, courts and the historic Maboneng precinct.",
  },
  {
    id: "midrand",
    name: "Midrand",
    region: "Gauteng",
    type: "suburb",
    lat: -25.9992,
    lng: 28.1263,
    blurb:
      "the half-way city between Pretoria and Johannesburg, popular with corporate parks and estates.",
  },
  {
    id: "rosebank",
    name: "Rosebank",
    region: "Gauteng",
    type: "suburb",
    lat: -26.1468,
    lng: 28.0407,
    blurb:
      "an upmarket northern-Johannesburg hub known for its mall, hotels and Gautrain station.",
  },
  {
    id: "menlyn",
    name: "Menlyn",
    region: "Gauteng",
    type: "suburb",
    lat: -25.7836,
    lng: 28.2758,
    blurb:
      "east-Pretoria's business and retail node, anchored by Menlyn Park and Menlyn Maine.",
  },
  {
    id: "kempton-park",
    name: "Kempton Park",
    region: "Gauteng",
    type: "suburb",
    lat: -26.1,
    lng: 28.2333,
    blurb:
      "the East Rand town surrounding OR Tambo Airport, ideal for early-morning flight pickups.",
  },
  {
    id: "roodepoort",
    name: "Roodepoort",
    region: "Gauteng",
    type: "suburb",
    lat: -26.1625,
    lng: 27.8725,
    blurb:
      "a western-Johannesburg residential and commercial area on the West Rand.",
  },
  {
    id: "benoni",
    name: "Benoni",
    region: "Gauteng",
    type: "suburb",
    lat: -26.1885,
    lng: 28.32,
    blurb:
      "an established East Rand town with easy R21 and N12 access to the airport.",
  },
  {
    id: "krugersdorp",
    name: "Krugersdorp",
    region: "Gauteng",
    type: "suburb",
    lat: -26.1,
    lng: 27.7667,
    blurb:
      "a West Rand hub near the Cradle of Humankind and Lanseria Airport.",
  },
  {
    id: "hartbeespoort",
    name: "Hartbeespoort",
    region: "North West",
    type: "resort",
    lat: -25.7433,
    lng: 27.8697,
    blurb:
      "the popular dam and weekend getaway just north-west of Gauteng.",
  },
  {
    id: "vereeniging",
    name: "Vereeniging",
    region: "Gauteng",
    type: "suburb",
    lat: -26.6731,
    lng: 27.9319,
    blurb:
      "a Vaal Triangle industrial and residential centre south of Johannesburg.",
  },
  {
    id: "sun-city",
    name: "Sun City",
    region: "North West",
    type: "resort",
    lat: -25.339,
    lng: 27.099,
    blurb:
      "South Africa's iconic resort and casino in the Pilanesberg, a favourite weekend and conference destination.",
  },
];

/** Origin nodes used to anchor the programmatic route set. */
export const HUB_IDS = [
  "centurion",
  "pretoria-cbd",
  "sandton-cbd",
  "or-tambo-airport",
  "lanseria-airport",
  "johannesburg-cbd",
] as const;

const LOCATION_BY_ID = new Map(LOCATIONS.map((location) => [location.id, location]));
const HUB_SET = new Set<string>(HUB_IDS);

/** Straight-line distances underestimate road travel by roughly this factor. */
const ROAD_FACTOR = 1.3;
const AVERAGE_SPEED_KMH = 70;
const MINUTES_BUFFER = 5;

function toRadians(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

function haversineKm(a: Location, b: Location): number {
  const earthRadius = 6371;
  const dLat = toRadians(b.lat - a.lat);
  const dLng = toRadians(b.lng - a.lng);
  const lat1 = toRadians(a.lat);
  const lat2 = toRadians(b.lat);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * earthRadius * Math.asin(Math.sqrt(h));
}

export function routeDistanceKm(originId: string, destinationId: string): number {
  const origin = LOCATION_BY_ID.get(originId);
  const destination = LOCATION_BY_ID.get(destinationId);
  if (!origin || !destination) return 0;
  return Math.max(1, Math.round(haversineKm(origin, destination) * ROAD_FACTOR));
}

function estimateTravelMinutes(distanceKm: number): number {
  const minutes = (distanceKm / AVERAGE_SPEED_KMH) * 60 + MINUTES_BUFFER;
  return Math.max(15, Math.round(minutes / 5) * 5);
}

export function routeSlug(originId: string, destinationId: string): string {
  return `${originId}-to-${destinationId}`;
}

export interface RouteInfo {
  slug: string;
  origin: Location;
  destination: Location;
  distanceKm: number;
  /** Backwards-compatible alias for hubToPickupKm. */
  deadheadDistanceKm: number;
  hubToPickupKm: number;
  dropoffToHubKm: number;
  chargeableDistanceKm: number;
  travelMinutes: number;
  isAirport: boolean;
  serviceType: string;
  /** Fixed Centurion airport corridor, when the route qualifies. */
  corridor: CorridorId | null;
  sedan: { total: number; display: string };
  h6gt: { total: number; display: string };
  minibus: { total: number; display: string };
  related: string[];
}

export interface Coordinates {
  lat: number;
  lng: number;
}

export interface CorridorEndpoint {
  /** Free-text address or a canonical location/zone name. */
  address?: string;
  /** Optional explicit zone/location ID (e.g. "centurion", "or-tambo-airport"). */
  zone?: string;
  /** Google Places place ID (kept for future place-based matching). */
  placeId?: string;
  /** Optional coordinates from a maps provider or prefill. */
  lat?: number;
  lng?: number;
  coordinates?: Coordinates;
}

/** Neutral weekday daytime used for advertised route prices. */
const ROUTE_FARE_REFERENCE_DATETIME = "2025-03-03T12:00:00+02:00";

export function resolveAirportCorridor(
  originId: string,
  destinationId: string
): CorridorId | null {
  const endpoints = new Set([originId, destinationId]);
  if (endpoints.has("centurion") && endpoints.has("or-tambo-airport")) {
    return "centurion_or_tambo";
  }
  if (endpoints.has("centurion") && endpoints.has("lanseria-airport")) {
    return "centurion_lanseria";
  }
  return null;
}

function haversineDistanceKm(a: Coordinates, b: Coordinates): number {
  const earthRadius = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const lat1 = (a.lat * Math.PI) / 180;
  const lat2 = (b.lat * Math.PI) / 180;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * earthRadius * Math.asin(Math.sqrt(h));
}

function endpointCoordinates(endpoint: CorridorEndpoint): Coordinates | null {
  if (endpoint.coordinates) return endpoint.coordinates;
  if (typeof endpoint.lat === "number" && typeof endpoint.lng === "number") {
    return { lat: endpoint.lat, lng: endpoint.lng };
  }
  return null;
}

const CENTURION_LOCATION = LOCATION_BY_ID.get("centurion")!;
const OR_TAMBO_LOCATION = LOCATION_BY_ID.get("or-tambo-airport")!;
const LANSERIA_LOCATION = LOCATION_BY_ID.get("lanseria-airport")!;

function endpointMatchesLocation(
  endpoint: CorridorEndpoint,
  location: Location,
  radiusKm: number
): boolean {
  const explicitValues = [endpoint.zone, endpoint.address].filter(
    (value): value is string => Boolean(value && value.trim())
  );

  for (const value of explicitValues) {
    const normalizedZone = value.trim().toLowerCase().replace(/[\s_]+/g, "-");
    if (
      normalizedZone === location.id ||
      normalizedZone.replace(/-/g, "") === location.id.replace(/-/g, "")
    ) {
      return true;
    }
  }

  for (const value of explicitValues) {
    const matched = findLocationForAddress(value);
    if (matched?.id === location.id) return true;
  }

  const coords = endpointCoordinates(endpoint);
  if (coords && haversineDistanceKm(coords, location) <= radiusKm) {
    return true;
  }
  return false;
}

function isCenturionEndpoint(endpoint: CorridorEndpoint): boolean {
  return endpointMatchesLocation(
    endpoint,
    CENTURION_LOCATION,
    PRICING_CONFIG.centurionZoneRadiusKm
  );
}

function isOrTamboEndpoint(endpoint: CorridorEndpoint): boolean {
  return endpointMatchesLocation(
    endpoint,
    OR_TAMBO_LOCATION,
    PRICING_CONFIG.airportMatchRadiusKm
  );
}

function isLanseriaEndpoint(endpoint: CorridorEndpoint): boolean {
  return endpointMatchesLocation(
    endpoint,
    LANSERIA_LOCATION,
    PRICING_CONFIG.airportMatchRadiusKm
  );
}

/**
 * Detects a fixed Centurion ↔ OR Tambo / Lanseria corridor from text,
 * explicit zones, or coordinates. Corridors require one Centurion-zone
 * endpoint and one airport endpoint.
 */
export function detectCorridor(
  pickup: CorridorEndpoint | string,
  dropoff: CorridorEndpoint | string
): CorridorId | null {
  const from: CorridorEndpoint =
    typeof pickup === "string" ? { address: pickup } : pickup;
  const to: CorridorEndpoint =
    typeof dropoff === "string" ? { address: dropoff } : dropoff;

  const fromCenturion = isCenturionEndpoint(from);
  const toCenturion = isCenturionEndpoint(to);
  if (fromCenturion === toCenturion) return null;

  const airportEndpoint = fromCenturion ? to : from;
  const explicitCorridor =
    normalizeCorridorId(airportEndpoint.zone) ??
    normalizeCorridorId(airportEndpoint.address);
  if (explicitCorridor) return explicitCorridor;
  if (isOrTamboEndpoint(airportEndpoint)) return "centurion_or_tambo";
  if (isLanseriaEndpoint(airportEndpoint)) return "centurion_lanseria";
  return null;
}

/** Alias kept for call sites that describe the same detection. */
export const detectAirportCorridor = detectCorridor;

function buildFare(
  tripKm: number,
  hubToPickupKm: number,
  dropoffToHubKm: number,
  vehicle: VehicleTierId,
  corridor: CorridorId | null
) {
  const quote = calculateQuote({
    vehicle,
    corridor,
    tripKm,
    hubToPickupKm,
    dropoffToHubKm,
    pickupDateTime: ROUTE_FARE_REFERENCE_DATETIME,
  });
  return {
    total: quote.total,
    display: formatZAR(quote.total),
  };
}

function resolveServiceType(origin: Location, destination: Location): string {
  if (origin.type === "airport" || destination.type === "airport") {
    return "Airport Transfer";
  }
  if (origin.region !== destination.region) return "Intercity Transfer";
  return "Shuttle Transfer";
}

function buildRouteInfo(origin: Location, destination: Location): RouteInfo {
  const distanceKm = routeDistanceKm(origin.id, destination.id);
  const hubToPickupKm =
    origin.id === "centurion" ? 0 : routeDistanceKm("centurion", origin.id);
  const dropoffToHubKm =
    destination.id === "centurion"
      ? 0
      : routeDistanceKm(destination.id, "centurion");
  const deadheadDistanceKm = hubToPickupKm;
  const chargeableDistanceKm = distanceKm + hubToPickupKm;
  const corridor = resolveAirportCorridor(origin.id, destination.id);
  return {
    slug: routeSlug(origin.id, destination.id),
    origin,
    destination,
    distanceKm,
    deadheadDistanceKm,
    hubToPickupKm,
    dropoffToHubKm,
    chargeableDistanceKm,
    travelMinutes: estimateTravelMinutes(distanceKm),
    isAirport: origin.type === "airport" || destination.type === "airport",
    serviceType: resolveServiceType(origin, destination),
    corridor,
    sedan: buildFare(
      distanceKm,
      hubToPickupKm,
      dropoffToHubKm,
      "suzuki-dzire",
      corridor
    ),
    h6gt: buildFare(
      distanceKm,
      hubToPickupKm,
      dropoffToHubKm,
      "haval-h6-gt",
      corridor
    ),
    minibus: buildFare(
      distanceKm,
      hubToPickupKm,
      dropoffToHubKm,
      "group-shuttle",
      corridor
    ),
    related: [],
  };
}

function buildAllRoutes(): RouteInfo[] {
  const routes: RouteInfo[] = [];
  for (const origin of LOCATIONS) {
    for (const destination of LOCATIONS) {
      if (origin.id === destination.id) continue;
      const touchesHub = HUB_SET.has(origin.id) || HUB_SET.has(destination.id);
      if (!touchesHub) continue;
      routes.push(buildRouteInfo(origin, destination));
    }
  }

  for (const route of routes) {
    route.related = routes
      .filter(
        (candidate) =>
          candidate.slug !== route.slug &&
          (candidate.origin.id === route.origin.id ||
            candidate.destination.id === route.destination.id)
      )
      .sort((a, b) => a.distanceKm - b.distanceKm)
      .slice(0, 6)
      .map((candidate) => candidate.slug);
  }

  return routes.sort((a, b) => a.slug.localeCompare(b.slug));
}

export const ROUTES: RouteInfo[] = buildAllRoutes();

export const ROUTE_BY_SLUG = new Map(ROUTES.map((route) => [route.slug, route]));

export function getRoute(slug: string): RouteInfo | null {
  return ROUTE_BY_SLUG.get(slug) ?? null;
}

function normalizePlace(value?: string): string {
  return (value ?? "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    // Remove full stops so "O.R. Tambo" matches "OR Tambo".
    .replace(/\./g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/**
 * Extra names and codes customers and Google Places use for a location.
 * Matched as whole phrases after normalizePlace, so punctuation and
 * abbreviations (O.R. / O R / JNB / HLA) resolve consistently.
 */
const LOCATION_ALIASES: Record<string, readonly string[]> = {
  "or-tambo-airport": [
    "or tambo",
    "o r tambo",
    "ort",
    "jnb",
    "or tambo airport",
    "or tambo international",
    "or tambo international airport",
    "johannesburg or tambo",
    "tambo airport",
  ],
  "lanseria-airport": [
    "lanseria",
    "hla",
    "lanseria airport",
    "lanseria international",
    "lanseria international airport",
  ],
  "johannesburg-cbd": ["johannesburg", "joburg", "johannesburg cbd", "joburg cbd"],
  "pretoria-cbd": ["pretoria", "pretoria cbd", "pretoria central"],
  "sandton-cbd": ["sandton", "sandton cbd", "sandton city"],
  hartbeespoort: ["hartbeespoort", "harties"],
};

const LOCATION_MATCH_PHRASES = new Map<string, string[]>(
  LOCATIONS.map((location) => {
    const phrases = [
      normalizePlace(location.name),
      ...(LOCATION_ALIASES[location.id] ?? []),
    ]
      .map(normalizePlace)
      .filter(Boolean);
    return [location.id, Array.from(new Set(phrases))];
  })
);

/**
 * Airports outrank suburbs/cities because a Google address for OR Tambo
 * often also includes Kempton Park and Johannesburg. Suburbs outrank cities
 * so "Sandton, Johannesburg" resolves to Sandton rather than the CBD.
 */
const LOCATION_SPECIFICITY: Record<LocationType, number> = {
  airport: 4,
  suburb: 3,
  resort: 3,
  city: 2,
};

const LOCATION_SPECIFICITY_OVERRIDES: Record<string, number> = {
  // Sandton is a distinct commercial node even though it is typed as a city;
  // Google addresses normally append the parent city "Johannesburg".
  "sandton-cbd": 3,
};

function locationSpecificity(location: Location): number {
  return (
    LOCATION_SPECIFICITY_OVERRIDES[location.id] ??
    LOCATION_SPECIFICITY[location.type]
  );
}

function containsPhrase(haystack: string, needle: string): boolean {
  return ` ${haystack} `.includes(` ${needle} `);
}

/** Resolves a free-text or Google Places address to a served location. */
export function findLocationForAddress(value?: string): Location | null {
  const normalized = normalizePlace(value);
  if (!normalized) return null;

  let best: { location: Location; specificity: number; score: number } | null =
    null;

  for (const location of LOCATIONS) {
    const phrases = LOCATION_MATCH_PHRASES.get(location.id) ?? [];
    let score = 0;
    for (const phrase of phrases) {
      if (containsPhrase(normalized, phrase)) {
        score = Math.max(score, phrase.length);
      }
    }
    if (score === 0) continue;

    const specificity = locationSpecificity(location);
    if (
      !best ||
      specificity > best.specificity ||
      (specificity === best.specificity && score > best.score)
    ) {
      best = { location, specificity, score };
    }
  }

  return best?.location ?? null;
}

/** Finds the served route matching a free-text pickup/drop-off pair. */
export function findRouteForTrip(
  pickup?: string,
  dropoff?: string
): RouteInfo | null {
  const origin = findLocationForAddress(pickup);
  const destination = findLocationForAddress(dropoff);
  if (!origin || !destination) return null;

  return ROUTE_BY_SLUG.get(routeSlug(origin.id, destination.id)) ?? null;
}

/** Curated high-intent routes featured on the home page. */
export const POPULAR_ROUTE_SLUGS = [
  "centurion-to-or-tambo-airport",
  "or-tambo-airport-to-centurion",
  "pretoria-cbd-to-or-tambo-airport",
  "sandton-cbd-to-or-tambo-airport",
  "centurion-to-lanseria-airport",
  "lanseria-airport-to-sandton-cbd",
  "johannesburg-cbd-to-or-tambo-airport",
  "centurion-to-sandton-cbd",
  "pretoria-cbd-to-johannesburg-cbd",
] as const;

export function getPopularRoutes(): RouteInfo[] {
  return POPULAR_ROUTE_SLUGS.map((slug) => ROUTE_BY_SLUG.get(slug)).filter(
    (route): route is RouteInfo => Boolean(route)
  );
}

export interface RouteGroup {
  hub: Location;
  routes: RouteInfo[];
}

/** Routes grouped by hub origin, for the /shuttle index page. */
export function routesByHub(): RouteGroup[] {
  return HUB_IDS.map((hubId) => {
    const hub = LOCATION_BY_ID.get(hubId)!;
    return {
      hub,
      routes: ROUTES.filter((route) => route.origin.id === hubId),
    };
  });
}

export interface RouteFaq {
  question: string;
  answer: string;
}

export function buildFaqs(route: RouteInfo): RouteFaq[] {
  const { origin, destination, distanceKm, travelMinutes, sedan } = route;
  const faqs: RouteFaq[] = [
    {
      question: `How much does a shuttle from ${origin.name} to ${destination.name} cost?`,
      answer: `Our estimate for the ${distanceKm} km trip starts at ${sedan.display} for a Suzuki Dzire sedan (1-4 passengers). The exact fare is confirmed on booking.`,
    },
    {
      question: `How long does the drive from ${origin.name} to ${destination.name} take?`,
      answer: `The journey is roughly ${distanceKm} km and typically takes about ${travelMinutes} minutes in normal traffic. We monitor traffic and allow extra time for peak-hour travel so you arrive comfortably.`,
    },
    {
      question: `Do you operate 24/7 between ${origin.name} and ${destination.name}?`,
      answer: `Yes. Nyokolodi Transit operates 24 hours a day, 7 days a week. Pickups between ${String(
        PRICING_CONFIG.afterHoursStartHour
      ).padStart(2, "0")}:${String(
        PRICING_CONFIG.afterHoursStartMinute
      ).padStart(2, "0")} and ${String(
        PRICING_CONFIG.afterHoursEndHour
      ).padStart(2, "0")}:${String(
        PRICING_CONFIG.afterHoursEndMinute
      ).padStart(2, "0")} carry a ${
        PRICING_CONFIG.afterHoursPercent
      }% after-hours surcharge capped at ${formatZAR(
        PRICING_CONFIG.afterHoursCapZar
      )}. Configured public holiday or festive dates add ${
        PRICING_CONFIG.publicHolidayPercent
      }%, and surcharges are shown clearly before you confirm.`,
    },
    {
      question: `Can I book a return trip or a full-day charter?`,
      answer: `Absolutely. You can book a return transfer (${Math.round(
        PRICING_CONFIG.returnTripDiscountRate * 100
      )}% off the return leg) or a day charter billed per hour - ${formatZAR(
        VEHICLE_TIERS["suzuki-dzire"].charterPerHour
      )}/hour for the sedan, ${formatZAR(
        VEHICLE_TIERS["haval-h6-gt"].charterPerHour
      )}/hour for the Haval H6 GT, or ${formatZAR(
        VEHICLE_TIERS["group-shuttle"].charterPerHour
      )}/hour for the group shuttle, with a ${
        VEHICLE_TIERS["suzuki-dzire"].charterMinimumHours
      }-hour minimum.`,
    },
  ];

  if (route.isAirport) {
    faqs.splice(2, 0, {
      question: `Do you track flights for airport pickups?`,
      answer: `Yes. Share your flight number when booking and we monitor it in real time, adjusting your pickup if the flight is delayed. Your driver is waiting in the arrivals area with a name board for meet-and-greet pickups.`,
    });
  }

  return faqs;
}

export interface Breadcrumb {
  name: string;
  href: string;
}

export function buildBreadcrumbs(route: RouteInfo): Breadcrumb[] {
  return [
    { name: "Home", href: "/" },
    { name: "Shuttle Routes", href: "/shuttle" },
    {
      name: `${route.origin.name} to ${route.destination.name}`,
      href: `/shuttle/${route.slug}`,
    },
  ];
}
