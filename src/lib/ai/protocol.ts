export const DIRECTIVE_PREFIX = "APPLY:";

export interface BookingDirective {
  kind: "booking";
  service?: string;
  pickup?: string;
  dropoff?: string;
  date?: string;
  time?: string;
  passengers?: number;
  luggage?: number;
  vehicle?: string;
  paymentMethod?: string;
  flightNumber?: string;
  name?: string;
  phone?: string;
  email?: string;
}

export interface QuoteDirective {
  kind: "quote";
  companyName?: string;
  contactName?: string;
  phone?: string;
  email?: string;
  serviceType?: string;
  estimatedVehicles?: string;
  notes?: string;
}

export type ChatDirective = BookingDirective | QuoteDirective;

function toText(value: unknown): string | undefined {
  if (typeof value === "string" && value.trim()) return value.trim();
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return undefined;
}

function toCount(value: unknown): number | undefined {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? Math.round(parsed) : undefined;
}

function toDirective(raw: unknown): ChatDirective | null {
  if (!raw || typeof raw !== "object") return null;
  const value = raw as Record<string, unknown>;
  const kind = toText(value.kind);

  if (kind === "booking") {
    return {
      kind: "booking",
      service: toText(value.service),
      pickup: toText(value.pickup),
      dropoff: toText(value.dropoff),
      date: toText(value.date),
      time: toText(value.time),
      passengers: toCount(value.passengers),
      luggage: toCount(value.luggage),
      vehicle: toText(value.vehicle),
      paymentMethod: toText(value.paymentMethod),
      flightNumber: toText(value.flightNumber),
      name: toText(value.name),
      phone: toText(value.phone),
      email: toText(value.email),
    };
  }

  if (kind === "quote") {
    return {
      kind: "quote",
      companyName: toText(value.companyName),
      contactName: toText(value.contactName),
      phone: toText(value.phone),
      email: toText(value.email),
      serviceType: toText(value.serviceType),
      estimatedVehicles: toText(value.estimatedVehicles),
      notes: toText(value.notes),
    };
  }

  return null;
}

export function extractDirective(text: string): {
  text: string;
  directive: ChatDirective | null;
} {
  const index = text.lastIndexOf(DIRECTIVE_PREFIX);
  if (index === -1) return { text: text.trim(), directive: null };

  const visible = text.slice(0, index).trim();
  const tail = text.slice(index + DIRECTIVE_PREFIX.length).trim();
  const firstLine = tail.split("\n")[0].trim();

  for (const candidate of [firstLine, tail]) {
    try {
      const directive = toDirective(JSON.parse(candidate));
      if (directive) return { text: visible, directive };
    } catch {
      continue;
    }
  }

  return { text: visible, directive: null };
}

export function stripPartialDirective(text: string): string {
  const index = text.indexOf(DIRECTIVE_PREFIX);
  return index === -1 ? text : text.slice(0, index);
}
